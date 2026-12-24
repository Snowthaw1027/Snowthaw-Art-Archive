"""Engine-independent, config-driven asset selection validation and transactional import.

Generalized from Mamono_V01/game/python-packages/vn_assets.py so any VN project
defines its own characters/emotions/BGs/CGs via project_slots.json instead of hardcoding.
"""

from __future__ import annotations

import hashlib
import json
import os
import re
import shutil
import tempfile
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

IMAGE_EXTENSIONS = (".png", ".jpg", ".jpeg", ".webp")
REJECTED_STATUSES = {
    "rejected", "reject", "failed", "missing", "pending",
    "quarantined", "needs_revision", "revision_required", "qa_pending",
}


class SelectionError(ValueError):
    pass


def read_json(path: str | Path) -> Any:
    with open(path, encoding="utf-8-sig") as f:
        return json.load(f)


def digest(path: str | Path) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()


def bounded_path(root: str | Path, relative: str) -> Path:
    if not isinstance(relative, str) or not relative or "\\" in relative:
        raise SelectionError("Candidate path must be a non-empty forward-slash relative path.")
    part = Path(relative)
    if part.is_absolute() or ".." in part.parts:
        raise SelectionError(f"Candidate path escapes catalog directory: {relative}")
    resolved = (Path(root) / part).resolve()
    try:
        resolved.relative_to(Path(root).resolve())
    except ValueError as exc:
        raise SelectionError(f"Candidate escapes catalog directory: {relative}") from exc
    return resolved


def normalize_slot(kind: str, stem: str, slot_registry: dict[str, Any] | None = None) -> str:
    if isinstance(stem, str) and "/" in stem:
        canonical = normalize_slot(kind, stem.rsplit("/", 1)[1], slot_registry)
        if stem != canonical:
            raise SelectionError(f"Slot directory mismatch: {stem} vs {canonical}")
        return canonical

    if kind in ("bg", "cg"):
        if not re.fullmatch(r"[a-z0-9_]+", stem or ""):
            raise SelectionError(f"Invalid {kind} slot name: {stem}")
        if kind == "bg" and not stem.startswith("bg_"):
            raise SelectionError("Background slots must start with 'bg_'.")
        if kind == "cg" and not stem.startswith("cg_"):
            raise SelectionError("CG slots must start with 'cg_'.")
        return f"{kind}/{stem}"

    if kind in ("character", "characters"):
        if not re.fullmatch(r"[a-z0-9_]+", stem or ""):
            raise SelectionError(f"Invalid character slot name: {stem}")
        if slot_registry and slot_registry.get("emotions"):
            emotions_map = slot_registry["emotions"]
            for owner, attrs in emotions_map.items():
                if stem in (f"{owner}_{a}" for a in attrs):
                    return f"characters/{owner}/{stem}"
            raise SelectionError(f"Unknown character/emotion slot: {stem}")
        owner = stem.split("_", 1)[0]
        return f"characters/{owner}/{stem}"

    raise SelectionError(f"Unknown candidate kind: {kind}")


def inspect_pillow(path: str | Path) -> dict[str, Any]:
    from PIL import Image
    with Image.open(path) as im:
        im.load()
        has_alpha = "A" in im.getbands() or "transparency" in im.info
        alpha = im.convert("RGBA").getchannel("A")
        bbox = alpha.point(lambda v: 255 if v > 1 else 0).getbbox()
        return {
            "width": im.width,
            "height": im.height,
            "has_alpha": has_alpha,
            "alpha_extrema": list(alpha.getextrema()),
            "bbox": list(bbox) if bbox else None,
        }


