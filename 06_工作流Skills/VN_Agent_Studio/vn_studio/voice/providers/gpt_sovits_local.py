"""GPT-SoVITS v2Pro local api_v2.py compatibility adapter + read-only voice library browser."""

from __future__ import annotations

import json
import socket
import urllib.error
import urllib.request
from pathlib import Path
from typing import Any
from urllib.parse import urlencode, urlparse

from .base import SynthesisRequest, SynthesisResult, TTSProvider


def list_readonly_master_voices(library_root: str | Path) -> list[dict[str, Any]]:
    """List reusable voice folders in the read-only 语音资源2/02_通用角色音色母本库 directory."""
    base = Path(library_root) / "02_通用角色音色母本库"
    if not base.is_dir():
        return []
    items: list[dict[str, Any]] = []
    for sub in sorted(base.iterdir()):
        if not sub.is_dir():
            continue
        ckpts = [p.name for p in sub.rglob("*.ckpt")]
        pths = [p.name for p in sub.rglob("*.pth")]
        wavs = len(list(sub.rglob("*.wav")))
        items.append({"name": sub.name, "gpt_weights": ckpts, "sovits_weights": pths, "wav_count": wavs})
    return items


class GPTSoVITSLocalProvider(TTSProvider):
    name = "gpt_sovits_local"

    def __init__(self, base_url: str = "http://127.0.0.1:9880", timeout_s: int = 120) -> None:
        self.base_url = base_url.rstrip("/")
        self.timeout_s = timeout_s
        self._active_gpt: str | None = None
        self._active_sovits: str | None = None

    def health_check(self) -> tuple[bool, str]:
        parsed = urlparse(self.base_url)
        host = parsed.hostname or "127.0.0.1"
        port = parsed.port or 9880
        try:
            with socket.create_connection((host, port), timeout=0.8):
                return True, f"GPT-SoVITS api_v2 listening at {self.base_url}"
        except OSError:
            return False, f"GPT-SoVITS api_v2 not listening at {self.base_url} (start api_v2.py when needed)"

    def _switch_weights_if_needed(self, weights: dict[str, Any]) -> None:
        gpt_path = (weights.get("gpt") or {}).get("path")
        sovits_path = (weights.get("sovits") or {}).get("path")
        if gpt_path and gpt_path != self._active_gpt:
            url = f"{self.base_url}/set_gpt_weights?{urlencode({'weights_path': gpt_path})}"
            with urllib.request.urlopen(url, timeout=self.timeout_s):
                self._active_gpt = gpt_path
        if sovits_path and sovits_path != self._active_sovits:
            url = f"{self.base_url}/set_sovits_weights?{urlencode({'weights_path': sovits_path})}"
            with urllib.request.urlopen(url, timeout=self.timeout_s):
                self._active_sovits = sovits_path

    def build_payload(self, req: SynthesisRequest) -> dict[str, Any]:
        p = req.inference_params
        return {
            "text": req.text,
            "text_lang": req.language,
            "ref_audio_path": str(req.ref_audio_path) if req.ref_audio_path else "",
            "prompt_text": req.ref_text,
            "prompt_lang": req.ref_lang,
            "top_k": int(p.get("top_k", 5)),
            "top_p": float(p.get("top_p", 1.0)),
            "temperature": float(p.get("temperature", 0.8)),
            "text_split_method": str(p.get("text_split_method", "cut0")),
            "repetition_penalty": float(p.get("repetition_penalty", 1.35)),
            "speed_factor": float(p.get("speed_factor", 1.0)),
            "media_type": "wav",
            "streaming_mode": False,
        }

    def synthesize(self, req: SynthesisRequest) -> SynthesisResult:
        ok, msg = self.health_check()
        if not ok:
            return SynthesisResult(ok=False, provider=self.name, error=msg)
        if not req.ref_audio_path or not req.ref_audio_path.is_file():
            return SynthesisResult(ok=False, provider=self.name, error=f"Missing ref audio: {req.ref_audio_path}")
        try:
            self._switch_weights_if_needed(req.weights)
            payload = self.build_payload(req)
            http_req = urllib.request.Request(
                f"{self.base_url}/tts",
                data=json.dumps(payload, ensure_ascii=False).encode("utf-8"),
                headers={"Content-Type": "application/json"},
                method="POST",
            )
            with urllib.request.urlopen(http_req, timeout=self.timeout_s) as resp:
                raw = resp.read()
            req.out_wav_path.parent.mkdir(parents=True, exist_ok=True)
            req.out_wav_path.write_bytes(raw)
            return SynthesisResult(ok=True, provider=self.name, out_wav_path=req.out_wav_path)
        except urllib.error.HTTPError as exc:
            return SynthesisResult(ok=False, provider=self.name, error=f"HTTP {exc.code}: {exc.reason}")
        except Exception as exc:
            return SynthesisResult(ok=False, provider=self.name, error=str(exc))
