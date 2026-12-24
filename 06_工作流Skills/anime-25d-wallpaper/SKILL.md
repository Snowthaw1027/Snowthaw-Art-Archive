---
name: anime-25d-wallpaper
description: >-
  End-to-end production guide and engineering toolkit for turning anime CG
  illustrations (single-character busts, full-body scenes, multi-character
  compositions, or environmental/water-reflection artworks) into interactive
  60fps Steam Wallpaper Engine 2.5D WebGL2 live wallpapers—best suited for
  breathing, slow blinking, gaze tracking, subtle head turn (~±10°), fluid/spring
  hair/cloth/water motion, dynamic lighting/particles, and optional looping video
  backgrounds. Covers Nano Banana 3 async layer prompting, ZIP QC and alpha/eye
  cleaning, WebGL2 rigging, 60fps headless capture, and blind aesthetic review.
  Do NOT force pure WebGL2 mesh deformation for multi-joint limb acting, wide
  3D head turns (>15°–20°), or VTuber/gacha-lobby lip-sync & Live2D skeletal
  rigging—escalate Phase 3 to true skeletal tools instead.
---

# Anime 2.5D Interactive Wallpaper Pipeline (v2.1 — Anti-Hair-Ghosting Edition)

> **v2.1 Upgrade Summary**: Diagnosed across 30+ real local builds (see [SKILL_DIAGNOSIS_多层头发叠层根因与改进.md](./SKILL_DIAGNOSIS_多层头发叠层根因与改进.md)). Fixes the recurring "multi-layer stacked hair ghosting" defect across all 5 phases: **6–9 layers/batch** cap + **exclusive anatomical hair exclusion matrix** (Phase 1), **bbox-adaptive `--hair-audit` / `--hair-dedup` / `--repair-pinholes`** without fixed `0.17×H` cutoffs or `cv2` dependency (Phase 2), **rigid `crownLock` + twin-bun head lock & dual-form phase unification** (Phase 3), and **mandatory overlap heatmap + downward-mouse (`my=+0.75`) crown/hairline stress capture** (Phase 4).

## Scope & Escalation (When NOT to Force WebGL2)

- **Core Scope**: Turning static anime CGs (bust, full-body, multi-character, or wide environmental scenes) into 60fps Steam Wallpaper Engine 2.5D interactive wallpapers—excelling at breathing, slow blinking, eye gaze, subtle head turns (`~±10°`), fluid/spring motion on hair, hems, capes, and water ripples, plus dynamic lighting, particles, and optional looping video backgrounds.
- **Hard Boundary & Escalation**: When a request calls for **multi-joint limb acting** (raising arms, bending elbows, stepping, full-body turns), **wide-angle 3D perspective head turns (`>15°–20°`)**, or **VTuber / gacha-lobby lip-sync and fine Live2D skeletal weights**, **do NOT** force pure WebGL2 mesh waves to fake it. Inform the user that the request exceeds this WebGL2 engine's ceiling, and propose reusing only **Phase 1** (layering/prompting), **Phase 2** (cleaning/QC), and **Phase 4** (blind video review) while switching **Phase 3** to a true skeletal workflow (e.g., Blender 2.5D, Godot 4 `Skeleton2D`, or exporting aligned layered `.psd` assets for Live2D / Wallpaper Engine Editor).

---

## North Star & Anti-Overfitting Principle

**Primary Goal**: A desktop wallpaper that feels **immediately alive, silky-smooth, atmospheric, and faithful to the original illustration's mood** in both pure idle mode and mouse interaction.

- Never sacrifice fluid motion, natural blinking cadence, or atmospheric depth to satisfy zero-difference static pixel checks against the source CG.
- Never let particles, glitch FX, or harsh light rays obscure characters' faces/eyes or clip highlight regions.
- Keep all motion restrained and cohesive with the scene's emotional tone (serene/melancholic vs. energetic/breezy).

---

## Architecture Decision Matrix

Choose complexity dynamically per artwork—never force every illustration into a fixed single-bust layer list:

