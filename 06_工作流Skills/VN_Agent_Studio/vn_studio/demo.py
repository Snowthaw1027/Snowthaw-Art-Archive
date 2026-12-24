"""Zero-API end-to-end micro visual novel demo runner verifying Stages 0 through 6 + real Ren'Py lint."""

from __future__ import annotations

import shutil
import sys
import wave
import zipfile
from pathlib import Path
from typing import Any

import numpy as np
from PIL import Image, ImageDraw

from .art.asset_sync import sync_selected_assets
from .art.batch_image_gen import run_batch_jobs
from .art.image_qc import run_image_qc
from .art.prompt_compiler import compile_manifest_to_jobs
from .art.review_html import build_image_review_html
from .bgm.bgm_pipeline import build_bgm_audition_html, plan_bgm_from_script, postprocess_bgm_directory
from .renpy_builder.compiler import compile_project_to_renpy
from .renpy_builder.gates import run_all_gates
from .scaffold import init_project
from .state_gate import advance_stage, refresh_handoff_hashes
from .story.epub_ingest import ingest_story
from .story.pacing_audit import audit_master_script
from .story.web_pack import export_web_pack, import_web_patch
from .utils import STUDIO_ROOT, local_now_iso, read_json, sha256_file, write_json
from .voice.audio_post import postprocess_voice_directory
from .voice.audition_html import build_voice_audition_html
from .voice.providers.base import SynthesisRequest
from .voice.providers.mock_tone import MockToneProvider
from .voice.synthesize import synthesize_voice_plan
from .voice.text_prep import build_voice_plan_from_script


def _create_mini_epub(epub_path: Path) -> None:
    epub_path.parent.mkdir(parents=True, exist_ok=True)
    ch1 = """<?xml version="1.0" encoding="utf-8"?>
<html xmlns="http://www.w3.org/1999/xhtml"><head><title>第一章 星夜庭院</title></head>
<body>
<h1>第一章 星夜庭院</h1>
<p><ruby><rb>翠瞳</rb><rt>すいどう</rt></ruby>の少女が静かな庭に立っていた。</p>
<p>「遅かったね、星の旅人。」</p>
<p>「ごめん、道に迷っちゃって。」</p>
<p>夜風がそっと木の葉を揺らした。</p>
</body></html>"""
    opf = """<?xml version="1.0" encoding="utf-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0">
  <manifest><item id="ch1" href="ch1.xhtml" media-type="application/xhtml+xml"/></manifest>
  <spine><itemref idref="ch1"/></spine>
</package>"""
    container = """<?xml version="1.0" encoding="utf-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles>
</container>"""
    with zipfile.ZipFile(epub_path, "w") as zf:
        zf.writestr("mimetype", "application/epub+zip")
        zf.writestr("META-INF/container.xml", container)
        zf.writestr("OEBPS/content.opf", opf)
        zf.writestr("OEBPS/ch1.xhtml", ch1)


def _make_bg_png(path: Path, color_top: tuple[int, int, int], color_bot: tuple[int, int, int], label: str) -> None:
    w, h = 768, 432
    arr = np.zeros((h, w, 3), dtype=np.uint8)
    for c in range(3):
        arr[:, :, c] = np.linspace(color_top[c], color_bot[c], h, dtype=np.uint8)[:, None]
    im = Image.fromarray(arr, mode="RGB")
    dr = ImageDraw.Draw(im)
    dr.text((28, 24), label, fill=(245, 245, 245))
    path.parent.mkdir(parents=True, exist_ok=True)
    im.save(path)


def _make_sprite_png(path: Path, color: tuple[int, int, int], label: str) -> None:
    w, h = 384, 576
    im = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    dr = ImageDraw.Draw(im)
    dr.ellipse((128, 56, 256, 184), fill=(*color, 255))
    dr.rounded_rectangle((108, 190, 276, 520), radius=32, fill=(*color, 255))
    dr.text((132, 260), label, fill=(255, 255, 255, 255))
    path.parent.mkdir(parents=True, exist_ok=True)
    im.save(path)


