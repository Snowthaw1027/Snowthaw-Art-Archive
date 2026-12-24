"""Deterministic offline harmonic voice synthesizer for zero-API/zero-GPU end-to-end tests."""

from __future__ import annotations

import hashlib
import wave
from pathlib import Path

import numpy as np

from .base import SynthesisRequest, SynthesisResult, TTSProvider


class MockToneProvider(TTSProvider):
    name = "mock_tone"

    def __init__(self, sample_rate: int = 24000) -> None:
        self.sample_rate = sample_rate

    def health_check(self) -> tuple[bool, str]:
        return True, "mock_tone offline synthesizer ready"

    def synthesize(self, req: SynthesisRequest) -> SynthesisResult:
        # Distinct stable pitch per role_id for easy human/automated differentiation
        digest = int(hashlib.sha256(req.role_id.encode("utf-8")).hexdigest()[:6], 16)
        base_freq = 220.0 + (digest % 220)
        text_len = max(4, len(req.text))
        duration = min(6.0, max(0.7, 0.14 * text_len))

        n = int(self.sample_rate * duration)
        t = np.linspace(0.0, duration, n, endpoint=False, dtype=np.float32)

        # Speech-like syllable amplitude envelope so 25fps lip-sync shows realistic opening/closing
        syllable_rate = 4.2 + (digest % 3) * 0.4
        env = 0.5 + 0.5 * np.sin(2.0 * np.pi * syllable_rate * t)
        env = np.clip(env, 0.12, 1.0)
        # Smooth attack & release
        fade = min(int(self.sample_rate * 0.04), n // 4)
        if fade > 0:
            env[:fade] *= np.linspace(0.0, 1.0, fade, dtype=np.float32)
            env[-fade:] *= np.linspace(1.0, 0.0, fade, dtype=np.float32)

        pitch_mod = 1.0 + 0.06 * np.sin(2.0 * np.pi * 1.9 * t)
        phase = 2.0 * np.pi * np.cumsum(base_freq * pitch_mod) / self.sample_rate
        signal = 0.65 * np.sin(phase) + 0.25 * np.sin(2.0 * phase) + 0.10 * np.sin(3.0 * phase)
        pcm = np.clip(signal * env * 0.28 * 32767.0, -32768, 32767).astype(np.int16)

        req.out_wav_path.parent.mkdir(parents=True, exist_ok=True)
        with wave.open(str(req.out_wav_path), "wb") as wf:
            wf.setnchannels(1)
            wf.setsampwidth(2)
            wf.setframerate(self.sample_rate)
            wf.writeframes(pcm.tobytes())

        return SynthesisResult(
            ok=True,
            provider=self.name,
            out_wav_path=req.out_wav_path,
            duration_seconds=round(duration, 3),
            metadata={"base_freq_hz": round(base_freq, 1), "sample_rate": self.sample_rate},
        )
