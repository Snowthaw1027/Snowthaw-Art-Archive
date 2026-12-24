# Phase 2: ZIP Ingestion, Automated QC & Programmatic Cleaning

Never feed raw AI-separated layers straight into WebGL2 without running automated QC and programmatic cleanup. Every item below corresponds to a real production bug solved during development.

---

## 1. Initial ZIP Audit & Spot Re-Run Decision

After unpacking `<project>_layers.zip` into `projects/<slug>/raw_layers/`:

1. Run inspection:
   ```bash
   python "<skill_dir>/scripts/qc_and_bleed.py" --inspect projects/<slug>/raw_layers/
   ```
2. Check:
   - **Resolution parity**: All full-frame layers match `01_bg_clean` dimensions.
   - **True RGBA alpha**: `A==0` background exists; corners are `[0, 0, 0, 0]` (unless a full-bleed layer like `hair_back` intentionally touches an edge).
   - **Quick composite alignment check**: Alpha-composite `bg -> hair_back -> torso -> ribbon -> head_open -> side_hair -> bangs` and inspect side-by-side against `source/<cg>.png`.
3. **When to Python-fix vs. Re-run in Nano Banana 3**:
   - **Re-run single layer in Nano Banana 3**: Missing anatomy, misaligned eye/face coordinates (`head_blink_*` shifted vs `head_open`), severe color shift, or checkerboard baked into RGB.
   - **Fix programmatically in Python**: Edge color fringes, inpainting halo near character silhouette on `01_bg_clean`, raw depth noise, stray neck stub on `head_*`, eyebrow/lid smudge, iris brightness mismatch, or creating dual-DoF particle atlases.

---

## 2. Six Proven Cleaning Operations

### 2.1 Iterative RGB Edge Decontamination (Anti-Halo Bleed)
- **Pitfall**: Transparent pixels (`alpha == 0`) exported by AI tools often carry `(0,0,0)` or `(255,255,255)`. WebGL bilinear filtering samples neighboring transparent texels along hair strands and produces dark grey or white outlines.
- **Fix**: Run `qc_and_bleed.py --bleed raw_layers/ wallpaper/assets/` (performs 8 iterations of 8-neighbor RGB dilation from `alpha > 12` pixels into `alpha <= 12` pixels without changing alpha).

### 2.2 Depth Map Gaussian Smoothing
- **Pitfall**: Hard edges in `02_bg_depth.png` tear/shear background lines abruptly during parallax.
- **Fix**: Apply `gaussian_filter(depth, sigma=12.0)` (via `--smooth-depth 02_bg_depth.png --sigma 12.0`).

### 2.3 Unified Chin-Line Trim & Neck Overlap Check
- **Pitfall**:
  - `head_open` / `head_blink_*` often retain slightly different fragments of neck shadow below the jawline, causing a ghosted double-chin or neck stub during head tilt/roll.
  - Conversely, if `body_torso` stops right at the chin line, tilting the head up exposes a gap.
- **Fix**:
  - Verify `body_torso` extends cleanly behind the chin/lower jaw.
  - Fit one smooth curve/polygon along the `head_open` jawline and apply the **exact same `keep_mask`** to `head_open`, `head_sclera`, `head_blink_half`, and `head_blink_closed` before RGB bleed.

### 2.4 Notch-Free `eye_mask.png` & Iris/Lash Calibration *(5-Layer Eye Chain Only)*
- *(Skip this step for small-face/full-body rigs using lightweight 2-state blink.)*
- **Pitfall**: Hand-drawn or naive threshold masks clip upper eyelashes (leaving frozen open-eye lashes floating over shifting iris) or leak a rectangular tab below the lower lid onto cheek skin.
- **Fix**:
  1. Compute difference `|head_open - head_sclera|` + bright sclera region, enforce a **sclera chroma gate** (`R - B <= sclera_rb_med + margin`, rejecting warmer cheek skin) and a **tight anatomical ellipse clamp** centered on the iris box so no rectangular tab can leak onto the cheek. Keep 4-connected interior components per eye strictly **below** the upper eyelash dark ridge (with 1px downward safety buffer) and **above** the lower lid rim, close small holes morphologically, and apply `gaussian_filter(..., sigma=0.85)` attenuated by upper-lash darkness.
  2. Match `eyes_iris` core RGB mean to `head_open` inside `eye_mask > 0.7`.
  3. Run pixel measurement (supports dual-eye, single-eye side profiles, dark/night lighting, and light-colored lashes):
     ```bash
     python "<skill_dir>/scripts/qc_and_bleed.py" --eye-measure \
       wallpaper/assets/06_head_open.png wallpaper/assets/07_head_sclera.png \
       wallpaper/assets/08_eyes_iris.png wallpaper/assets/09_head_blink_half.png \
       wallpaper/assets/10_head_blink_closed.png wallpaper/assets/eye_mask.png
     ```
     Use the reported:
     - **Iris-to-mask clearance** to bound `gazeMaxX/Y` (so the iris edge never pops outside `eye_mask` or leaves white voids).
     - **Upper-lash centroid travel** `Δ1 = y_half - y_open` and `Δ2 = y_closed - y_half` to drive exact optical-flow UV blink alignment in `FS_HEAD`.

