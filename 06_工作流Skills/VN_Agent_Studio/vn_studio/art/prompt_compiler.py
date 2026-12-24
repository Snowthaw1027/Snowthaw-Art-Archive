"""Compile style_dna.yaml + art manifest into validated, prefix-grouped image_batch_job.json."""

from __future__ import annotations

from collections import defaultdict
from pathlib import Path
from typing import Any

from ..utils import read_json, read_yaml, write_json


def _scan_high_risk_words(text: str, rules: list[dict[str, Any]], job_id: str) -> list[str]:
    warnings: list[str] = []
    for item in rules:
        word = item.get("word", "")
        if word and word in text:
            warnings.append(
                f"[{job_id}] High-risk literal word '{word}' detected ({item.get('reason', '')}). "
                f"Suggested replacement: '{item.get('replacement', '')}'."
            )
    return warnings


def _validate_cg_refs(refs: list[dict[str, Any]], cg_rules: dict[str, Any], job_id: str) -> None:
    cats = {r.get("category", "") for r in refs}
    has_char_master = "角色母图" in cats
    forbidden = set(cg_rules.get("ref_isolation_rules", {}).get("forbid_categories_with_character_master", []))
    clashes = cats & forbidden
    if has_char_master and clashes:
        raise ValueError(
            f"[REF ISOLATION ERROR] Job '{job_id}' mixes '角色母图' with forbidden style refs {sorted(clashes)}. "
            "Vol.1 rule: generate empty BG first, then merge '空背景BG' + '角色母图', or edit background separately."
        )


