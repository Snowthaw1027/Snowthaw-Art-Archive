"""Unified CLI for VN Agent Studio."""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

from .doctor import format_doctor_report, run_doctor
from .scaffold import init_project
from .state_gate import advance_stage, format_gate_status


def _print_json(data: object) -> None:
    print(json.dumps(data, ensure_ascii=False, indent=2))


def build_parser() -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(prog="vn-studio", description="Semi-automated VN AI Agent Workflow Studio")
    sub = p.add_subparsers(dest="command", required=True)

    # doctor
    d = sub.add_parser("doctor", help="Inspect local tools, read-only assets, API keys, and Irodori endpoint")
    d.add_argument("--config", type=Path, default=None)
    d.add_argument("--json", action="store_true")

    # init
    i = sub.add_parser("init", help="Initialize a new VN project directory")
    i.add_argument("--dir", type=Path, required=True)
    i.add_argument("--id", required=True)
    i.add_argument("--title", required=True)
    i.add_argument("--style", default="anime_vn_default")
    i.add_argument("--voice-provider", default="irodori_local")
    i.add_argument("--dynamic-tier", default="tier1_static_atl")
    i.add_argument("--no-renpy-template", action="store_true")

    # gate-status / gate-advance
    gs = sub.add_parser("gate-status", help="Show Stage 0-6 gate status for a project")
    gs.add_argument("--project", type=Path, required=True)

    ga = sub.add_parser("gate-advance", help="Advance a stage status with Stage Gate enforcement")
    ga.add_argument("--project", type=Path, required=True)
    ga.add_argument("--stage", required=True)
    ga.add_argument("--status", required=True)
    ga.add_argument("--artifact", type=Path, default=None)
    ga.add_argument("--notes", default="")
    ga.add_argument("--force", action="store_true")

    # Stage 1: story
    ing = sub.add_parser("ingest-story", help="Ingest EPUB/TXT/MD into raw_segments.json (strips ruby <rt>/<rp>)")
    ing.add_argument("--input", type=Path, required=True)
    ing.add_argument("--out", type=Path, required=True)
    ing.add_argument("--volume", default="V01")

    pa = sub.add_parser("audit-pacing", help="Audit master_script.json for pacing, speakers, continuity, glossary, constitution")
    pa.add_argument("--script", type=Path, required=True)
    pa.add_argument("--glossary", type=Path, default=None)
    pa.add_argument("--constitution", type=Path, default=None)
    pa.add_argument("--out-dir", type=Path, required=True)
    pa.add_argument("--max-narration-run", type=int, default=5)

    ewp = sub.add_parser("export-web-pack", help="[Optional Fallback] Export chunked Gemini Web task packs for Stage 1 editing")
    ewp.add_argument("--script", type=Path, required=True)
    ewp.add_argument("--bible", type=Path, default=None)
    ewp.add_argument("--glossary", type=Path, default=None)
    ewp.add_argument("--constitution", type=Path, default=None)
    ewp.add_argument("--out-dir", type=Path, required=True)
    ewp.add_argument("--batch-size", type=int, default=200)

    iwp = sub.add_parser("import-web-patch", help="Non-destructively apply Gemini Web JSON patch onto master script")
    iwp.add_argument("--script", type=Path, required=True)
    iwp.add_argument("--patch", type=Path, required=True)
    iwp.add_argument("--out", type=Path, required=True)

    # Stage 3 & 4: art
    cp = sub.add_parser("compile-prompts", help="Compile style_dna.yaml + art manifest into image_batch_job.json")
    cp.add_argument("--style", type=Path, required=True)
    cp.add_argument("--manifest", type=Path, required=True)
    cp.add_argument("--out", type=Path, required=True)
    cp.add_argument("--project-id", default="project")
    cp.add_argument("--pilot-ab", action="store_true")

    gi = sub.add_parser("gen-images", help="Run concurrent prefix-cached GPT Image batch generation")
    gi.add_argument("--jobs", type=Path, required=True)
    gi.add_argument("--work-dir", type=Path, required=True)
    gi.add_argument("--base-url", default=None)
    gi.add_argument("--workers", type=int, default=3)
    gi.add_argument("--max-retries", type=int, default=3)
    gi.add_argument("--dry-run", action="store_true")

    qi = sub.add_parser("qc-images", help="Run deterministic local image QC + 2-round stop-loss router")
    qi.add_argument("--jobs", type=Path, required=True)
    qi.add_argument("--manual-queue", type=Path, required=True)
    qi.add_argument("--out", type=Path, required=True)
    qi.add_argument("--state-file", type=Path, default=None)
    qi.add_argument("--max-retries", type=int, default=2)

    bir = sub.add_parser("build-image-review", help="Build offline HTML5 Image Review Studio")
    bir.add_argument("--catalog", type=Path, required=True)
    bir.add_argument("--out", type=Path, required=True)

    aa = sub.add_parser("apply-assets", help="Sync human_confirmed asset_selection.json to runtime/, review_cn/, and Ren'Py")
    aa.add_argument("--project", type=Path, required=True)
    aa.add_argument("--selection", type=Path, required=True)
    aa.add_argument("--catalog", type=Path, default=None)
    aa.add_argument("--no-renpy-sync", action="store_true")

    # Stage 2: voice
    pvp = sub.add_parser("prep-voice-plan", help="Extract speakable voice plan from master_script.json")
    pvp.add_argument("--script", type=Path, required=True)
    pvp.add_argument("--out", type=Path, required=True)

    vvl = sub.add_parser("verify-voice-lock", help="Verify voice_cast_lock.json hashes, WAV headers & Fail-Fast routing")
    vvl.add_argument("--lock", type=Path, required=True)

    sv = sub.add_parser("synth-voice", help="Synthesize lines from a voice plan via configured provider")
    sv.add_argument("--plan", type=Path, required=True)
    sv.add_argument("--lock", type=Path, required=True)
    sv.add_argument("--out-dir", type=Path, required=True)
    sv.add_argument("--provider", default=None)
    sv.add_argument("--dry-run", action="store_true")

    pv = sub.add_parser("post-voice", help="Normalize voice WAVs, convert to OGG, and build 25fps lip-sync JSON")
    pv.add_argument("--wav-dir", type=Path, required=True)
    pv.add_argument("--out-ogg-dir", type=Path, required=True)
    pv.add_argument("--out-lipsync", type=Path, required=True)
    pv.add_argument("--fps", type=int, default=25)

    bva = sub.add_parser("build-voice-audition", help="Build offline HTML5 Voice Blind-Audition Matrix")
    bva.add_argument("--manifest", type=Path, required=True)
    bva.add_argument("--out", type=Path, required=True)

    # Stage 5: BGM & 2.5D
    pbgm = sub.add_parser("plan-bgm", help="Build BGM briefs and Lyria 4 browser subagent task pack")
    pbgm.add_argument("--script", type=Path, required=True)
    pbgm.add_argument("--out-dir", type=Path, required=True)
    pbgm.add_argument("--variants", type=int, default=3)

    postbgm = sub.add_parser("post-bgm", help="Loudnorm BGM tracks to -16 LUFS and export OGG")
    postbgm.add_argument("--in-dir", type=Path, required=True)
    postbgm.add_argument("--out-dir", type=Path, required=True)
    postbgm.add_argument("--lufs", type=float, default=-16.0)

    q25 = sub.add_parser("qc-25d", help="Audit 2.5D layers and optionally deduplicate overlapping hair layers")
    q25.add_argument("--layer-dir", type=Path, required=True)
    q25.add_argument("--hair-spec", type=Path, default=None)
    q25.add_argument("--out-dir", type=Path, default=None)

    # Stage 6: Ren'Py builder & gates
    br = sub.add_parser("build-renpy", help="Compile studio manifests into runnable Ren'Py game project")
    br.add_argument("--project", type=Path, required=True)

    rg = sub.add_parser("run-gates", help="Run Ren'Py lint, asset existence, voice coverage & lock gates")
    rg.add_argument("--project", type=Path, required=True)
    rg.add_argument("--config", type=Path, default=None)

    # Full offline demo
    rd = sub.add_parser("run-demo", help="Run zero-API end-to-end mini VN demo with real Ren'Py lint")
    rd.add_argument("--out", type=Path, required=True)
    rd.add_argument("--config", type=Path, default=None)

    return p


