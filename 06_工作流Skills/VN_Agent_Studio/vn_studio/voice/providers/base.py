"""Abstract base types for pluggable TTS providers."""

from __future__ import annotations

from abc import ABC, abstractmethod
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any


@dataclass
class SynthesisRequest:
    pid: str
    role_id: str
    slot_id: str
    text: str
    language: str
    out_wav_path: Path
    ref_audio_path: Path | None = None
    ref_text: str = ""
    ref_lang: str = "ja"
    style_prompt: str = ""
    inference_params: dict[str, Any] = field(default_factory=dict)
    weights: dict[str, Any] = field(default_factory=dict)


@dataclass
class SynthesisResult:
    ok: bool
    provider: str
    out_wav_path: Path | None = None
    duration_seconds: float = 0.0
    error: str | None = None
    metadata: dict[str, Any] = field(default_factory=dict)


class TTSProvider(ABC):
    name: str = "base"

    @abstractmethod
    def health_check(self) -> tuple[bool, str]:
        """Probe provider readiness without raising."""

    @abstractmethod
    def synthesize(self, req: SynthesisRequest) -> SynthesisResult:
        """Synthesize a single line to req.out_wav_path."""