def plan_selection(
    selection_path: str | Path,
    project_root: str | Path,
    catalog_path: str | Path | None = None,
    slot_registry: dict[str, Any] | None = None,
    inspector=inspect_pillow,
) -> dict[str, Any]:
    root = Path(project_root).resolve()
    sel_p = Path(selection_path).resolve()
    selection = read_json(sel_p)
    if selection.get("schema_version") != 1 or selection.get("human_confirmed") is not True:
        raise SelectionError("Selection must contain schema_version=1 and human_confirmed=true.")
    raw = selection.get("selections", [])
    if not isinstance(raw, list) or not raw:
        raise SelectionError("No human selections were supplied.")

    cp = catalog_path or selection.get("catalog")
    if not cp:
        raise SelectionError("No candidate catalog specified.")
    cp_path = Path(cp)
    cp_path = cp_path if cp_path.is_absolute() else (sel_p.parent / cp_path)
    cp_path = cp_path.resolve()

    catalog = read_json(cp_path)
    by_id: dict[str, dict[str, Any]] = {}
    for item in catalog.get("candidates", []):
        cid = item.get("id")
        if not cid or cid in by_id:
            raise SelectionError("Missing or duplicate candidate ID in catalog.")
        by_id[cid] = item

    if slot_registry is None:
        reg_cand = root / "game" / "project_slots.json"
        if reg_cand.is_file():
            slot_registry = read_json(reg_cand)

    imports = []
    seen = set()
    for choice in raw:
        cid = choice.get("candidate_id")
        item = by_id.get(cid)
        if not item:
            raise SelectionError(f"Unknown candidate ID: {cid}")
        status = str(item.get("status", "")).lower()
        qa = str((item.get("review") or {}).get("qa_status", "")).lower()
        if status in REJECTED_STATUSES or qa in REJECTED_STATUSES:
            raise SelectionError(f"Candidate is not eligible: {cid} ({status}/{qa})")
        canonical = normalize_slot(item["kind"], item["slot"], slot_registry)
        if canonical in seen:
            raise SelectionError(f"Duplicate selection for slot: {canonical}")
        seen.add(canonical)
        source = bounded_path(cp_path.parent, item["path"])
        if not source.is_file() or source.suffix.lower() not in IMAGE_EXTENSIONS:
            raise SelectionError(f"Missing or unsupported image: {source}")
        actual_sha = digest(source)
        if not item.get("sha256") or actual_sha.lower() != str(item["sha256"]).lower():
            raise SelectionError(f"SHA-256 mismatch for candidate: {cid}")
        info = inspector(source)
        if canonical.startswith("characters/") and (not info["has_alpha"] or info["alpha_extrema"][0] >= 255 or not info["bbox"]):
            raise SelectionError(f"Character image must be transparent PNG: {cid}")
        dest = f"images/{canonical}{source.suffix.lower()}"
        imports.append({
            "candidate_id": cid,
            "slot": canonical,
            "source": str(source),
            "destination": dest,
            "sha256": actual_sha,
            "actual_dimensions": [info["width"], info["height"]],
        })

    return {
        "schema_version": 1,
        "human_confirmed": True,
        "project": str(root),
        "imports": imports,
    }


def apply_plan(plan: dict[str, Any]) -> dict[str, Any]:
    root = Path(plan["project"])
    game = root / "game"
    for item in plan["imports"]:
        if digest(item["source"]) != item["sha256"]:
            raise SelectionError(f"Source changed after validation: {item['candidate_id']}")
    backup_root = root / "local_asset_backups"
    backup_root.mkdir(parents=True, exist_ok=True)
    tx = Path(tempfile.mkdtemp(prefix=datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ-"), dir=backup_root))
    originals = tx / "originals"
    originals.mkdir()

    applied = 0
    for item in plan["imports"]:
        dest = game / item["destination"]
        dest.parent.mkdir(parents=True, exist_ok=True)
        if dest.is_file():
            bk = originals / item["destination"]
            bk.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(dest, bk)
        tmp = dest.with_suffix(dest.suffix + ".tmp")
        shutil.copy2(item["source"], tmp)
        os.replace(tmp, dest)
        applied += 1

    return {"ok": True, "applied": applied, "backup_dir": str(tx)}
