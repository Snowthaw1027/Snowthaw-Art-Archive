# Phase 4: 60fps Capture, Diagnostic Strips & Blind Review Gate

## 1. Anti-Static-Overfitting Principle

Early versions failed dynamically because review focused on zero-pixel-diff static fidelity. A desktop wallpaper is judged in motion:
- **Never** penalize intentional silk hair motion, breathing lift, flowing light rays, or drifting bokeh for differing from a frozen frame.
- **Always** inspect continuous motion in 60fps video AND time-series strips covering idle, blink close-up, and parallax extremes.

---

## 2. Required Verification Artifacts

Run `capture_template.mjs` (or project `capture_demo.mjs`) to produce:

1. **`review/demo_preview.mp4`** (15s @ 60fps, H.264 BT.709, zero console/WebGL errors):
   - **0.0s – 5.2s (Pure Idle)**: Mouse fixed at `(0, 0)` to prove the wallpaper looks unmistakably alive without user input (flowing hair gusts, breathing, volumetric light, particles, and **Slow Blink #1**).
   - **5.2s – 11.8s (Interactive Parallax & Gaze)**: Smooth multi-corner sweeps (`Left` → `Upper-Right` → `Lower-Left` → `Right` → `Center`) + **Slow Blink #2** + ambient FX pulse.
   - **11.8s – 15.0s (Settle & Double-Blink)**: Return to `(0, 0)` + natural **Double Slow-Blink**.
   - *(If `<video>` background is enabled, ensure `window.__captureStep` is `async` and explicitly syncs `video.currentTime` + awaits `seeked` per frame so the background video steps deterministically.)*
2. **`review/keyframes/strip_idle_motion.png`** (2×2 grid across `t = 0.6s, 1.8s, 3.0s, 4.2s` pure idle): proves visible hair, fabric, water/light, and particle motion with zero cursor movement.
3. **`review/keyframes/strip_parallax_interactive.png`** (3×1 horizontal strip at `Idle Center`, `Mouse Left`, `Mouse Upper-Right`): proves monotonic 2.5D depth separation, natural gaze/head turn, and clean canvas borders.
4. **Scene-Adaptive Close-Up & Hairline Stress Strip(s)** (configured via `--eye-crop` and `--crown-crop`):
   - **Single bust/half-body (5-layer eyes)**: pass `--eye-crop w:h:x:y` to generate `strip_blink_closeup.png` (4×2 grid across one full blink) to inspect eyelash glide and detect ghosting.
   - **Mandatory Downward-Mouse Crown/Hairline Stress Strip**: pass `--crown-crop w:h:x:y` to generate `strip_crown_downward_stress.png` (3×1 strip comparing `Idle Center`, `Downward Mouse my=+0.75`, and `Left/Right Tilt`). Because downward mouse pulls bangs away from crown/buns/ears, any residual multi-layer hair stacking pops out immediately here.
   - **Phase 2 Overlap Heatmap Check**: verify `hair_overlap_before_after_<prefix>.png` shows `3+-stack` red pixels eliminated around the outer crown and temples before launching Phase 4 video capture.
   - **Dual / multi-character**: pass multiple regions (e.g., `--eye-crop c1=w:h:x:y,c2=w:h:x:y`) to generate per-character close-up strips (`strip_closeup_c1.png`, `strip_closeup_c2.png`).
   - **Full-body / long-shot / environmental / 2-state blink**: either pass `--eye-crop none` to skip eye close-ups, or point `--eye-crop` at the scene's key motion focal zone (e.g., flowing skirt hem, water shoreline reflection, or character contact zone).
   - **Dual-form / morphing wallpapers**: additionally capture `strip_morph_sequence.png` (4×2 transition progression), per-form eye blink close-ups, and `strip_lens_demo.png` (3×1 Cursor Portal Lens sweep).
5. **Deadlock-Proof Capture Note (Windows Headless Edge D3D11)**: `Page.captureScreenshot` can occasionally IPC-deadlock mid-capture on headless Edge D3D11. Prefer `window.__captureStepAndPost` (native `gl.readPixels` raw RGBA streamed over localhost HTTP POST directly into `ffmpeg -f rawvideo -vf vflip`), which runs deadlock-free at ~18–21 fps. `capture_template.mjs` auto-detects `__captureStepAndPost` and falls back to `Page.captureScreenshot` for older single-form rigs.

---

## 3. Context-Isolated Blind Review Subagent Protocol

Before handing off to the user for Steam Wallpaper Engine live testing:

1. Self-inspect the generated strips and `demo_preview.mp4` first to fix any obvious technical glitch immediately.
2. Launch a **fresh read-only subagent** (`research`) with **zero code, zero logs, and zero technical implementation context**.
3. Pass ONLY the visual assets:
   - `source/<original_cg>.png`
   - `review/demo_preview.mp4`
   - All generated diagnostic strips in `review/keyframes/` (`strip_idle_motion.png`, `strip_parallax_interactive.png`, plus any close-up strip(s))
4. Use this evaluation rubric (strict **veto gate**):
   - **Liveliness (Idle & Interactive)**: Does the scene immediately read as fluid, airy, and alive even in idle—hair/cloth/water flowing naturally, breathing, atmospheric light/particles—rather than stiff or frozen?
   - **Blink Smoothness & Temperament** *(when faces/eyes are prominent)*: Is blinking smooth, organic, and aligned with the artwork's mood, with zero twitchiness, smearing, or double-eyelash ghosting?
   - **2.5D Parallax, Gaze & Head Turn**: Do background depth planes, torso, head, hair locks, and foreground particles separate monotonically with natural gaze and head rotation?
   - **Aesthetic Fidelity & Artifacts**: Does it honor the original illustration's palette and atmosphere with **zero** neck seams, scalp/bangs gaps, **multi-layer overlapping/ghosted hair (especially on crown/buns/ears under downward mouse `my=+0.75`)**, cut canvas edges, or distracting FX over faces?
   - **Verdict**: Must end with explicit `VERDICT: PASS` or `VERDICT: REJECT`.
5. **Rework Loop & Stop-Loss Circuit Breaker**:
   - If `REJECT`, diagnose the root cause in `rig.js` / `engine.js` / `prepare_assets.py`, re-capture, and invoke a **new** isolated blind reviewer.
   - **Hard cap: at most 2–3 automated rework rounds.** Never enter an unbounded loop that burns quota chasing diminishing returns.
   - If the hard cap is reached—or once all structural/technical defects (seams, edge cuts, ghosting, frozen motion) are resolved and only minor subjective aesthetic preferences remain—**stop auto-reworking** and deliver `demo_preview.mp4`, the diagnostic strips, and the blind reviewer's notes directly to the user for final judgment.