| Scene Dimension | Recommended Topology & Strategy |
| :--- | :--- |
| **Single Character Bust / Half-Body (Large Face)** | Clean BG + depth map + back hair + torso/collar + floating ties/ribbons + pixel-locked 5-layer head/eye chain (`open`, `sclera`, `iris`, `blink_half`, `blink_closed`) + side hair / bangs + FX sheets. |
| **Full-Body / Long-Shot / Small Face** | Split skirts, sleeves, capes, or long coat tails onto independent lower-body ArtMeshes anchored at waist/shoulders so traveling sine waves and springs do not stretch legs/limbs. When a character's face occupies a small share of the frame (e.g., face height `< ~12–15%` of canvas height), downgrade to a lightweight **2-state blink** (`head_open` + `head_blink_closed`) instead of forcing a 5-layer eye chain and optical-flow UV warp. |
| **Multi-Character Interaction** | Namespace layers per character (`c1_`, `c2_`). Give each character an independent `head`/blink rig (choosing 5-layer vs. lightweight 2-state per character's face scale), desynchronized blink timers and breathing periods, and explicit contact occlusion shadows between overlapping limbs or hair. When total layers exceed ~14–16 images, split Nano Banana 3 generation into multiple async batches. |
| **Water Reflections / Complex Ambient BG** | **Pure WebGL2** for procedural water UV ripples + Fresnel specular + mist + bokeh + god-rays; **Hybrid WebGL2 + Video BG** (`BackgroundSource` slot) when background fluid dynamics (waves, billowing curtains, drifting clouds/trees) exceed clean 2D shader warp. **Never** animate characters via video generation—preserve crisp ArtMesh/gaze/parallax interactivity on characters. |
| **Dual-Form / Seamless Morphing** | Render Form A and Form B into **dual offscreen FBOs**, lock facial features sub-pixel via **iris-to-iris similarity registration** (`scale`, `rotRad`, `dCenter`, `hCenter`) with higher `overscan` (`~1.07`) and midpoint **Anamorphic Dolly-Breath**, dissolve form-exclusive parts (horns/tail/props) with warm ember edge glow, and support both auto/click morphing (with optional blink bridge) and **Cursor Portal Lens** mode. |

---

## 5-Phase Production Workflow

### Phase 1: Scene Deconstruction & Async Gemini Batch Prompting
1. Inspect source resolution, aspect ratio, face-to-frame proportion, focal points, light direction, overlapping silhouettes, and dynamic elements (hair cascades, ribbons, fabric hems, water, curtains, ambient particles).
2. Design a scene-tailored layer manifest (selecting 5-layer eye chain vs. lightweight 2-state blink per character scale, **capping every Nano Banana 3 batch at 6–9 layers / hard ceiling 12**), and embed the **Exclusive Anatomical Hair Partition Table** (`STRICTLY INCLUDE` vs `STRICTLY EXCLUDE (Alpha = 0)`) in every hair batch prompt.
3. Read [01-layering-and-prompts.md](./references/01-layering-and-prompts.md) for the global iron rules (coordinate lock, native RGBA alpha, FX stripping, adaptive eye/depth chains, exclusive hair boundaries), multi-batch splitting, and `check_report.txt` + `.zip` packaging spec.

### Phase 2: ZIP Ingestion, Automated QC & Programmatic Cleaning
1. Unpack the returned `.zip` into `projects/<slug>/raw_layers/` and verify resolution parity, native `alpha == 0` transparency, corners, and composite alignment.
2. Run [qc_and_bleed.py](./scripts/qc_and_bleed.py) (`--inspect`, `--hair-audit`, `--hair-dedup` with optional `--repair-pinholes-layers`, `--bleed`, `--build-atlases`, and `--eye-measure` for 5-layer eye chains) to inspect **hair overlap heatmaps** (3+-layer stack must drop cleanly without fixed `0.17×H` clipping bugs), repair pale-subject interior pinholes, bleed RGB into transparent fringes, smooth the depth map, and build dual-DoF particle atlases.
3. Read [02-asset-cleaning-pitfalls.md](./references/02-asset-cleaning-pitfalls.md) for chin-trim masks, notch-free `eye_mask.png` generation, tonal halo repair, bbox-adaptive hair deduplication, pale-subject pinhole repair, and deciding when to Python-fix vs. re-run a single layer in Nano Banana 3.

### Phase 3: WebGL2 2.5D Engine, Motion Rigging & Shaders
1. Author modular `rig.js` (mesh grids, anatomical pivots, overscan, motion constants, optional `backgroundVideo` config) and `engine.js` (WebGL2 ES 3.00 shaders, second-order springs, zero per-frame allocations).
2. Enforce **monotonic Z-depth parallax**, **canvas-edge overscan guards** (including ahoge top-edge padding), **rigid `crownLock` + twin-bun/ear head-lock & phase-unified dual-form hair motion** so stacked hair seams never shear apart, **scene-appropriate blink rigging** (optical-flow continuous slow-blink with tilted-axis support for tilted heads, or clean eased 2-state blink for small-face/full-body rigs), **alive idle presence + traveling silk waves**, and **screen-blended dynamic lighting**.
3. Read [03-webgl2-motion-shaders.md](./references/03-webgl2-motion-shaders.md) for exact sign conventions, `FS_HEAD` optical-flow blink math, bounding-box-driven neck-locking formulas, `crownLock` back-hair locking, `BackgroundSource` video slot (including headless capture `video.currentTime` sync), and scene-specific FX patterns.

### Phase 4: 60fps Capture, Diagnostic Strips & Blind Review Gate
1. Run [capture_template.mjs](./scripts/capture_template.mjs) to record a deterministic 15s 60fps H.264 showcase (`demo_preview.mp4`: ~5s pure idle, ~6.5s multi-direction mouse parallax/gaze including downward `my=+0.75`, ~3.5s return to idle + double-blink), generate `wallpaper/preview.jpg`, and tile scene-appropriate diagnostic strips (`strip_idle_motion.png`, `strip_parallax_interactive.png`, optional `--eye-crop` close-up strip(s), and **mandatory `--crown-crop` downward-mouse hairline stress strip**). When the engine exposes `window.__captureStepAndPost`, the script automatically uses deadlock-proof `gl.readPixels` raw-RGBA localhost loopback streaming to `ffmpeg` instead of `Page.captureScreenshot`. Fail immediately on any console/WebGL error.
2. Self-inspect the strips, then launch a **context-isolated read-only blind review subagent** that receives **only** the source CG, `demo_preview.mp4`, and the generated diagnostic strips (no code, logs, or technical notes).
3. Follow [04-blind-review-protocol.md](./references/04-blind-review-protocol.md): fix root causes on `REJECT` with a **hard stop-loss cap of 2–3 automated rounds**—if only minor subjective quibbles remain after 2–3 rounds, hand the video and blind review notes directly to the user to decide.

### Phase 5: Steam Wallpaper Engine Delivery
1. Verify `projects/<slug>/wallpaper/project.json` (`"type": "web"`, `"file": "index.html"`, `"preview": "preview.jpg"`, user sliders for `parallax`, `wind`, `lighting`, FX density, `fpslimit`, `schemecolor`).
2. Verify all asset paths are relative (`file://`-safe, no `crossOrigin` on `file:` protocol) and `visibilitychange` pauses rendering when hidden.
3. Hand the `projects/<slug>/wallpaper/` directory to the user for Steam Wallpaper Engine live verification.

---

## Starting a New Wallpaper Project (Checklist)

Isolate **every new artwork** in its own subdirectory under `projects/<slug>/` so existing finished wallpapers and review artifacts in the workspace are never overwritten:

```text
projects/<slug>/
├── source/          # Original high-res CG illustration
├── raw_layers/      # Extracted Nano Banana 3 PNGs + check_report.txt
├── scripts/         # Project-specific prep & capture invocation
├── review/
│   ├── demo_preview.mp4
│   └── keyframes/   # strip_idle_motion.png, strip_parallax_interactive.png, optional close-up strip(s)
└── wallpaper/       # Self-contained Steam WE Web wallpaper ("type": "web")
    ├── index.html
    ├── project.json
    ├── preview.jpg
    ├── rig.js
    ├── engine.js
    └── assets/
```

1. Create `projects/<slug>/` and inspect `source/<cg>.png` dimensions, aspect ratio, face proportion, and light/depth topology.
2. Draft the scene-specific Gemini Task prompt(s) using [01-layering-and-prompts.md](./references/01-layering-and-prompts.md) (splitting into multiple batches if >14–16 layers) and hand to user for async generation.
3. On `.zip` return, unpack to `projects/<slug>/raw_layers/`, run `qc_and_bleed.py --inspect` & `--bleed`, and perform targeted repairs (`eye_mask.png` / `--eye-measure` for 5-layer eyes, chin trim, atlases).
4. Build `projects/<slug>/wallpaper/{rig.js,engine.js,index.html,project.json}`.
5. Run `capture_template.mjs`, pass self-check + context-isolated blind review (up to 2–3 automated rounds before user handoff), then deliver `projects/<slug>/wallpaper/`.
