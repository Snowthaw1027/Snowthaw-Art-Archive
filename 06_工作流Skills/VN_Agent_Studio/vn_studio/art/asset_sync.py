"""Dual-track asset sync: transactionally materialize human-confirmed selections into
both English runtime paths (04_ASSETS/runtime/) and Chinese review mirrors (04_ASSETS/review_cn/).
"""

from __future__ import annotations

import os
import re
import shutil
from pathlib import Path
from typing import Any

from ..utils import local_now_iso, read_json, sha256_file, write_json

INVALID_WIN_CHARS = re.compile(r'[<>:"/\\|?*\x00-\x1f]+')


def _safe_cn_filename(text: str) -> str:
    cleaned = INVALID_WIN_CHARS.sub("_", (text or "").strip()).strip(" .")
    return cleaned[:60] if cleaned else "未命名"


def _load_cn_label_map(manifests_dir: Path) -> tuple[dict[str, str], dict[str, str]]:
    """Return (slot_to_cn_label, actor_to_cn_name) from art_manifest.json & characters_config.json."""
    slot_labels: dict[str, str] = {}
    actor_names: dict[str, str] = {}

    chars_path = manifests_dir / "characters_config.json"
    if chars_path.is_file():
        cdata = read_json(chars_path)
        for cid, info in (cdata.get("characters") or {}).items():
            actor_names[cid] = str(info.get("display_name") or cid)

    art_path = manifests_dir / "art_manifest.json"
    if art_path.is_file():
        adata = read_json(art_path)
        for sp in adata.get("sprites", []):
            slot = sp.get("slot") or sp.get("id")
            if slot:
                actor = sp.get("character") or str(slot).split("_", 1)[0]
                cname = actor_names.get(actor, actor)
                desc = sp.get("cn_label") or sp.get("pose_and_expression") or slot
                slot_labels[slot] = f"{cname}_{str(desc)[:18]}"
        for bg in adata.get("backgrounds", []):
            slot = bg.get("slot") or bg.get("id")
            if slot:
                slot_labels[slot] = str(bg.get("cn_label") or bg.get("scene_description") or slot)[:24]
        for cg in adata.get("cgs", []):
            slot = cg.get("slot") or cg.get("id")
            if slot:
                slot_labels[slot] = str(cg.get("cn_label") or cg.get("scene_description") or slot)[:24]

    cg_path = manifests_dir / "cg_manifest.json"
    if cg_path.is_file():
        cgdata = read_json(cg_path)
        for item in cgdata.get("cgs", []):
            cid = item.get("id")
            if cid and item.get("title"):
                slot_labels[cid] = str(item["title"])

    return slot_labels, actor_names


def _atomic_copy(src: Path, dst: Path) -> None:
    dst.parent.mkdir(parents=True, exist_ok=True)
    tmp = dst.with_suffix(dst.suffix + ".tmp")
    shutil.copy2(src, tmp)
    os.replace(tmp, dst)


def sync_selected_assets(
    project_dir: str | Path,
    selection_path: str | Path,
    catalog_path: str | Path | None = None,
    sync_to_renpy: bool = True,
) -> dict[str, Any]:
    """Validate human_confirmed=true selection and sync to:
    1) 04_ASSETS/runtime/{bg,cg,characters}/<english_id>.<ext>
    2) 04_ASSETS/review_cn/{01_游戏背景_BG,02_游戏CG,03_角色立绘_Sprites}/<中文名>__<english_id>.<ext>
    3) Optionally 05_RENPY_GAME/game/images/... (when sync_to_renpy=True)
    """
    root = Path(project_dir).resolve()
    sel_p = Path(selection_path).resolve()
    selection = read_json(sel_p)
    if selection.get("schema_version") != 1 or selection.get("human_confirmed") is not True:
        raise ValueError("asset_selection.json must contain schema_version=1 and human_confirmed=true.")

    raw_sel = selection.get("selections", [])
    if not isinstance(raw_sel, list) or not raw_sel:
        raise ValueError("No selections found in asset_selection.json.")

    cp_raw = catalog_path or selection.get("catalog")
    if not cp_raw:
        raise ValueError("No catalog path specified in selection or arguments.")
    cp = Path(cp_raw)
    cp = cp if cp.is_absolute() else (sel_p.parent / cp)
    cp = cp.resolve()
    catalog = read_json(cp)
    by_id = {c["id"]: c for c in catalog.get("candidates", []) if c.get("id")}

    manifests_dir = root / "02_MANIFESTS"
    slot_labels, actor_names = _load_cn_label_map(manifests_dir)

    runtime_root = root / "04_ASSETS" / "runtime"
    review_cn_root = root / "04_ASSETS" / "review_cn"
    renpy_images = root / "05_RENPY_GAME" / "game" / "images"

    synced_records: list[dict[str, Any]] = []
    for choice in raw_sel:
        cid = choice.get("candidate_id")
        item = by_id.get(cid)
        if not item:
            raise ValueError(f"Unknown candidate_id '{cid}' in catalog {cp}")
        src = (cp.parent / item["path"]).resolve()
        if not src.is_file():
            raise FileNotFoundError(f"Candidate image missing: {src}")
        actual_sha = sha256_file(src)
        if item.get("sha256") and actual_sha.lower() != str(item["sha256"]).lower():
            raise ValueError(f"SHA256 mismatch for candidate '{cid}'")

        kind = str(item["kind"]).lower()
        slot = str(item["slot"]).rsplit("/", 1)[-1]
        ext = src.suffix.lower()
        cn_tag = _safe_cn_filename(slot_labels.get(slot, slot))

        if kind == "bg":
            rt_rel = Path("bg") / f"{slot}{ext}"
            cn_rel = Path("01_游戏背景_BG") / f"{cn_tag}__{slot}{ext}"
        elif kind == "cg":
            rt_rel = Path("cg") / f"{slot}{ext}"
            cn_rel = Path("02_游戏CG") / f"{cn_tag}__{slot}{ext}"
        elif kind in ("character", "characters", "sprite"):
            actor = slot.split("_", 1)[0]
            actor_cn = _safe_cn_filename(actor_names.get(actor, actor))
            rt_rel = Path("characters") / actor / f"{slot}{ext}"
            cn_rel = Path("03_角色立绘_Sprites") / f"{actor_cn}_{actor}" / f"{cn_tag}__{slot}{ext}"
        else:
            raise ValueError(f"Unsupported candidate kind: {kind}")

        rt_dst = runtime_root / rt_rel
        cn_dst = review_cn_root / cn_rel
        _atomic_copy(src, rt_dst)
        _atomic_copy(src, cn_dst)
        if sync_to_renpy and (root / "05_RENPY_GAME" / "game").is_dir():
            _atomic_copy(src, renpy_images / rt_rel)

        synced_records.append({
            "candidate_id": cid,
            "kind": kind,
            "slot": slot,
            "sha256": actual_sha,
            "runtime_path": rt_rel.as_posix(),
            "review_cn_path": cn_rel.as_posix(),
        })

    index_path = review_cn_root / "ASSET_INDEX_CN.json"
    write_json(index_path, {
        "schema_version": 1,
        "synced_at": local_now_iso(),
        "selection_source": str(sel_p),
        "count": len(synced_records),
        "assets": synced_records,
    })

    return {
        "ok": True,
        "synced_count": len(synced_records),
        "runtime_root": str(runtime_root),
        "review_cn_root": str(review_cn_root),
        "index_path": str(index_path),
        "assets": synced_records,
    }
