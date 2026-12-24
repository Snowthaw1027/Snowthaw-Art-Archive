"""Provider-agnostic voice synthesis driver using voice_cast_lock.json."""

from __future__ import annotations

from pathlib import Path
from typing import Any

from ..utils import read_json
from .providers.base import SynthesisRequest, TTSProvider
from .providers.gemini_tts import GeminiTTSProvider
from .providers.gpt_sovits_local import GPTSoVITSLocalProvider
from .providers.irodori_local import IrodoriLocalProvider
from .providers.mock_tone import MockToneProvider
from .voice_lock import strict_route_speaker


def create_provider(name: str, cfg: dict[str, Any] | None = None) -> TTSProvider:
    c = cfg or {}
    if name == "irodori_local":
        ic = c.get("irodori_local", {})
        return IrodoriLocalProvider(
            base_url=ic.get("base_url", "http://127.0.0.1:8000"),
            endpoint=ic.get("endpoint", "/tts"),
            timeout_s=int(ic.get("timeout_s", 120)),
        )
    if name == "gpt_sovits_local":
        gc = c.get("gpt_sovits_local", {})
        return GPTSoVITSLocalProvider(
            base_url=gc.get("base_url", "http://127.0.0.1:9880"),
            timeout_s=int(gc.get("timeout_s", 120)),
        )
    if name == "gemini_tts":
        tc = c.get("gemini_tts", {})
        return GeminiTTSProvider(
            model=tc.get("model", "gemini-3.8-flash-tts"),
            api_key_env=tc.get("api_key_env", "GEMINI_API_KEY"),
            timeout_s=int(tc.get("timeout_s", 120)),
        )
    if name == "mock_tone":
        return MockToneProvider()
    raise ValueError(f"Unsupported TTS provider: {name}")


def _resolve_slot(role_data: dict[str, Any], emotion_slot: str) -> dict[str, Any]:
    slots = role_data.get("slots", [])
    if not slots:
        raise ValueError(f"Role '{role_data.get('role_id')}' has no registered slots.")
    target = (emotion_slot or "").lower()
    for s in slots:
        if s.get("slot_id", "").lower() == target or target in s.get("slot_id", "").lower():
            return s
    return slots[0]


def synthesize_voice_plan(
    plan_path: str | Path,
    lock_path: str | Path,
    out_dir: str | Path,
    provider_override: str | None = None,
    dry_run: bool = False,
    skip_narrator: bool = False,
    voice_cfg: dict[str, Any] | None = None,
) -> dict[str, Any]:
    plan = read_json(plan_path)
    lock_p = Path(lock_path).resolve()
    lock = read_json(lock_p)
    lock_dir = lock_p.parent
    roles = lock.get("roles", {})
    default_provider = provider_override or lock.get("default_provider", "irodori_local")
    out = Path(out_dir)
    out.mkdir(parents=True, exist_ok=True)

    providers_cache: dict[str, TTSProvider] = {}
    synthesized = 0
    skipped = 0
    failed = 0
    errors: list[dict[str, str]] = []
    dry_preview: list[dict[str, Any]] = []

    for job in plan.get("jobs", []):
        pid = job["pid"]
        speaker = job.get("speaker") or job.get("speaker_actor") or ""
        try:
            role_id = strict_route_speaker(speaker, roles, pid=pid, slot=job.get("emotion_slot", ""))
        except Exception as exc:
            failed += 1
            errors.append({"pid": pid, "error": str(exc)})
            continue

        if role_id == "narrator" and skip_narrator:
            skipped += 1
            continue
        if role_id == "narrator" and "narrator" not in roles:
            skipped += 1
            continue

        role_data = roles[role_id]
        prov_name = provider_override or role_data.get("provider", default_provider)
        if prov_name == "protected_readonly":
            skipped += 1
            continue

        slot = _resolve_slot(role_data, job.get("emotion_slot", "neutral"))
        rel_ref = slot.get("golden_ref_file", "")
        ref_path = (lock_dir / rel_ref).resolve() if rel_ref and not Path(rel_ref).is_absolute() else Path(rel_ref)
        out_wav = out / f"{pid}.wav"

        if dry_run:
            dry_preview.append({
                "pid": pid,
                "role_id": role_id,
                "slot_id": slot.get("slot_id"),
                "provider": prov_name,
                "out_wav": str(out_wav),
            })
            continue

        if prov_name not in providers_cache:
            providers_cache[prov_name] = create_provider(prov_name, voice_cfg)
        provider = providers_cache[prov_name]

        req = SynthesisRequest(
            pid=pid,
            role_id=role_id,
            slot_id=slot.get("slot_id", "neutral"),
            text=job["text"],
            language=job.get("language", "ja"),
            out_wav_path=out_wav,
            ref_audio_path=ref_path if ref_path.is_file() else None,
            ref_text=slot.get("prompt_text", ""),
            ref_lang=slot.get("prompt_lang", "ja"),
            style_prompt=slot.get("style_prompt", ""),
            inference_params=role_data.get("inference_params", {}),
            weights=role_data.get("weights", {}),
        )
        res = provider.synthesize(req)
        if res.ok:
            synthesized += 1
        else:
            failed += 1
            errors.append({"pid": pid, "provider": prov_name, "error": res.error or "unknown error"})

    return {
        "dry_run": dry_run,
        "provider": default_provider,
        "synthesized": synthesized,
        "skipped": skipped,
        "failed": failed,
        "errors": errors,
        "preview": dry_preview[:20] if dry_run else [],
    }
