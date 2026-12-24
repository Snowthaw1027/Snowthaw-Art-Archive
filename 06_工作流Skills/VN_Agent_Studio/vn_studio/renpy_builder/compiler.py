"""Compile studio manifests (master_script, characters, audio, cg) into a runnable Ren'Py game."""

from __future__ import annotations

import shutil
from collections import defaultdict
from pathlib import Path
from typing import Any

from ..utils import read_json, write_json


def _renpy_escape(text: str) -> str:
    return (text or "").replace("\\", "\\\\").replace('"', '\\"').replace("{", "{{").replace("[", "[[").replace("\n", "\\n")


def compile_project_to_renpy(project_dir: str | Path) -> dict[str, Any]:
    root = Path(project_dir).resolve()
    manifests = root / "02_MANIFESTS"
    game_dir = root / "05_RENPY_GAME" / "game"
    chapters_dir = game_dir / "chapters"
    chapters_dir.mkdir(parents=True, exist_ok=True)

    proj_cfg = read_json(manifests / "project_config.json")
    master_script = read_json(manifests / "master_script.json")
    chars_cfg = read_json(manifests / "characters_config.json")
    audio_plan = read_json(manifests / "audio_plan.json") if (manifests / "audio_plan.json").is_file() else {"bgm_by_mood": {}, "ambient_by_bg": {}, "sfx_by_pid": {}}
    cg_manifest = read_json(manifests / "cg_manifest.json") if (manifests / "cg_manifest.json").is_file() else {"cgs": []}

    # Sync runtime media assets from 04_ASSETS/runtime/ -> 05_RENPY_GAME/game/{images,audio}/
    rt_assets = root / "04_ASSETS" / "runtime"
    asset_sync_map = {
        "bg": game_dir / "images" / "bg",
        "cg": game_dir / "images" / "cg",
        "characters": game_dir / "images" / "characters",
        "bgm": game_dir / "audio" / "bgm",
        "sfx": game_dir / "audio" / "sfx",
        "voice": game_dir / "audio" / "voice",
    }
    for key, dst in asset_sync_map.items():
        src = rt_assets / key
        if src.is_dir():
            shutil.copytree(src, dst, dirs_exist_ok=True)

    # Copy core runtime JSONs
    write_json(game_dir / "project_config.json", proj_cfg)
    write_json(game_dir / "characters_config.json", chars_cfg)
    write_json(game_dir / "audio_plan.json", audio_plan)
    write_json(game_dir / "cg_manifest.json", cg_manifest)

    lipsync_src = manifests / "dialogue_voice_levels.json"
    if lipsync_src.is_file():
        shutil.copy2(lipsync_src, game_dir / "dialogue_voice_levels.json")

    # Build story_direction.json, source_index.json, and chapter .rpy files
    by_chapter: dict[str, list[dict[str, Any]]] = defaultdict(list)
    story_direction: dict[str, dict[str, Any]] = {}
    source_index: list[dict[str, Any]] = []
    emotions_registry: dict[str, set[str]] = defaultdict(set)

    last_bg = None
    last_bgm = None
    for seg in master_script.get("segments", []):
        if seg.get("delete_candidate"):
            continue
        pid = seg["pid"]
        ch_id = seg["chapter_id"]
        by_chapter[ch_id].append(seg)

        bg = seg.get("bg_id") or last_bg
        if bg:
            last_bg = bg
        bgm = seg.get("bgm_mood") or last_bgm
        if bgm:
            last_bgm = bgm

        cast = list(seg.get("present_cast") or [])
        actor = seg.get("speaker_actor") or "narrator"
        emo = seg.get("emotion_slot") or "neutral"
        if actor and actor != "narrator":
            emotions_registry[actor].add(emo)
        emotions = {}
        for c in cast:
            c_emo = emo if c == actor else "neutral"
            emotions[c] = c_emo
            emotions_registry[c].add(c_emo)

        story_direction[pid] = {
            "source_bg": bg or "",
            "source_cg": seg.get("cg_id"),
            "spec_bg": bg or "",
            "spec_cg": seg.get("cg_id"),
            "cold_tint": False,
            "cast": cast,
            "emotions": emotions,
            "speaker_actor": actor,
            "motion": seg.get("motion"),
            "bgm_mood": bgm,
            "ambient": seg.get("ambient"),
            "sfx_cue": seg.get("sfx_cue"),
        }

        source_index.append({
            "id": pid,
            "chapter": ch_id,
            "speaker": seg.get("speaker", "旁白"),
            "cn_text": seg.get("cn_text", ""),
            "source_label": f"vn_{ch_id.lower()}",
            "continuation": [],
        })

    # Emit chapters + compiled entry label
    chapter_labels: list[str] = []
    for ch in master_script.get("chapters", []):
        ch_id = ch["chapter_id"]
        segs = by_chapter.get(ch_id, [])
        if not segs:
            continue
        lbl = f"vn_{ch_id.lower()}"
        chapter_labels.append(lbl)
        lines = [
            "# -*- coding: utf-8 -*-",
            f"# Auto-compiled from master_script.json ({ch_id})",
            "",
            f"label {lbl}:",
        ]
        for seg in segs:
            pid = seg["pid"]
            actor = seg.get("speaker_actor") or "narrator"
            cn = _renpy_escape(seg.get("cn_text") or seg.get("jp_text") or "")
            jp = _renpy_escape(seg.get("jp_text") or "")
            lines.append(f'    $ vn_direct("{pid}")')
            lines.append(f'    $ try_voice("{pid}")')
            lines.append(f'    $ vn_jp_text = "{jp}"')
            if actor and actor != "narrator" and actor in chars_cfg.get("characters", {}):
                lines.append(f'    {actor} "{cn}"')
            else:
                lines.append(f'    "{cn}"')
        lines.append("    return")
        (chapters_dir / f"{ch_id.lower()}.rpy").write_text("\n".join(lines) + "\n", encoding="utf-8")

    # Add proper continuation lists in source_index
    for row in source_index:
        sl = row["source_label"]
        if sl in chapter_labels:
            i = chapter_labels.index(sl)
            row["continuation"] = chapter_labels[i + 1 :]

    entry_lines = [
        "# -*- coding: utf-8 -*-",
        "# Auto-compiled chapter sequence entry.",
        "",
        "label vn_compiled_entry:",
    ]
    for lbl in chapter_labels:
        entry_lines.append(f"    call {lbl}")
    entry_lines.append("    return")
    (game_dir / "compiled_chapters.rpy").write_text("\n".join(entry_lines) + "\n", encoding="utf-8")

    write_json(game_dir / "story_direction.json", story_direction)
    write_json(game_dir / "source_index.json", source_index)
    write_json(game_dir / "project_slots.json", {
        "schema_version": 1,
        "emotions": {k: sorted(v) for k, v in emotions_registry.items()},
    })

    # Also save project_slots & story_direction back to 02_MANIFESTS for gate inspection
    write_json(manifests / "story_direction.json", story_direction)
    return {
        "game_dir": str(game_dir),
        "chapter_count": len(chapter_labels),
        "line_count": len(story_direction),
        "character_count": len(chars_cfg.get("characters", {})),
    }
