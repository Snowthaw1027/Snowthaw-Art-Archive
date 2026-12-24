"""Primary next-gen local Irodori TTS HTTP adapter (configurable endpoint & zero-shot ref)."""

from __future__ import annotations

import base64
import json
import socket
import urllib.error
import urllib.request
from pathlib import Path
from typing import Any
from urllib.parse import urlparse

from .base import SynthesisRequest, SynthesisResult, TTSProvider


class IrodoriLocalProvider(TTSProvider):
    name = "irodori_local"

    def __init__(
        self,
        base_url: str = "http://127.0.0.1:8000",
        endpoint: str = "/tts",
        timeout_s: int = 120,
    ) -> None:
        self.base_url = base_url.rstrip("/")
        self.endpoint = endpoint if endpoint.startswith("/") else f"/{endpoint}"
        self.timeout_s = timeout_s

    def build_payload(self, req: SynthesisRequest) -> dict[str, Any]:
        payload: dict[str, Any] = {
            "text": req.text,
            "language": req.language,
            "style_prompt": req.style_prompt,
            "speed": req.inference_params.get("speed_factor", 1.0),
            "temperature": req.inference_params.get("temperature", 0.8),
        }
        if req.ref_audio_path and req.ref_audio_path.is_file():
            payload["ref_audio_path"] = str(req.ref_audio_path)
            payload["ref_audio_b64"] = base64.b64encode(req.ref_audio_path.read_bytes()).decode("ascii")
            payload["ref_text"] = req.ref_text
            payload["ref_lang"] = req.ref_lang
        for k, v in req.inference_params.items():
            payload.setdefault(k, v)
        return payload

    def health_check(self) -> tuple[bool, str]:
        parsed = urlparse(self.base_url)
        host = parsed.hostname or "127.0.0.1"
        port = parsed.port or 8000
        try:
            with socket.create_connection((host, port), timeout=0.8):
                return True, f"Irodori local server listening at {self.base_url}"
        except OSError:
            return False, (
                f"Irodori local server not listening at {self.base_url}. "
                "See docs/05_API_KEY_AND_IRODORI_SETUP.md for local deployment instructions."
            )

    def synthesize(self, req: SynthesisRequest) -> SynthesisResult:
        ok, msg = self.health_check()
        if not ok:
            return SynthesisResult(ok=False, provider=self.name, error=msg)
        url = f"{self.base_url}{self.endpoint}"
        payload = self.build_payload(req)
        try:
            body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
            http_req = urllib.request.Request(
                url, data=body, headers={"Content-Type": "application/json"}, method="POST"
            )
            with urllib.request.urlopen(http_req, timeout=self.timeout_s) as resp:
                ctype = resp.headers.get("Content-Type", "")
                raw = resp.read()
            req.out_wav_path.parent.mkdir(parents=True, exist_ok=True)
            if "json" in ctype.lower():
                data = json.loads(raw.decode("utf-8"))
                audio_b64 = data.get("audio_b64") or data.get("wav_b64")
                if not audio_b64:
                    return SynthesisResult(ok=False, provider=self.name, error="JSON response missing audio_b64")
                req.out_wav_path.write_bytes(base64.b64decode(audio_b64))
            else:
                req.out_wav_path.write_bytes(raw)
            return SynthesisResult(ok=True, provider=self.name, out_wav_path=req.out_wav_path)
        except urllib.error.HTTPError as exc:
            return SynthesisResult(ok=False, provider=self.name, error=f"HTTP {exc.code}: {exc.reason}")
        except Exception as exc:
            return SynthesisResult(ok=False, provider=self.name, error=str(exc))
