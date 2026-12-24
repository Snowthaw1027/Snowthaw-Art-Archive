"""Ruby-safe Japanese text chunking, nonverbal filtering, and voice plan extraction."""

from __future__ import annotations

import re
from pathlib import Path
from typing import Any

from ..utils import read_json, write_json

NONVERBAL_STRIP_RE = re.compile(r"[「」『』（）()\s…⋯・、。，,.！？!?；;：:〜～ー―—\-]")
HAS_PRONOUNCEABLE_RE = re.compile(r"[ぁ-んァ-ヶ一-龯A-Za-z0-9]")
RUBY_SPACE_RE = re.compile(r"(?<=[ぁ-んァ-ヶ一-龯])\s+(?=[ぁ-んァ-ヶ一-龯])")


def nonverbal_reason(text: str) -> str | None:
    """Return exclusion reason for lines that should not be sent to TTS."""
    cleaned = NONVERBAL_STRIP_RE.sub("", text or "")
    if not cleaned:
        return "punctuation_only"
    if re.fullmatch(r"[っッ]+", cleaned):
        return "nonverbal_reaction_only"
    if not HAS_PRONOUNCEABLE_RE.search(cleaned):
        return "punctuation_only"
    return None


def text_chunks(text: str, limit: int = 90) -> list[str]:
    """Split Japanese/Chinese dialogue safely without breaking on EPUB ruby spaces."""
    s = RUBY_SPACE_RE.sub("", text or "")
    s = s.strip().strip("「」『』（）()")
    if not s:
        return []
    units = re.findall(r".+?(?:[。！？!?、，,；;]|$)", s)
    chunks: list[str] = []
    cur = ""
    for unit in units:
        while len(unit) > limit:
            if cur:
                chunks.append(cur)
                cur = ""
            chunks.append(unit[:limit])
            unit = unit[limit:]
        if len(cur) + len(unit) > limit:
            if cur:
                chunks.append(cur)
            cur = unit
        else:
            cur += unit
    if cur:
        chunks.append(cur)
    return [c for c in chunks if nonverbal_reason(c) is None]


def build_voice_plan_from_script(script_path: str | Path, out_path: str | Path) -> dict[str, Any]:
    script = read_json(script_path)
    jobs: list[dict[str, Any]] = []
    excluded: list[dict[str, Any]] = []

    for seg in script.get("segments", []):
        if seg.get("delete_candidate"):
            excluded.append({"pid": seg["pid"], "reason": "marked_delete_candidate"})
            continue
        pid = seg["pid"]
        speaker = str(seg.get("speaker") or "").strip()
        actor = str(seg.get("speaker_actor") or "").strip()
        jp = str(seg.get("jp_text") or "").strip()
        cn = str(seg.get("cn_text") or "").strip()
        spoken_text = jp or cn
        lang = "ja" if jp else "zh"

        reason = nonverbal_reason(spoken_text)
        if reason:
            excluded.append({"pid": pid, "speaker": speaker, "reason": reason})
            continue

        is_whisper = bool(seg.get("is_monologue")) or actor == "narrator"
        jobs.append({
            "pid": pid,
            "chapter_id": seg.get("chapter_id", ""),
            "speaker": speaker,
            "speaker_actor": actor,
            "emotion_slot": seg.get("emotion_slot") or "neutral",
            "text": spoken_text,
            "language": lang,
            "is_monologue": is_whisper,
            "chunks": text_chunks(spoken_text),
            "needs_revoice": bool(seg.get("needs_revoice", False)),
        })

    plan = {
        "schema_version": "1.0.0",
        "source_script": str(script_path),
        "summary": {
            "total_segments": len(script.get("segments", [])),
            "speakable_jobs": len(jobs),
            "excluded": len(excluded),
        },
        "jobs": jobs,
        "excluded": excluded,
    }
    write_json(out_path, plan)
    return plan
