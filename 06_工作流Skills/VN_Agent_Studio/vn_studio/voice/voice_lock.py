"""Multi-provider voice_cast_lock.json builder, verifier, and Fail-Fast strict speaker router."""

from __future__ import annotations

import wave
from pathlib import Path
from typing import Any

from ..utils import read_json, sha256_file


def verify_wav_header(filepath: Path) -> tuple[bool, float, str | None]:
    try:
        with wave.open(str(filepath), "rb") as wf:
            frames = wf.getnframes()
            rate = wf.getframerate()
            if rate <= 0:
                return False, 0.0, "Invalid sample rate"
            dur = frames / float(rate)
            return True, round(dur, 3), None
    except Exception as exc:
        return False, 0.0, str(exc)


def strict_route_speaker(speaker: str, roles: dict[str, Any], pid: str = "", slot: str = "") -> str:
    """Explicit Fail-Fast speaker router with ZERO implicit fallback."""
    spk = str(speaker or "").strip()
    if not spk:
        raise ValueError(f"[FAIL-FAST] Speaker cannot be empty for PID '{pid}'.")
    if spk in ("旁白", "narrator"):
        return "narrator"
    if spk in roles:
        return spk
    for role_id, rdata in roles.items():
        aliases = [role_id, rdata.get("display_name", ""), *(rdata.get("aliases") or [])]
        if any(a and (spk == a or a in spk) for a in aliases):
            return role_id
        if slot and slot.upper().startswith(f"{role_id.upper()}_"):
            return role_id
    raise KeyError(
        f"[FAIL-FAST] Unknown speaker '{spk}' (PID '{pid}') has no registered voice role! Refusing implicit fallback."
    )


def verify_voice_lock(lock_path: str | Path, max_ref_duration_s: float = 8.0) -> dict[str, Any]:
    lp = Path(lock_path).resolve()
    if not lp.is_file():
        return {"ok": False, "error": f"Lock file not found: {lp}", "pass_count": 0, "fail_count": 1, "total_slots": 0}

    data = read_json(lp)
    base_dir = lp.parent
    roles = data.get("roles", {})
    total_slots = 0
    pass_count = 0
    fail_count = 0
    issues: list[str] = []

    for role_id, rdata in roles.items():
        provider = rdata.get("provider", data.get("default_provider", "irodori_local"))
        weights = rdata.get("weights") or {}
        if provider == "gpt_sovits_local":
            gpt_p = Path((weights.get("gpt") or {}).get("path", ""))
            sov_p = Path((weights.get("sovits") or {}).get("path", ""))
            if not gpt_p.is_file() or not sov_p.is_file():
                fail_count += 1
                issues.append(f"[{role_id}] Missing GPT-SoVITS weights: gpt={gpt_p.is_file()}, sovits={sov_p.is_file()}")

        for slot in rdata.get("slots", []):
            total_slots += 1
            sid = slot.get("slot_id", "?")
            rel = slot.get("golden_ref_file", "")
            ref_path = (base_dir / rel).resolve() if rel and not Path(rel).is_absolute() else Path(rel)
            if not ref_path.is_file() or ref_path.stat().st_size == 0:
                fail_count += 1
                issues.append(f"[{role_id}:{sid}] Missing or empty golden ref audio: {rel}")
                continue

            actual_sha = sha256_file(ref_path)
            if actual_sha.lower() != str(slot.get("sha256", "")).lower():
                fail_count += 1
                issues.append(f"[{role_id}:{sid}] SHA256 mismatch")
                continue

            valid_wav, dur, err = verify_wav_header(ref_path)
            if not valid_wav:
                fail_count += 1
                issues.append(f"[{role_id}:{sid}] WAV parse failed: {err}")
                continue

            if dur < 0.1 or dur > max_ref_duration_s:
                fail_count += 1
                issues.append(f"[{role_id}:{sid}] Duration {dur}s out of allowed range [0.1, {max_ref_duration_s}]s")
                continue

            exp_dur = float(slot.get("duration_seconds", dur))
            if abs(dur - exp_dur) > 0.05:
                fail_count += 1
                issues.append(f"[{role_id}:{sid}] Duration mismatch: actual={dur}s, locked={exp_dur}s")
                continue

            if not str(slot.get("prompt_text", "")).strip():
                fail_count += 1
                issues.append(f"[{role_id}:{sid}] Empty prompt_text")
                continue

            pass_count += 1

    # Fail-Fast routing self-test
    ff_ok = True
    try:
        strict_route_speaker("", roles, pid="SELFTEST-EMPTY")
        ff_ok = False
        issues.append("[FAIL-FAST] Empty speaker did not raise ValueError")
    except ValueError:
        pass
    try:
        strict_route_speaker("UNREGISTERED_GHOST_SPEAKER_XYZ", roles, pid="SELFTEST-UNKNOWN")
        ff_ok = False
        issues.append("[FAIL-FAST] Unknown speaker did not raise KeyError")
    except KeyError:
        pass
    if not ff_ok:
        fail_count += 1

    return {
        "ok": fail_count == 0 and pass_count == total_slots,
        "role_count": len(roles),
        "total_slots": total_slots,
        "pass_count": pass_count,
        "fail_count": fail_count,
        "fail_fast_routing_ok": ff_ok,
        "issues": issues,
    }
