"""Stage 0-6 state machine and human-confirmed Stage Gate enforcement."""

from __future__ import annotations

from pathlib import Path
from typing import Any

from .utils import local_now_iso, read_json, sha256_file, write_json

PILOT_TO_BATCH_REQUIRES_CONFIRM = {
    "stage1_story",
    "stage2_voice",
    "stage3_sprites",
    "stage4_bg_cg",
}

REQUIRED_HANDOFF_ITEMS = (
    "00_STATE.json",
    "01_BIBLE.md",
    "02_MANIFESTS",
    "03_REVIEW_QUEUE",
)


def validate_handoff_pack(project_dir: str | Path) -> tuple[bool, list[str]]:
    root = Path(project_dir)
    missing = [item for item in REQUIRED_HANDOFF_ITEMS if not (root / item).exists()]
    return len(missing) == 0, missing


def refresh_handoff_hashes(project_dir: str | Path) -> dict[str, str]:
    root = Path(project_dir)
    state_path = root / "00_STATE.json"
    state = read_json(state_path)
    hashes: dict[str, str] = {}
    for rel in ("01_BIBLE.md",):
        p = root / rel
        if p.is_file():
            hashes[rel] = sha256_file(p)
    manifests_dir = root / "02_MANIFESTS"
    if manifests_dir.is_dir():
        for p in sorted(manifests_dir.glob("*.json")):
            hashes[p.relative_to(root).as_posix()] = sha256_file(p)
    state["handoff_hashes"] = hashes
    state["updated_at"] = local_now_iso()
    write_json(state_path, state)
    return hashes


def check_human_gate_artifact(artifact_path: str | Path) -> tuple[bool, str]:
    p = Path(artifact_path)
    if not p.is_file():
        return False, f"Gate artifact not found: {p}"
    try:
        data = read_json(p)
    except Exception as exc:
        return False, f"Invalid JSON in gate artifact {p}: {exc}"
    if data.get("human_confirmed") is not True:
        return False, f"Gate artifact lacks human_confirmed=true: {p}"
    return True, "human_confirmed=true verified"


def advance_stage(
    project_dir: str | Path,
    stage_name: str,
    target_status: str,
    gate_artifact: str | Path | None = None,
    notes: str = "",
    force: bool = False,
) -> dict[str, Any]:
    root = Path(project_dir)
    state_path = root / "00_STATE.json"
    state = read_json(state_path)
    if stage_name not in state["stages"]:
        raise KeyError(f"Unknown stage: {stage_name}")

    valid_statuses = {
        "pending",
        "pilot_in_progress",
        "awaiting_human_gate",
        "approved_for_batch",
        "batch_complete",
        "verified",
    }
    if target_status not in valid_statuses:
        raise ValueError(f"Invalid target status: {target_status}")

    confirmed = state["stages"][stage_name].get("human_confirmed", False)
    artifact_str = str(gate_artifact) if gate_artifact else state["stages"][stage_name].get("gate_artifact")

    if target_status in ("approved_for_batch", "batch_complete") and stage_name in PILOT_TO_BATCH_REQUIRES_CONFIRM and not force:
        if not artifact_str:
            raise PermissionError(
                f"[STAGE GATE BLOCK] Stage '{stage_name}' cannot enter '{target_status}' "
                "without a human-confirmed gate artifact JSON (human_confirmed=true)."
            )
        ok, msg = check_human_gate_artifact(artifact_str)
        if not ok:
            raise PermissionError(f"[STAGE GATE BLOCK] {msg}")
        confirmed = True

    state["stages"][stage_name] = {
        "status": target_status,
        "gate_artifact": artifact_str,
        "human_confirmed": bool(confirmed),
        "updated_at": local_now_iso(),
        "notes": notes or state["stages"][stage_name].get("notes", ""),
    }
    state["updated_at"] = local_now_iso()
    write_json(state_path, state)
    return state["stages"][stage_name]


def format_gate_status(project_dir: str | Path) -> str:
    root = Path(project_dir)
    ok_pack, missing = validate_handoff_pack(root)
    state = read_json(root / "00_STATE.json")
    lines = [
        f"=== Project Gate Status: {state['title']} ({state['project_id']}) ===",
        f"Style: {state['active_style_preset']} | Voice: {state['voice_provider']} | Dynamic: {state.get('dynamic_tier', 'tier1_static_atl')}",
        f"4-piece handoff intact: {'YES' if ok_pack else 'NO (missing: ' + ', '.join(missing) + ')'}",
        "",
    ]
    for sname, sdata in state["stages"].items():
        flag = "HUMAN_OK" if sdata.get("human_confirmed") else "UNCONF  "
        lines.append(f"  {sname:20s} | {sdata['status']:20s} | {flag} | {sdata.get('notes', '')}")
    return "\n".join(lines)
