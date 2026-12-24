---
name: anime-25d-wallpaper-v2
description: >-
  Upgraded v2 2.5D interactive wallpaper pipeline for anime CGs and dual-form
  title/highlight scenes. Fixes the multi-layer overlapping hair ghosting bug
  found in v1 by enforcing exclusive anatomical hair partitions, small-batch
  Nano Banana 3 splitting (6-9 layers/batch), interior pinhole repair on pale
  layers, automated crown/cheek hair deduplication, and rigid crown+twin-bun
  head-lock deformation with mandatory downward-mouse (my=+0.75) QC capture.
---

# Anime 2.5D Interactive Wallpaper Pipeline v2

Distilled from verified flagship builds:
- `<WALLPAPER_WORKSPACE>/projects/solstice_showcase/`
- `<WALLPAPER_WORKSPACE>/projects/xugou_reverie_dual_form/`

## What Changed in v2 (Root-Cause Fixes for Overlapping Hair)

1. **Small-batch NB3 splitting**: Keep every Nano Banana 3 batch to **6–9 layers** (hard ceiling `<= 12`, never 15–18).
2. **Exclusive Anatomical Hair Partition**: Every hair prompt must explicitly forbid overlapping regions (see `references/01-exclusive-hair-partition-protocol.md`).
3. **Phase 2 Automated Hair Deduplication & Pinhole Repair**: Always run `vn_studio.dynamic25d.hair_and_layer_qc` (no `cv2` required) to:
   - Repair interior semi-transparent pinholes (`repair_interior_pinholes`) on pale/white hair, torn paper, and glass shards.
   - Deduplicate crown/cheek hair baked across `hair_back`, `hair_side_left`, `hair_side_right` vs `hair_bangs` & `head_open` (`deduplicate_hair_layers`), inspecting `hair_overlap_before_after.png`.
   - Decontaminate RGB edges (`decontaminate_rgb`) before WebGL2 packing.
4. **Phase 3 Rigid Crown + Twin-Bun Head Lock**: In `deformBackHair`, lock the upper crown and twin buns to rigid head rotation (`crownLock * 0.97`) and damp wave displacement (`damp = 1.0 - crownLock * 0.85`). See `references/02-crown-lock-and-pinhole-qc.md`.
5. **Phase 4 Mandatory Downward-Mouse Stress Test**: Always capture `my = +0.75` close-up frames of the crown/hairline to verify zero ghosting.

## 5-Phase Checklist
1. **Deconstruct & Measure**: Measure resolution, face-height ratio (`>= 15%` → 5-layer eye chain; `< 12–15%` → 2-state blink), eye-roll tilt angle (for tilted-axis blink optical flow!), and background-to-hair contrast (low contrast → enable `pinhole_layers`).
2. **Prompt & Generate**: Split into 6–9 layer batches referencing the exact same master image. For dual-form CGs, **never** ask NB3 to rescale Form B to Form A — lock each to its own master and solve similarity alignment (`scale`, `rotRad`, `dCenter`, `hCenter`) mathematically in Phase 2/3.
3. **Clean & Audit**: Run `python -X utf8 -m vn_studio qc-25d --layer-dir <raw> --hair-spec <spec.json> --out-dir <cleaned>`.
4. **Build WebGL2 Engine**: Dual offscreen FBOs for dual-form scenes, monotonic Z-parallax, overscan guard, rigid crown lock, second-order springs, `fpslimit` & `visibilitychange` pause.
5. **Capture & Blind Review**: 60fps capture (`gl.readPixels` loopback to `ffmpeg`), inspect `my=+0.75` crown close-up, max 2–3 blind-review rounds before human handoff.
