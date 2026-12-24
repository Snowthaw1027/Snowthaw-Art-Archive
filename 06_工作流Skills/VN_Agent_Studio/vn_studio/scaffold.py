"""Project scaffold generator creating the standard 4-piece handoff layout + Ren'Py template."""

from __future__ import annotations

import shutil
from pathlib import Path
from typing import Any

from .utils import STUDIO_ROOT, ensure_non_destructive_path, local_now_iso, write_json

TEMPLATE_RENPY_DIR = STUDIO_ROOT / "templates" / "renpy_engine_template"

DEFAULT_STAGES = (
    "stage0_init",
    "stage1_story",
    "stage2_voice",
    "stage3_sprites",
    "stage4_bg_cg",
    "stage5_bgm_ui_25d",
    "stage6_renpy",
)


def init_project(
    project_dir: str | Path,
    project_id: str,
    title: str,
    style_preset: str = "anime_vn_default",
    voice_provider: str = "irodori_local",
    dynamic_tier: str = "tier1_static_atl",
    copy_renpy_template: bool = True,
) -> dict[str, Any]:
    root = Path(project_dir).resolve()
    ensure_non_destructive_path(root)

    for rel in (
        "02_MANIFESTS",
        "03_REVIEW_QUEUE/manual_fix_queue",
        "03_REVIEW_QUEUE/image_candidates",
        "03_REVIEW_QUEUE/voice_audition",
        "03_REVIEW_QUEUE/bgm_audition",
        "03_REVIEW_QUEUE/web_packs",
        "04_ASSETS/runtime/bg",
        "04_ASSETS/runtime/cg",
        "04_ASSETS/runtime/characters",
        "04_ASSETS/runtime/bgm",
        "04_ASSETS/runtime/sfx",
        "04_ASSETS/runtime/voice",
        "04_ASSETS/review_cn/01_游戏背景_BG",
        "04_ASSETS/review_cn/02_游戏CG",
        "04_ASSETS/review_cn/03_角色立绘_Sprites",
        "04_ASSETS/raw_25d_layers",
        "05_RENPY_GAME",
    ):
        (root / rel).mkdir(parents=True, exist_ok=True)

    now = local_now_iso()
    stages = {
        s: {
            "status": "verified" if s == "stage0_init" else "pending",
            "gate_artifact": None,
            "human_confirmed": s == "stage0_init",
            "updated_at": now if s == "stage0_init" else None,
            "notes": "Scaffold initialized" if s == "stage0_init" else "",
        }
        for s in DEFAULT_STAGES
    }

    state = {
        "schema_version": "1.0.0",
        "project_id": project_id,
        "title": title,
        "created_at": now,
        "updated_at": now,
        "active_style_preset": style_preset,
        "voice_provider": voice_provider,
        "dynamic_tier": dynamic_tier,
        "stages": stages,
        "handoff_hashes": {},
    }
    write_json(root / "00_STATE.json", state)

    bible_path = root / "01_BIBLE.md"
    if not bible_path.exists():
        bible_path.write_text(
            f"# {title} — 设定集与制作圣经 (01_BIBLE)\n\n"
            f"- **Project ID**: `{project_id}`\n"
            f"- **Active Style Preset**: `{style_preset}`\n"
            f"- **Voice Provider**: `{voice_provider}`\n"
            f"- **Dynamic Tier**: `{dynamic_tier}`\n"
            f"- **Initialized**: {now}\n\n"
            "## 1. 世界观与基调\n- （Stage 1 精读后填入）\n\n"
            "## 2. 核心角色人设卡（外貌锚点 / 性格三态 / 声线推荐）\n- （Stage 1 精读后填入）\n\n"
            "## 3. 专有名词与称呼分层表\n- 同步维护于 `02_MANIFESTS/glossary.json`。\n\n"
            "## 4. 视觉画风 DNA\n- 默认引用 `config/style_presets/anime_vn_default.yaml`，如有自定义参考图请用 Style DNA Extractor 产出 `02_MANIFESTS/style_dna.yaml`。\n",
            encoding="utf-8",
        )

    glossary_path = root / "02_MANIFESTS" / "glossary.json"
    if not glossary_path.exists():
        write_json(glossary_path, {"canonical_terms": {}, "forbidden_terms": {}, "honorific_rules": []})

    constitution_path = root / "02_MANIFESTS" / "adaptation_constitution.json"
    if not constitution_path.exists():
        write_json(constitution_path, {
            "schema_version": "1.0.0",
            "mode": "faithful",
            "allowed_modes": ["faithful", "heavy_rewrite"],
            "whole_segment_ideation": True,
            "tone_guidelines": "保留原作叙事韵味与角色声音辨识度；若切换为 heavy_rewrite，请先在此锁死主角替换、关系转向、称呼分层与三态配比后再启动 Stage 1。",
            "protagonist_swap": {
                "enabled": False,
                "original_name": "",
                "replacement_name": "",
                "replacement_actor_id": "",
                "persona_anchors": [],
            },
            "forbidden_legacy_terms": [],
            "banned_meta_words": ["中幅改编", "原著", "原作", "人设", "旁白君", "本段删改", "轻百合基调"],
            "three_state_balance": {
                "warm_daily": "40%",
                "light_banter": "35%",
                "emotional_highlight": "25%",
            },
        })

    proj_cfg_path = root / "02_MANIFESTS" / "project_config.json"
    if not proj_cfg_path.exists():
        write_json(proj_cfg_path, {
            "project_id": project_id,
            "title": title,
            "version": "0.1.0",
            "save_directory": f"vn_{project_id}_saves",
            "screen_width": 1920,
            "screen_height": 1080,
            "mascot_actors": [],
            "default_direction_mode": "source",
        })

    if copy_renpy_template and TEMPLATE_RENPY_DIR.is_dir():
        dst = root / "05_RENPY_GAME"
        shutil.copytree(TEMPLATE_RENPY_DIR, dst, dirs_exist_ok=True)

    return state