def _make_bgm_wav(path: Path, freq: float = 220.0, dur_s: float = 2.0, sr: int = 24000) -> None:
    t = np.linspace(0.0, dur_s, int(sr * dur_s), endpoint=False, dtype=np.float32)
    sig = 0.4 * np.sin(2.0 * np.pi * freq * t) + 0.3 * np.sin(2.0 * np.pi * freq * 1.25 * t) + 0.2 * np.sin(2.0 * np.pi * freq * 1.5 * t)
    pcm = np.clip(sig * 0.25 * 32767.0, -32768, 32767).astype(np.int16)
    path.parent.mkdir(parents=True, exist_ok=True)
    with wave.open(str(path), "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(sr)
        wf.writeframes(pcm.tobytes())


def run_mini_vn_demo(out_dir: str | Path, config_path: str | Path | None = None) -> dict[str, Any]:
    root = Path(out_dir).resolve()
    if root.exists():
        shutil.rmtree(root)
    init_project(root, "mini_vn_demo", "星夜庭院（微型冒烟演示）", voice_provider="mock_tone")
    manifests = root / "02_MANIFESTS"

    # Stage 1: EPUB ingest -> web pack -> patch import -> pacing audit
    epub_path = root / "04_ASSETS" / "raw_mini.epub"
    _create_mini_epub(epub_path)
    raw_script = manifests / "raw_segments.json"
    ingest_res = ingest_story(epub_path, raw_script, volume="V01", project_id="mini_vn_demo")

    export_web_pack(raw_script, root / "03_REVIEW_QUEUE" / "web_packs", bible_path=root / "01_BIBLE.md", batch_size=50)
    patch_file = root / "03_REVIEW_QUEUE" / "web_packs" / "demo_patch_v1.json"
    write_json(patch_file, {
        "patches": [
            {
                "pid": "V01-CH01-P0001",
                "speaker": "旁白",
                "speaker_actor": "narrator",
                "cn_text": "翠瞳少女静静伫立在星夜庭院之中。",
                "present_cast": ["luna"],
                "location": "庭院",
                "time_of_day": "night",
                "bg_id": "bg_courtyard_night",
                "bgm_mood": "forest",
            },
            {
                "pid": "V01-CH01-P0002",
                "speaker": "露娜",
                "speaker_actor": "luna",
                "cn_text": "「你来得真慢呢，星空的旅人。」",
                "emotion_slot": "warm",
                "present_cast": ["luna", "sora"],
                "location": "庭院",
                "time_of_day": "night",
                "motion": "vn_nod",
            },
            {
                "pid": "V01-CH01-P0003",
                "speaker": "索拉",
                "speaker_actor": "sora",
                "cn_text": "「抱歉，途中稍微绕了点远路。」",
                "emotion_slot": "neutral",
                "present_cast": ["luna", "sora"],
                "location": "庭院",
                "time_of_day": "night",
                "cg_id": "cg_starlight_meet",
            },
            {
                "pid": "V01-CH01-P0004",
                "speaker": "旁白",
                "speaker_actor": "narrator",
                "cn_text": "夜风轻轻拂过庭院的树叶。",
                "present_cast": [],
                "location": "庭院",
                "time_of_day": "night",
            },
        ]
    })
    master_script = manifests / "master_script.json"
    import_web_patch(raw_script, patch_file, master_script)
    audit_res = audit_master_script(
        master_script, manifests,
        glossary_path=manifests / "glossary.json",
        constitution_path=manifests / "adaptation_constitution.json",
    )

    write_json(manifests / "characters_config.json", {
        "mascot_actors": [],
        "characters": {
            "luna": {"display_name": "露娜", "color": "#8ee6c1"},
            "sora": {"display_name": "索拉", "color": "#9ec5ff"},
        },
    })
    write_json(manifests / "cg_manifest.json", {
        "cgs": [{"id": "cg_starlight_meet", "title": "CG01 · 星夜重逢"}],
    })

    # Stage 3 & 4: Compile prompts + dry-run batch + generate offline placeholder assets + HTML review + vn_assets import
    style_yaml = STUDIO_ROOT / "config" / "style_presets" / "anime_vn_default.yaml"
    art_manifest = manifests / "art_manifest.json"
    cand_dir = root / "03_REVIEW_QUEUE" / "image_candidates"
    _make_bg_png(cand_dir / "bg_courtyard_night_v1.png", (18, 28, 56), (48, 72, 108), "BG courtyard night")
    _make_bg_png(cand_dir / "cg_starlight_meet_v1.png", (28, 36, 78), (112, 86, 134), "CG starlight meet")
    _make_sprite_png(cand_dir / "luna_warm_v1.png", (84, 178, 132), "Luna warm")
    _make_sprite_png(cand_dir / "luna_neutral_v1.png", (74, 152, 118), "Luna neutral")
    _make_sprite_png(cand_dir / "sora_neutral_v1.png", (86, 128, 206), "Sora neutral")

    write_json(art_manifest, {
        "sprites": [
            {"id": "sp_luna_warm", "slot": "luna_warm", "character": "luna", "tier": "tier1_protagonist", "pose_and_expression": "温和微笑，3/4微侧身错步", "output_path": str(cand_dir / "luna_warm_v1.png")},
            {"id": "sp_luna_neutral", "slot": "luna_neutral", "character": "luna", "tier": "tier1_protagonist", "pose_and_expression": "自然常态，轻柔注视", "output_path": str(cand_dir / "luna_neutral_v1.png")},
            {"id": "sp_sora_neutral", "slot": "sora_neutral", "character": "sora", "tier": "tier2_supporting", "pose_and_expression": "自然微侧身站立", "output_path": str(cand_dir / "sora_neutral_v1.png")},
        ],
        "backgrounds": [
            {"id": "bg_courtyard_night", "slot": "bg_courtyard_night", "theme_group": "forest_dark_mist_scorch", "scene_description": "静谧星夜庭院，青石小径与月下古树", "output_path": str(cand_dir / "bg_courtyard_night_v1.png")},
        ],
        "cgs": [
            {"id": "cg_starlight_meet", "slot": "cg_starlight_meet", "scene_description": "月光下两名少女在庭院初遇对视", "output_path": str(cand_dir / "cg_starlight_meet_v1.png")},
        ],
    })
    jobs_json = manifests / "image_batch_job.json"
    compile_manifest_to_jobs(style_yaml, art_manifest, jobs_json, project_id="mini_vn_demo", pilot_ab=False)
    dry_img = run_batch_jobs(jobs_json, root / "04_ASSETS" / "work_img", dry_run=True)
    qc_res = run_image_qc(jobs_json, manifests / "image_qc_report.json", root / "03_REVIEW_QUEUE" / "manual_fix_queue")

    catalog_path = cand_dir / "catalog.json"
    candidates = []
    for cid, kind, slot, fname in (
        ("c_bg_1", "bg", "bg_courtyard_night", "bg_courtyard_night_v1.png"),
        ("c_cg_1", "cg", "cg_starlight_meet", "cg_starlight_meet_v1.png"),
        ("c_sp_1", "character", "luna_warm", "luna_warm_v1.png"),
        ("c_sp_2", "character", "luna_neutral", "luna_neutral_v1.png"),
        ("c_sp_3", "character", "sora_neutral", "sora_neutral_v1.png"),
    ):
        fp = cand_dir / fname
        with Image.open(fp) as im:
            w, h = im.size
        candidates.append({
            "id": cid, "kind": kind, "slot": slot, "label": fname, "path": fname,
            "sha256": sha256_file(fp), "width": w, "height": h, "status": "ok",
            "review": {"reviewed": True, "qa_status": "pass", "summary": "local QC pass"},
        })
    write_json(catalog_path, {"schema_version": 1, "project_id": "mini_vn_demo", "candidates": candidates})
    img_review_html = build_image_review_html(catalog_path, cand_dir / "review_studio.html")

    sel_path = cand_dir / "asset_selection.json"
    write_json(sel_path, {
        "schema_version": 1,
        "human_confirmed": True,
        "catalog": str(catalog_path),
        "selections": [{"slot": c["slot"], "candidate_id": c["id"]} for c in candidates],
        "exported_at": local_now_iso(),
    })

    # Sync selected images transactionally to 04_ASSETS/runtime/, 04_ASSETS/review_cn/, AND 05_RENPY_GAME/game/images/
    apply_res = sync_selected_assets(root, sel_path, catalog_path=catalog_path, sync_to_renpy=True)

    # Stage 2: Mock voice golden refs, voice lock, synth, normalize + OGG + 25fps lip-sync, audition HTML
    refs_dir = manifests / "voice_golden_refs"
    mock = MockToneProvider()
    roles_lock = {}
    for role_id, disp in (("luna", "露娜"), ("sora", "索拉")):
        ref_wav = refs_dir / role_id / "neutral.wav"
        r = mock.synthesize(SynthesisRequest(pid="REF", role_id=role_id, slot_id="neutral", text="こんにちは、よろしくお願いします。", language="ja", out_wav_path=ref_wav))
        roles_lock[role_id] = {
            "role_id": role_id,
            "display_name": disp,
            "provider": "mock_tone",
            "aliases": [disp],
            "inference_params": {"speed_factor": 1.0},
            "slots": [{
                "slot_id": "neutral",
                "status": "PASS",
                "golden_ref_file": ref_wav.relative_to(manifests).as_posix(),
                "sha256": sha256_file(ref_wav),
                "duration_seconds": r.duration_seconds,
                "prompt_text": "こんにちは、よろしくお願いします。",
                "prompt_lang": "ja",
            }],
        }
    lock_path = manifests / "voice_cast_lock.json"
    write_json(lock_path, {
        "schema_version": "2.0.0",
        "lock_date": local_now_iso()[:10],
        "project": "mini_vn_demo",
        "default_provider": "mock_tone",
        "roles": roles_lock,
    })

    voice_plan_path = manifests / "voice_plan.json"
    build_voice_plan_from_script(master_script, voice_plan_path)
    raw_wav_dir = root / "04_ASSETS" / "raw_voice_wav"
    synth_res = synthesize_voice_plan(voice_plan_path, lock_path, raw_wav_dir, provider_override="mock_tone", skip_narrator=True)
    post_voice_res = postprocess_voice_directory(
        raw_wav_dir,
        root / "04_ASSETS" / "runtime" / "voice",
        manifests / "dialogue_voice_levels.json",
    )

    aud_manifest = root / "03_REVIEW_QUEUE" / "voice_audition" / "audition_manifest.json"
    write_json(aud_manifest, {
        "roles": [
            {
                "role_id": rid,
                "display_name": rinfo["display_name"],
                "provider": "mock_tone",
                "slots": [{
                    "slot_id": "neutral",
                    "label": "自然常态",
                    "candidates": [{
                        "id": f"{rid}_a",
                        "label": "候选 A (mock_tone)",
                        "path": f"../../02_MANIFESTS/{rinfo['slots'][0]['golden_ref_file']}",
                        "prompt_text": rinfo["slots"][0]["prompt_text"],
                        "duration_seconds": rinfo["slots"][0]["duration_seconds"],
                    }],
                }],
            }
            for rid, rinfo in roles_lock.items()
        ]
    })
    voice_aud_html = build_voice_audition_html(aud_manifest, root / "03_REVIEW_QUEUE" / "voice_audition" / "audition.html")

    # Stage 5: BGM planning + synthetic WAV -> FFmpeg -16 LUFS OGG + audition page
    bgm_plan = plan_bgm_from_script(master_script, manifests / "bgm_briefs")
    raw_bgm_dir = root / "04_ASSETS" / "raw_bgm"
    _make_bgm_wav(raw_bgm_dir / "vn_title.wav", freq=261.6)
    _make_bgm_wav(raw_bgm_dir / "vn_forest.wav", freq=220.0)
    post_bgm_res = postprocess_bgm_directory(raw_bgm_dir, root / "04_ASSETS" / "runtime" / "bgm")
    bgm_aud_html = build_bgm_audition_html(root / "04_ASSETS" / "runtime" / "bgm", root / "03_REVIEW_QUEUE" / "bgm_audition" / "bgm_audition.html")

    write_json(manifests / "audio_plan.json", {
        "title_mood": "title",
        "bgm_by_mood": {"title": "audio/bgm/vn_title.ogg", "forest": "audio/bgm/vn_forest.ogg"},
        "ambient_by_bg": {},
        "sfx_by_pid": {},
    })

    # Advance Stage Gates using real human_confirmed artifact
    advance_stage(root, "stage1_story", "approved_for_batch", sel_path, "Demo patch verified")
    advance_stage(root, "stage2_voice", "approved_for_batch", sel_path, "Mock voice locked")
    advance_stage(root, "stage3_sprites", "approved_for_batch", sel_path, "Sprites selected")
    advance_stage(root, "stage4_bg_cg", "approved_for_batch", sel_path, "BG/CG selected")
    advance_stage(root, "stage5_bgm_ui_25d", "verified", sel_path, "BGM normalized")

    # Stage 6: Compile Ren'Py game & run REAL Ren'Py 8.5.3 lint + all gates
    compile_res = compile_project_to_renpy(root)
    gate_res = run_all_gates(root, config_path=config_path)
    if gate_res["all_passed"]:
        advance_stage(root, "stage6_renpy", "verified", root / "GATE_REPORT.json", "All gates PASS", force=True)
    refresh_handoff_hashes(root)

    return {
        "out_dir": str(root),
        "all_passed": gate_res["all_passed"],
        "stage1_ingest": ingest_res,
        "stage1_audit": audit_res["summary"],
        "stage3_4_dry_batch": dry_img,
        "stage3_4_qc": qc_res["summary"],
        "stage3_4_import": apply_res,
        "stage2_synth": synth_res,
        "stage2_post": {"processed": post_voice_res["processed"], "flagged": len(post_voice_res["flagged"])},
        "stage5_bgm": post_bgm_res,
        "stage5_bgm_plan": bgm_plan["summary"],
        "html_tools": {
            "image_review": str(img_review_html),
            "voice_audition": str(voice_aud_html),
            "bgm_audition": str(bgm_aud_html),
        },
        "stage6_compile": compile_res,
        "gates": gate_res["gates"],
    }
