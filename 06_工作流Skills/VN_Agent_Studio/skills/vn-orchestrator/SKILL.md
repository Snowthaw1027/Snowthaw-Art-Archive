---
name: vn-orchestrator
description: >-
  Orchestrate the VN Agent Studio Stage 0-6 workflow for converting a Japanese
  light novel into a commercial-grade Ren'Py 8.5 visual novel. Enforces strict
  Stage Gates (pilot -> human_confirmed -> batch), adaptation constitution lock,
  local-first closed-loop execution, dual-track asset sync, and read-only
  protection of historical projects.
---

# VN Agent Studio Orchestrator Skill

## Core Operating Contract
1. **Single Source of Truth**: Always read and update `<project>/00_STATE.json` and keep the 4-piece handoff (`00_STATE.json`, `01_BIBLE.md`, `02_MANIFESTS/`, `03_REVIEW_QUEUE/`) consistent.
2. **Adaptation Constitution Before Stage 1**: Before reading/editing the novel, lock `02_MANIFESTS/adaptation_constitution.json` with the user (`mode: "faithful"` vs `"heavy_rewrite"`, protagonist swap rules, `forbidden_legacy_terms`, `banned_meta_words`, `three_state_balance`, and `whole_segment_ideation: true`).
3. **Local-First Closed Loop**: Perform Stage 1 long-text reading/editing and Stage 3–4 multimodal image QC directly inside the local Agent / Antigravity by default. Treat `export-web-pack` (Gemini Web roundtrip) strictly as an optional quota-saving fallback, never the default path.
4. **Hard Stage Gates (Pilot → Human Confirm → Batch)**: Never run full-volume voice synthesis, sprite batches, BG/CG batches, or BGM finalization until the small-batch pilot output has a `human_confirmed: true` selection JSON verified by `vn_studio.state_gate.advance_stage`.
5. **Dual-Track Asset Integrity**: Always materialize confirmed art selections via `apply-assets` so `04_ASSETS/runtime/` (English IDs), `04_ASSETS/review_cn/` (Chinese filenames + `ASSET_INDEX_CN.json`), and `05_RENPY_GAME/game/images/` stay transactionally synchronized.
6. **Never Modify Historical Workspaces**: Old projects (`snowthaw`, `魔物使いの娘`), `提示词工程`, `语音资源2`, `GPT-SoVITS`, and `<WALLPAPER_WORKSPACE>` remain strictly read-only. Never commit large binary assets or model weights to Git.
7. **Delegate to Deterministic Tools First**:
   - **Stage 0**: `python -X utf8 -m vn_studio doctor` & `init`
   - **Stage 1**: `ingest-story`, local Agent closed-loop editing (or optional `export-web-pack` / `import-web-patch`), `audit-pacing` (with `--glossary` and `--constitution`)
   - **Stage 2**: `prep-voice-plan`, `build-voice-audition`, `verify-voice-lock`, `synth-voice` (`irodori_local` / `gpt_sovits_local` / `gemini_tts` / `mock_tone`), `post-voice` (RMS normalize + OGG + 25fps lip-sync JSON)
   - **Stage 3–4**: `compile-prompts` (`--pilot-ab` for Tier-1 pilot), `gen-images` (`--dry-run` before live spend), `qc-images` (2-round stop-loss!), local multimodal QC, `build-image-review`, `apply-assets`
   - **Stage 5**: `plan-bgm` (delegate `lyria_browser_tasks.md` to lightweight browser subagent), `post-bgm` (`-16 LUFS` OGG + `bgm_audition.html` -> `bgm_selection.json`), `qc-25d` (only for Tier 3 title/highlight CGs; load `anime-25d-wallpaper-v2`)
   - **Stage 6**: `build-renpy`, `run-gates` (must pass Ren'Py 8.5.3 Lint + asset existence + voice coverage + lock!)
8. **Parallelism Rule**: Only launch parallel subagents (Voice / Art / BGM) after Stage 1 freezes `master_script.json` and `02_MANIFESTS/`.