def main(argv: list[str] | None = None) -> int:
    args = build_parser().parse_args(argv)
    cmd = args.command

    if cmd == "doctor":
        rep = run_doctor(args.config)
        if args.json:
            _print_json(rep)
        else:
            print(format_doctor_report(rep))
        return 0 if rep["ok_for_offline_workflow"] else 1

    if cmd == "init":
        state = init_project(
            args.dir, args.id, args.title,
            style_preset=args.style,
            voice_provider=args.voice_provider,
            dynamic_tier=args.dynamic_tier,
            copy_renpy_template=not args.no_renpy_template,
        )
        print(f"Initialized project '{state['title']}' at {args.dir}")
        return 0

    if cmd == "gate-status":
        print(format_gate_status(args.project))
        return 0

    if cmd == "gate-advance":
        res = advance_stage(args.project, args.stage, args.status, args.artifact, args.notes, args.force)
        _print_json(res)
        return 0

    if cmd == "ingest-story":
        from .story.epub_ingest import ingest_story
        rep = ingest_story(args.input, args.out, volume=args.volume)
        _print_json(rep)
        return 0

    if cmd == "audit-pacing":
        from .story.pacing_audit import audit_master_script
        rep = audit_master_script(
            args.script, args.out_dir,
            glossary_path=args.glossary,
            constitution_path=args.constitution,
            max_narration_run=args.max_narration_run,
        )
        _print_json(rep["summary"])
        return 0

    if cmd == "export-web-pack":
        from .story.web_pack import export_web_pack
        rep = export_web_pack(
            args.script, args.out_dir,
            bible_path=args.bible,
            glossary_path=args.glossary,
            constitution_path=args.constitution,
            batch_size=args.batch_size,
        )
        _print_json(rep)
        return 0

    if cmd == "import-web-patch":
        from .story.web_pack import import_web_patch
        rep = import_web_patch(args.script, args.patch, args.out)
        _print_json(rep)
        return 0

    if cmd == "compile-prompts":
        from .art.prompt_compiler import compile_manifest_to_jobs
        rep = compile_manifest_to_jobs(args.style, args.manifest, args.out, project_id=args.project_id, pilot_ab=args.pilot_ab)
        _print_json({"jobs": len(rep["jobs"]), "warnings": len(rep["warnings"]), "out": str(args.out)})
        return 0

    if cmd == "gen-images":
        from .art.batch_image_gen import run_batch_jobs
        rep = run_batch_jobs(
            args.jobs, args.work_dir,
            base_url=args.base_url,
            max_workers=args.workers,
            max_retries=args.max_retries,
            dry_run=args.dry_run,
        )
        _print_json(rep)
        return 0 if rep.get("failed", 0) == 0 else 1

    if cmd == "qc-images":
        from .art.image_qc import run_image_qc
        rep = run_image_qc(
            args.jobs, args.out,
            manual_queue_dir=args.manual_queue,
            state_file=args.state_file,
            max_retries=args.max_retries,
        )
        _print_json(rep["summary"])
        return 0

    if cmd == "build-image-review":
        from .art.review_html import build_image_review_html
        out = build_image_review_html(args.catalog, args.out)
        print(f"Built Image Review Studio: {out}")
        return 0

    if cmd == "apply-assets":
        from .art.asset_sync import sync_selected_assets
        rep = sync_selected_assets(
            args.project, args.selection,
            catalog_path=args.catalog,
            sync_to_renpy=not args.no_renpy_sync,
        )
        _print_json(rep)
        return 0

    if cmd == "prep-voice-plan":
        from .voice.text_prep import build_voice_plan_from_script
        rep = build_voice_plan_from_script(args.script, args.out)
        _print_json(rep["summary"])
        return 0

    if cmd == "verify-voice-lock":
        from .voice.voice_lock import verify_voice_lock
        rep = verify_voice_lock(args.lock)
        _print_json(rep)
        return 0 if rep["ok"] else 1

    if cmd == "synth-voice":
        from .voice.synthesize import synthesize_voice_plan
        rep = synthesize_voice_plan(args.plan, args.lock, args.out_dir, provider_override=args.provider, dry_run=args.dry_run)
        _print_json(rep)
        return 0 if rep.get("failed", 0) == 0 else 1

    if cmd == "post-voice":
        from .voice.audio_post import postprocess_voice_directory
        rep = postprocess_voice_directory(args.wav_dir, args.out_ogg_dir, args.out_lipsync, fps=args.fps)
        _print_json(rep)
        return 0

    if cmd == "build-voice-audition":
        from .voice.audition_html import build_voice_audition_html
        out = build_voice_audition_html(args.manifest, args.out)
        print(f"Built Voice Audition Matrix: {out}")
        return 0

    if cmd == "plan-bgm":
        from .bgm.bgm_pipeline import plan_bgm_from_script
        rep = plan_bgm_from_script(args.script, args.out_dir, variants_per_mood=args.variants)
        _print_json(rep["summary"])
        return 0

    if cmd == "post-bgm":
        from .bgm.bgm_pipeline import postprocess_bgm_directory
        rep = postprocess_bgm_directory(args.in_dir, args.out_dir, target_lufs=args.lufs)
        _print_json(rep)
        return 0

    if cmd == "qc-25d":
        from .dynamic25d.hair_and_layer_qc import audit_layer_directory
        rep = audit_layer_directory(args.layer_dir, hair_spec_path=args.hair_spec, out_dir=args.out_dir)
        _print_json(rep)
        return 0

    if cmd == "build-renpy":
        from .renpy_builder.compiler import compile_project_to_renpy
        rep = compile_project_to_renpy(args.project)
        _print_json(rep)
        return 0

    if cmd == "run-gates":
        from .renpy_builder.gates import run_all_gates
        rep = run_all_gates(args.project, config_path=args.config)
        _print_json(rep)
        return 0 if rep["all_passed"] else 1

    if cmd == "run-demo":
        from .demo import run_mini_vn_demo
        rep = run_mini_vn_demo(args.out, config_path=args.config)
        _print_json(rep)
        return 0 if rep["all_passed"] else 1

    raise RuntimeError(f"Unhandled command: {cmd}")


if __name__ == "__main__":
    sys.exit(main())