### 2.5 Dual-DoF Particle Atlases (Midground + Foreground Bokeh)
- **Pitfall**: Using one sharpness level for all particles makes foreground bokeh look sharp and pasted-on; blurring sharp petals in real-time shader wastes GPU texture fetches or clips at cell borders.
- **Fix**: Use `qc_and_bleed.py --build-atlases` to pre-bake:
  - `*_atlas.png` (256×256 cells, sprite fit inside ~176px, `sigma ≈ 4.8`, padded & RGB-decontaminated) for midground drifting petals.
  - `*_bokeh_atlas.png` (256×256 cells, sprite fit inside ~126px leaving >=65px padding so wide Gaussian tails never clip cell boundaries, `sigma ≈ 14.0`, RGB-decontaminated) for creamy shallow-DoF foreground bokeh.

### 2.6 Unoccluded Reinhard Tonal Harmonization & Inpainting Halo Repair
- **Pitfall**: Multi-batch Nano Banana 3 outputs (especially bangs, side hair, or dual-form batches) can drift in exposure/saturation vs. `source/<cg>.png`, and AI inpainting behind hair can leave grey smudge halos on `01_bg_clean`.
- **Fix**:
  1. Compute top-down **unoccluded visible masks** against `source/<cg>.png` and fit a smooth **Reinhard-style per-channel affine tone map** (median-inlier filtered, with tight contrast gain cap `0.76..1.14` so layers never turn neon or washed out).
  2. **Shared 5-Layer Head/Eye Lock**: Fit the head tone transform on `head_open` and apply the **exact same `(gain, bias)`** to all 5 layers (`head_open`, `head_sclera`, `eyes_iris`, `head_blink_half`, `head_blink_closed`) so blinking never flashes brightness.
  3. Use conservative blending (~65% toward fitted map) on inpainted `bg_clean` layers, blend away localized grey halos toward local mist luminance, and always run RGB bleed afterward.

### 2.7 Automated Hair-Overlap Audit & BBox-Adaptive Deduplication
- **Pitfall (Root Cause of "Stacked Hair Ghosting")**: Even with careful prompts, raw AI layers routinely bake the crown, temples, and upper-cheek hair across `hair_back`, `hair_side_left`, `hair_side_right`, AND `hair_bangs` (real audits measured **94.8%–100%** `back ∩ bangs` and **35,000–98,000 px** of 3+ stacked layers). Worse, early dedup scripts hardcoded cutoffs like `0.17 * canvas_height` (`crown_cutoff_ratio=0.17`), which sits **above the character's head** on mid-shot/full-body/multi-character CGs and completely misses duplicate crown hair!
- **Fix**: Run `qc_and_bleed.py` (pure PIL + NumPy + SciPy, zero `cv2` dependency):
  ```bash
  # 1. Audit overlap ratios & emit RGB heatmap (green=1, yellow=2, red=3+ layers)
  python "<skill_dir>/scripts/qc_and_bleed.py" --hair-audit projects/<slug>/raw_layers/ \
    --heatmap-out projects/<slug>/review/keyframes/hair_overlap_raw.png --strict

  # 2. Deduplicate using dynamic alpha-bbox geometry + trim stray ear tufts + RGB bleed
  python "<skill_dir>/scripts/qc_and_bleed.py" --hair-dedup projects/<slug>/raw_layers/ \
    projects/<slug>/wallpaper/assets/
  ```
- **Why BBox-Adaptive Works Across Shot Scales**: The script measures `bangs_y0..bangs_y1` and `head_y0..head_y1` directly from the alpha masks, sets `crown_cutoff_y = bangs_y0 + 0.38 * bangs_h`, `open_y = bangs_y1 + 0.12 * head_h`, scales morphological kernels to `head_h / 320`, resolves mutual `left ∩ right` overlap at `head_cx`, and fades stray lower hair tufts on `cat_ears` / `demon_ears` overlapping `bangs`. Always inspect the generated `hair_overlap_before_after_<prefix>.png` before moving to Phase 3.

### 2.8 Pale-Subject Interior Pinhole Repair
- **Pitfall**: When pale/white hair, torn paper, or bright garments sit on a light background (e.g., draft-paper / snow scenes), AI segmentation leaves enclosed semi-transparent pinholes (`160 <= alpha < 255`) inside the silhouette, causing background bleed and ghostly double-exposure look.
- **Fix**: Pass those layers via `--repair-pinholes-layers` during `--hair-dedup` (or standalone `--repair-pinholes`):
  ```bash
  python "<skill_dir>/scripts/qc_and_bleed.py" --hair-dedup raw_layers/ wallpaper/assets/ \
    --repair-pinholes-layers c2_08_hair_back.png,c2_16_hair_side_left.png,c2_17_hair_side_right.png,c2_18_hair_bangs.png
  ```
  It flood-fills border-connected exterior (`alpha < 16`), erodes inward 2 px to protect silky anti-aliased outlines, and boosts strictly enclosed interior pixels (`160 <= alpha < 255`) to solid `alpha = 255`.
