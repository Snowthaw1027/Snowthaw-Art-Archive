"""Voice loudness normalization, quality gating, FFmpeg OGG export, and 25fps lip-sync envelopes."""

from __future__ import annotations

import base64
import subprocess
import wave
from pathlib import Path
from typing import Any

import numpy as np

from ..utils import write_json

DEFAULT_STANDARD_RMS = 0.084
DEFAULT_WHISPER_RMS = 0.046
DEFAULT_PEAK_LIMIT = 0.89125


def quality_issue(samples: np.ndarray, sample_rate: int) -> str | None:
    if samples.size == 0 or sample_rate <= 0:
        return "empty_audio"
    norm = samples.astype(np.float32) / 32768.0
    sec_blocks = [
        float(np.sqrt(np.mean(norm[i : i + sample_rate] ** 2)))
        for i in range(0, len(norm), sample_rate)
    ]
    if not sec_blocks or max(sec_blocks) < 0.008:
        return "nearly_silent"
    voiced = sum(1 for v in sec_blocks if v >= 0.008)
    if len(sec_blocks) >= 6 and (voiced / len(sec_blocks)) < 0.3:
        return "excessive_silence"
    return None


def normalize_pcm_rms(
    samples: np.ndarray,
    target_rms: float = DEFAULT_STANDARD_RMS,
    peak_limit: float = DEFAULT_PEAK_LIMIT,
) -> np.ndarray:
    if samples.size == 0:
        return samples.astype(np.int16, copy=False)
    work = samples.astype(np.float32) / 32768.0
    rms = float(np.sqrt(np.mean(work * work)))
    if rms > 1e-6:
        gain = target_rms / rms
        peak = float(np.max(np.abs(work)))
        if peak * gain > peak_limit:
            gain = peak_limit / peak
        work = work * gain
    return np.clip(np.round(work * 32767.0), -32768, 32767).astype(np.int16)


def compute_lipsync_envelope(samples: np.ndarray, sample_rate: int, fps: int = 25) -> str:
    """Compute base64-encoded 0..255 RMS envelope matching dialogue_rigs.rpy exactly."""
    if samples.size == 0 or sample_rate <= 0:
        return ""
    norm = samples.astype(np.float32) / 32768.0
    step = max(1, int(round(sample_rate / float(fps))))
    levels: list[float] = []
    for i in range(0, len(norm), step):
        seg = norm[i : i + step]
        if seg.size == 0:
            break
        levels.append(float(np.sqrt(np.mean(seg * seg))))
    if not levels:
        return ""
    max_lvl = max(levels)
    if max_lvl < 1e-6:
        raw = bytes([0] * len(levels))
    else:
        raw = bytes(int(np.clip(round((v / max_lvl) * 255.0), 0, 255)) for v in levels)
    return base64.b64encode(raw).decode("ascii")


def _read_wav_mono_int16(path: Path) -> tuple[np.ndarray, int]:
    with wave.open(str(path), "rb") as wf:
        ch = wf.getnchannels()
        sw = wf.getsampwidth()
        sr = wf.getframerate()
        raw = wf.readframes(wf.getnframes())
    if sw != 2:
        raise ValueError(f"Expected 16-bit PCM WAV, got sample_width={sw}: {path}")
    arr = np.frombuffer(raw, dtype=np.int16)
    if ch > 1:
        arr = arr.reshape(-1, ch).mean(axis=1).astype(np.int16)
    return arr, sr


def _write_wav_mono_int16(path: Path, samples: np.ndarray, sr: int) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with wave.open(str(path), "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(sr)
        wf.writeframes(samples.tobytes())


def postprocess_voice_directory(
    wav_dir: str | Path,
    out_ogg_dir: str | Path,
    out_lipsync_json: str | Path,
    fps: int = 25,
    whisper_pids: set[str] | None = None,
    standard_rms: float = DEFAULT_STANDARD_RMS,
    whisper_rms: float = DEFAULT_WHISPER_RMS,
    peak_limit: float = DEFAULT_PEAK_LIMIT,
    ffmpeg_bin: str = "ffmpeg",
) -> dict[str, Any]:
    in_dir = Path(wav_dir)
    ogg_dir = Path(out_ogg_dir)
    ogg_dir.mkdir(parents=True, exist_ok=True)
    whispers = whisper_pids or set()

    lipsync_lines: dict[str, list[str]] = {}
    processed = 0
    flagged: list[dict[str, str]] = []
    norm_dir = ogg_dir.parent / "_normalized_wav"
    norm_dir.mkdir(parents=True, exist_ok=True)

    for wav_path in sorted(in_dir.glob("*.wav")):
        pid = wav_path.stem
        samples, sr = _read_wav_mono_int16(wav_path)
        issue = quality_issue(samples, sr)
        if issue:
            flagged.append({"pid": pid, "issue": issue})
            continue
        target = whisper_rms if pid in whispers else standard_rms
        normed = normalize_pcm_rms(samples, target_rms=target, peak_limit=peak_limit)
        tmp_wav = norm_dir / f"{pid}.wav"
        _write_wav_mono_int16(tmp_wav, normed, sr)

        ogg_path = ogg_dir / f"{pid}.ogg"
        cmd = [
            ffmpeg_bin, "-y", "-loglevel", "error",
            "-i", str(tmp_wav),
            "-c:a", "libvorbis", "-q:a", "4",
            str(ogg_path),
        ]
        subprocess.run(cmd, check=True)
        lipsync_lines[pid] = [".ogg", compute_lipsync_envelope(normed, sr, fps=fps)]
        processed += 1

    write_json(out_lipsync_json, {"schema_version": 1, "fps": fps, "lines": lipsync_lines})
    return {
        "processed": processed,
        "flagged": flagged,
        "ogg_dir": str(ogg_dir),
        "lipsync_json": str(out_lipsync_json),
    }
