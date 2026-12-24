"""Optional Gemini 3.8 Flash TTS candidate voice sampler (requires GEMINI_API_KEY)."""

from __future__ import annotations

import base64
import json
import os
import urllib.error
import urllib.request
from typing import Any

from .base import SynthesisRequest, SynthesisResult, TTSProvider


class GeminiTTSProvider(TTSProvider):
    name = "gemini_tts"

    def __init__(
        self,
        model: str = "gemini-3.8-flash-tts",
        api_key_env: str = "GEMINI_API_KEY",
        timeout_s: int = 120,
    ) -> None:
        self.model = model
        self.api_key_env = api_key_env
        self.timeout_s = timeout_s

    def health_check(self) -> tuple[bool, str]:
        if os.environ.get(self.api_key_env, "").strip():
            return True, f"{self.api_key_env} configured for {self.model}"
        return False, f"{self.api_key_env} not set (optional; needed only for Gemini TTS audition sampling)"

    def build_request_body(self, req: SynthesisRequest) -> dict[str, Any]:
        voice_name = str(req.inference_params.get("gemini_voice", "Fola"))
        style = f"Style/emotion: {req.style_prompt}. " if req.style_prompt else ""
        return {
            "contents": [{"parts": [{"text": f"{style}{req.text}"}]}],
            "generationConfig": {
                "responseModalities": ["AUDIO"],
                "speechConfig": {
                    "voiceConfig": {"prebuiltVoiceConfig": {"voiceName": voice_name}}
                },
            },
        }

    def synthesize(self, req: SynthesisRequest) -> SynthesisResult:
        api_key = os.environ.get(self.api_key_env, "").strip()
        if not api_key:
            return SynthesisResult(
                ok=False,
                provider=self.name,
                error=f"{self.api_key_env} not set. Set it to sample candidates with {self.model}.",
            )
        url = f"https://generativelanguage.googleapis.com/v1beta/models/{self.model}:generateContent"
        body = json.dumps(self.build_request_body(req), ensure_ascii=False).encode("utf-8")
        headers = {"Content-Type": "application/json", "x-goog-api-key": api_key}
        try:
            http_req = urllib.request.Request(url, data=body, headers=headers, method="POST")
            with urllib.request.urlopen(http_req, timeout=self.timeout_s) as resp:
                data = json.loads(resp.read().decode("utf-8"))
            parts = data["candidates"][0]["content"]["parts"]
            inline = next((p["inlineData"] for p in parts if "inlineData" in p), None)
            if not inline:
                return SynthesisResult(ok=False, provider=self.name, error="No inlineData audio in Gemini response")
            raw = base64.b64decode(inline["data"])
            req.out_wav_path.parent.mkdir(parents=True, exist_ok=True)
            req.out_wav_path.write_bytes(raw)
            return SynthesisResult(ok=True, provider=self.name, out_wav_path=req.out_wav_path)
        except urllib.error.HTTPError as exc:
            return SynthesisResult(ok=False, provider=self.name, error=f"HTTP {exc.code}: {exc.reason}")
        except Exception as exc:
            return SynthesisResult(ok=False, provider=self.name, error=str(exc))