def compile_manifest_to_jobs(
    style_path: str | Path,
    manifest_path: str | Path,
    out_path: str | Path,
    project_id: str = "project",
    pilot_ab: bool = False,
    api_mode: str = "responses",
    main_model: str = "gpt-6-luna",
    image_model: str = "gpt-image-2.5-sunburst",
) -> dict[str, Any]:
    style = read_yaml(style_path)
    manifest = read_json(manifest_path)

    high_risk_rules = style.get("high_risk_words", [])
    sprite_cfg = style.get("sprite", {})
    bg_cfg = style.get("background", {})
    cg_cfg = style.get("cg", {})
    max_bg_per_group = int(bg_cfg.get("max_per_group", 10))

    jobs: list[dict[str, Any]] = []
    warnings: list[str] = []

    # 1. Sprites (optional A/B dual-mode for Tier-1 pilot)
    for item in manifest.get("sprites", []):
        job_id = item["id"]
        slot = item["slot"]
        pose_desc = item["pose_and_expression"]
        refs = item.get("refs", [])
        tier = item.get("tier", "tier2_supporting")
        out_file = item["output_path"]
        shared_spec = (
            f"【画风】{sprite_cfg.get('positive_dna', '')}\n"
            f"【负面】{sprite_cfg.get('negative_dna', '')}\n"
            f"【锁脸与人设·解放站姿】{sprite_cfg.get('unlock_pose_rule', '')}\n"
            f"【物理支撑】{sprite_cfg.get('prop_gravity_rule', '')}"
        )

        if pilot_ab and tier == "tier1_protagonist":
            for vmode in ("structured_a", "natural_b"):
                tmpl = sprite_cfg.get("templates", {}).get(vmode, "{pose_and_expression}")
                scene_prompt = tmpl.format(
                    positive_dna=sprite_cfg.get("positive_dna", ""),
                    negative_dna=sprite_cfg.get("negative_dna", ""),
                    unlock_pose_rule=sprite_cfg.get("unlock_pose_rule", ""),
                    pose_and_expression=pose_desc,
                )
                warnings.extend(_scan_high_risk_words(pose_desc, high_risk_rules, f"{job_id}_{vmode}"))
                p = Path(out_file)
                variant_out = str(p.with_name(f"{p.stem}_{vmode}{p.suffix}"))
                jobs.append({
                    "job_id": f"{job_id}_{vmode}",
                    "kind": "sprite",
                    "slot": slot,
                    "variant_mode": vmode,
                    "group_key": f"sprite::{item.get('character', slot.split('/')[0])}::{vmode}",
                    "shared_spec": shared_spec if vmode == "structured_a" else sprite_cfg.get("positive_dna", ""),
                    "scene_prompt": scene_prompt,
                    "size": item.get("size", sprite_cfg.get("size", "1024x1536")),
                    "background": item.get("background", sprite_cfg.get("background", "transparent")),
                    "quality": item.get("quality", sprite_cfg.get("quality", "high")),
                    "complexity": item.get("complexity", "auto"),
                    "refs": refs,
                    "chain_from": item.get("chain_from"),
                    "output_path": variant_out,
                    "review_cn_path": item.get("review_cn_path"),
                })
        else:
            scene_prompt = f"【当前差分与动态】{pose_desc}"
            warnings.extend(_scan_high_risk_words(pose_desc, high_risk_rules, job_id))
            jobs.append({
                "job_id": job_id,
                "kind": "sprite",
                "slot": slot,
                "variant_mode": "default",
                "group_key": f"sprite::{item.get('character', slot.split('/')[0])}",
                "shared_spec": shared_spec,
                "scene_prompt": scene_prompt,
                "size": item.get("size", sprite_cfg.get("size", "1024x1536")),
                "background": item.get("background", sprite_cfg.get("background", "transparent")),
                "quality": item.get("quality", sprite_cfg.get("quality", "high")),
                "complexity": item.get("complexity", "auto"),
                "refs": refs,
                "chain_from": item.get("chain_from"),
                "output_path": out_file,
                "review_cn_path": item.get("review_cn_path"),
            })

    # 2. Backgrounds (auto-chunked <= max_per_group per theme + chained time-of-day variants)
    bg_by_theme: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for item in manifest.get("backgrounds", []):
        bg_by_theme[item.get("theme_group", "general")].append(item)

    bg_shared_spec = (
        f"【统一画风 DNA】{bg_cfg.get('positive_dna', '')}\n"
        f"【统一负面约束】{bg_cfg.get('negative_dna', '')}"
    )
    for theme, items in bg_by_theme.items():
        for idx, item in enumerate(items):
            chunk_idx = (idx // max_bg_per_group) + 1
            group_key = f"bg::{theme}::g{chunk_idx:02d}"
            job_id = item["id"]
            parent_id = item.get("chain_from")
            if parent_id:
                delta = item.get("time_and_mood_delta", item.get("scene_description", ""))
                scene_prompt = bg_cfg.get("variant_lock_template", "{time_and_mood_delta}").format(
                    parent_id=parent_id,
                    time_and_mood_delta=delta,
                    negative_dna=bg_cfg.get("negative_dna", ""),
                )
                vmode = "in_place_variant"
            else:
                scene_prompt = f"【核心构图】{item.get('scene_description', '')}"
                vmode = "default"
            warnings.extend(_scan_high_risk_words(scene_prompt, high_risk_rules, job_id))
            jobs.append({
                "job_id": job_id,
                "kind": "bg",
                "slot": item["slot"],
                "variant_mode": vmode,
                "group_key": group_key,
                "shared_spec": bg_shared_spec,
                "scene_prompt": scene_prompt,
                "size": item.get("size", bg_cfg.get("size", "1536x864")),
                "background": item.get("background", bg_cfg.get("background", "opaque")),
                "quality": item.get("quality", bg_cfg.get("quality", "high")),
                "complexity": item.get("complexity", "auto"),
                "refs": item.get("refs", []),
                "chain_from": parent_id,
                "output_path": item["output_path"],
                "review_cn_path": item.get("review_cn_path"),
            })

    # 3. Event CGs (strict reference isolation guard!)
    cg_shared_spec = (
        f"【统一画风】{cg_cfg.get('positive_dna', '')}\n"
        f"【统一负面】{cg_cfg.get('negative_dna', '')}"
    )
    for item in manifest.get("cgs", []):
        job_id = item["id"]
        refs = item.get("refs", [])
        _validate_cg_refs(refs, cg_cfg, job_id)
        desc = item.get("scene_description", "")
        ref_align = item.get("ref_alignment", "严格锁定传入角色母图外貌与空背景透视。")
        warnings.extend(_scan_high_risk_words(desc, high_risk_rules, job_id))
        scene_prompt = f"【参考图严格对齐】{ref_align}\n【CG画面内容】{desc}"
        jobs.append({
            "job_id": job_id,
            "kind": "cg",
            "slot": item["slot"],
            "variant_mode": "structured_a",
            "group_key": f"cg::{item.get('group_key', 'default')}",
            "shared_spec": cg_shared_spec,
            "scene_prompt": scene_prompt,
            "size": item.get("size", cg_cfg.get("size", "1536x864")),
            "background": item.get("background", cg_cfg.get("background", "opaque")),
            "quality": item.get("quality", cg_cfg.get("quality", "high")),
            "complexity": item.get("complexity", "auto"),
            "refs": refs,
            "chain_from": item.get("chain_from"),
            "output_path": item["output_path"],
            "review_cn_path": item.get("review_cn_path"),
        })

    payload = {
        "schema_version": "1.0.0",
        "project_id": project_id,
        "style_preset": style.get("preset_id", Path(style_path).stem),
        "api_mode": api_mode,
        "main_model": main_model,
        "image_model": image_model,
        "warnings": warnings,
        "jobs": jobs,
    }
    write_json(out_path, payload)
    return payload


def build_style_extractor_prompt(ref_image_names: list[str]) -> str:
    """Prompt for extracting a custom style_dna.yaml when a user supplies custom reference art."""
    refs_str = "、".join(ref_image_names) if ref_image_names else "（请附上 2~5 张画风参考图）"
    return (
        f"请仔细分析我上传的画风参考图（{refs_str}），提炼一套可用于批量生图的视觉 DNA，"
        "严格按照 YAML 格式输出 `style_dna.yaml`，包含以下字段：\n"
        "- `sprite.positive_dna` / `sprite.negative_dna`（线稿粗细、色块平整度、高光风格、比例特征）\n"
        "- `background.positive_dna` / `background.negative_dna`（笔触质感、空气透视、冷暖色温、留位特征）\n"
        "- `cg.positive_dna` / `cg.negative_dna`（角色与背景融合方式、统一光影氛围）\n"
        "- `high_risk_words`（针对该画风容易误触发的词与替代写法）\n"
        "注意：只提炼画风与技法，不要把参考图里的具体陌生角色外貌写进全局 DNA。"
    )
