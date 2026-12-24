# Phase 3: WebGL2 2.5D Engine, Motion Rigging & Shaders

## 1. Steam Wallpaper Engine `"type": "web"` Engineering Rules

1. **Zero external network dependencies & `file://` safety**:
   - All paths in `rig.js` and `index.html` must be relative (`assets/...`).
   - Only set `img.crossOrigin = "anonymous"` when `window.location.protocol !== "file:"`.
   - `UNPACK_PREMULTIPLY_ALPHA_WEBGL` = `false` with `gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA)` for clean straight-RGBA compositing.
2. **Zero allocation in the render loop**: Pre-allocate `Float32Array` mesh vertex buffers (`basePos`, `defPos`) and instanced particle buffers (`MAX_INSTANCES * 8`).
3. **Lifecycle & User Properties**:
   - Pause simulation/rendering on `document.hidden` (`visibilitychange`) and reset `lastTime` on resume.
   - Expose user sliders in `project.json` + `window.wallpaperPropertyListener.applyUserProperties`: `parallax`, `wind`, `lighting`, FX density (`petals`/`glitch`), `fpslimit`, `schemecolor`.
   - Support deterministic headless capture when `?capture=1` is present (`preserveDrawingBuffer: true`, `window.__captureReady`, `window.__captureStep(dt, mx, my, opts)`). Prefer also exposing `window.__captureStepAndPost(dt, mx, my, opts, postUrl)` which steps the frame, reads raw RGBA via `gl.readPixels` into a reusable `Uint8Array`, and `fetch(postUrl, { method: 'POST', body: buf })` to bypass headless Edge `Page.captureScreenshot` IPC deadlocks.

---

## 2. Monotonic 2.5D Z-Depth Parallax & Sign Convention

A common subtle bug is **sign inversion**, where the background and foreground move in the same direction and flatten depth. Verify the exact UV vs. vertex-pixel coordinate signs:

- **Vertex space (`VS_MESH`)**: increasing pixel `x` moves the mesh **RIGHT** on screen (`ndc.x = (px / W)*2 - 1`).
- **Texture UV space (`FS_BG`)**: `sampleUV = vUV + uCamOffsetUV`. Increasing `uCamOffsetUV.x > 0` samples further right in the texture, which moves the image **LEFT** on screen!
- Therefore, when mouse moves **RIGHT** (`mx > 0`):
  - **Far BG (`d = 0`)**: `uCamOffsetUV.x = +camShiftX / W` → shifts **LEFT** (`-camShiftX`).
  - **Near BG (`d = 1`)**: `dispUV = baseUV - uDepthDispUV * d` (with `uDepthDispUV.x = +depthDispX / W`, `depthDispX < camShiftX`) → shifts **LEFT** by `-(camShiftX - depthDispX)` (less than far BG!).
  - **Midground particles**: slight negative shift (`-0.25 * camShiftX`).
  - **Character torso (`Z = 0`)**: `+mx * torsoParallaxX` (shifts **RIGHT**).
  - **Head / Face (`Z > 0`)**: `+mx * headParallaxX` + pseudo-3D turn `+mx * headTurnWarpX * centerWeight` (shifts **RIGHT** faster).
  - **Foreground hair locks / bokeh particles (`Z >> 0`)**: shift **RIGHT** fastest (`+mx * fgPetalParallaxX`).

---

## 3. Overscan & Canvas-Edge Cut Guards

- Set `overscan` (typically `1.038–1.045`): hides `±(overscan - 1) / 2` of canvas width `W` and height `H` along each edge (i.e. `~1.9%–2.25%` per side; e.g., `1.042` hides `±2.1%` of `W` and `H`).
- Keep `max(|camShiftX|)` and `max(|camShiftY|)` comfortably smaller than `overscanMarginX = (overscan - 1) * 0.5 * W` and `overscanMarginY = (overscan - 1) * 0.5 * H` so background UVs stay inside `[0.001, 0.999]`.
- **Edge-Cut Guards on ArtMeshes**: Any layer whose artwork terminates on a canvas border (`x=0`, `y=0`, `y=H`)—such as `hairBack`, `hairBangs`, `torso`, or long `ribbonFront`/skirt tails—must damp inward displacement within a relative margin of that border (typically `~2.5–4×` the overscan margin):
  - Top border (`by < 0.06 * H`, `shiftY > 0`): damp downward shift so `y=0` never enters `y >= overscanMarginY`.
  - Bottom border (`by > H * 0.88`, `shiftY < 0` or `pinBottom` to `0` at `by = H`): prevent upward lift from revealing the cut bottom edge.
  - Left/Right borders (`bx < 0.08 * W` or `bx > W * 0.92`): damp inward horizontal pull so the border stays behind the overscan margin.

---

## 4. Optical-Flow Continuous Slow Blink (`FS_HEAD`)

*(Applies to 5-layer close-up/bust eye chains; for small-face/full-body 2-state rigs, use a clean eased crossfade between `head_open` and `head_blink_closed` without UV warp.)*

Hard 3-state step thresholds (`open` / `half` / `closed`) look twitchy or produce double-eyelash ghosting. Instead:

1. **Slow S-Curve State Machine**:
   - Tune durations to character mood (serene/melancholic: close `~0.145s`, closed hold `~0.135s`, slow-open `~0.240s`; lively: ~0.7× those values).
   - Use `smoothstep` on close (`u1*u1*(3-2*u1)`) and an eased slow-open curve (`1 - (1-u2)^2.2` smoothed) so the eye lingers gracefully through the half-lidded zone.
   - For double-blinks, insert a clean open gap (`doubleBlinkGapDur ≈ 0.13s`) before triggering a brisker (`0.78×`) second blink.
   - Drive a subtle lagging `blinkDip` (`~0.3%–0.5%` of head height gentle nod) during closure.
2. **Bidirectional Localized Eyelid UV Warp (`FS_HEAD`)**:
   - Define `lidMask = lidBandY * roi`, strictly bounding the vertical band to the upper/lower eyelids so eyebrows and lower cheeks stay stationary.
   - Attenuate gaze smoothly as lid closes: `effGazeUV = uGazeUV * (1.0 - b * 0.55) + vec2(0.0, downRelaxUV * b)`.
   - Split at `b = 0.48` using exact measured lash travels (`shift1 = Δ1 / H`, `shift2 = Δ2 / H` from `qc_and_bleed.py --eye-measure`):
     - Stage 1 (`b <= 0.48`, `t1 = smoothstep(0, 1, b / 0.48)`): warp `open` downward by `shift1 * t1 * lidMask` and `half` upward by `shift1 * (1 - t1) * lidMask`, then `mix(cOpen, cHalf, t1)`.
     - Stage 2 (`b > 0.48`, `t2 = smoothstep(0, 1, (b - 0.48) / 0.52)`): warp `half` downward by `shift2 * t2 * lidMask` and `closed` upward by `shift2 * (1 - t2) * lidMask`, then `mix(cHalf, cClosed, t2)`.
   - At `b = 0`, `0.48`, `1.0`, warp is identically zero (100% crisp source frames); in between, eyelashes glide smoothly on overlapping coordinates with zero double-lash ghosting.

---

## 5. Alive Idle Presence, Silk Physics & Watertight Seams

1. **Pure-Idle Life**: Even with mouse stationary at `(0, 0)`, combine asymmetric chest breathing (`breath` & phase-lagged `breathLag` for head lift), subtle breathing camera zoom (`±0.3%`), slow camera/torso/head micro-sway, and **autonomous idle gaze micro-drift** (`idleFactor = 1 - smoothstep(0.05, 0.25, hypot(mx, my))`).
2. **Global Gust Envelope + Traveling Silk Waves**:
   - Drive hair, ribbons, skirts, and capes from a shared slow gust envelope (`0.15..1.25`) × multi-harmonic traveling sine waves (`sin(ω·t - k·dist)`) weighted smoothly from anchor root (`0`) to tips (`1`).
   - Pair with second-order springs (`k ≈ 17–22, d ≈ 3.2–3.9` for long hair/ribbons; `k ≈ 34, d ≈ 5.0` for bangs) driven by `-headMouse` inertia + wind.
3. **Watertight Joints**:
   - **Neck-to-Head**: Upper neck vertices of `torso` (`neckFollow = smoothstep(neckBaseY, chinY, by)`, where `neckBaseY` and `chinY` are derived from the character's torso/head bounding-box pivots in `rig.js`) must blend smoothly to the **exact** rigid rotation (`headRoll` around `headNeck`) + `headPxX/Y` of `deformHead`.
   - **Side-Hair Roots & Ribbon Knots**: Side hair roots lock to head transform (`rootFollow`); ribbon knots evaluate the exact `deformTorso` displacement at the knot coordinate.
4. **Rigid Crown + Twin-Bun Head Lock & Phase-Unified Hair Motion (Anti-Shear Guard)**:
   - Even after Phase 2 hair deduplication, small feathered seam overlaps remain around the crown and temples. If `hair_back` uses torso parallax/wind while `hair_bangs` follows `headParallax + headRoll`, downward mouse movement (`my > 0`) shears those seams into a visible double crown!
   - Lock the upper crown and twin-buns in `deformBackHair` to **rigid head rotation** (`crownLock * 0.97`) and damp wind displacement there (`damp = 1.0 - crownLock * 0.85`):
     ```js
     var dBunL = Math.hypot(bx - piv.bunLeft[0], by - piv.bunLeft[1]);
     var dBunR = Math.hypot(bx - piv.bunRight[0], by - piv.bunRight[1]);
     var bunW = Math.max(1.0 - smoothstep(45.0, 125.0, dBunL), 1.0 - smoothstep(45.0, 125.0, dBunR));
     var crownLock = Math.max(bunW, 1.0 - smoothstep(hpy - 10.0, hpy + 190.0, by));
     var damp = 1.0 - crownLock * 0.85;
     var sx = mix(ox * (0.30 + 0.70 * w) + bX - st.camPxX * 0.08, hRotX, crownLock * 0.97);
     var sy = mix(oy * (0.30 + 0.70 * w) + bY - st.camPxY * 0.04, hRotY, crownLock * 0.97);
     ```
   - Anchor `cat_ears` / `demon_ears` and `horns` / `hairpins` to the same rigid head transform (`headNeck` + `headRoll` + `headPxX/Y`).
   - **Ahoge Top-Edge Overscan Guard**: If `hair_bangs` reaches `y = 0`, extend ~24–32 px upward padding or damp downward top displacement so `overscan` never slices off an ahoge tip.
   - **Dual-Form Phase Unification**: In dual-form morphing builds, never multiply raw time `t * (isC2 ? 0.68 : 0.92)` for tails/hair/ears—use a **monotonic phase integrator** and shared `mix(...)` amplitude so transitioning between forms never causes snapping or double-image lag.
   - **Tilted-Axis Blink**: When a character's head is noticeably tilted (e.g., `>= 10°`), project upper-eyelash optical-flow UV shift along the inter-ocular perpendicular axis rather than pure screen `+Y`.

---

## 6. Dynamic Lighting, Scene Extensions & `BackgroundSource` Video Slot

- **Lighting Pass Discipline**: Use screen blending (`1 - (1 - col) * (1 - glow)`) rather than raw additive white so highlights never clip; modulate intensity via a `faceProtect` / `faceRayAtten` mask to preserve facial contrast.
- **Hair Rim Sheen & Cast Shadows**: Add subtle cool/warm rim shimmer aligned with the scene's light direction, plus dynamic hair-on-face and chin-on-neck soft shadows.
- **Particle Face-Avoidance**: Multiply foreground bokeh/sparkle alpha by an elliptical smoothstep centered on `faceCenter` so drifting bokeh never blocks eyes.
- **Complex Scene Extensions**:
  - *Water Reflections*: Render inverted character FBO or background water band with multi-octave horizontal sine distortion increasing with vertical distance from shoreline + Fresnel sky tint.
  - *Dual Characters*: Instantiate separate `head`/`torso`/`hair` meshes, springs, and blink state machines per character, and add inter-character contact shadow passes where foreground limbs overlap.
- **Looping Video Background Slot (`createBackgroundSource`)**:
  - Keep `RIG.backgroundVideo.enabled = false` by default (zero runtime cost).
  - When enabled or attached via `window.WALLPAPER_BG_SLOT.attachVideo(src)`, create a muted looping `<video playsinline>`, upload to a `WebGL2` texture only when `readyState >= 2` and `currentTime` advances, and fall back seamlessly to `staticBgTex` on load/error.
  - **Headless Capture Sync**: During deterministic `?capture=1` frame-by-frame recording, real-time playback does not match stepped `dt`. Make `window.__captureStep` `async` when `<video>` is active: pause auto-playback, set `video.currentTime = (simTime % video.duration)`, `await` the `seeked` event (when `currentTime` changes), and upload the frame to the WebGL2 texture before drawing.

---

## 7. Dual-Form Seamless Transition Architecture (Dual Offscreen FBOs)

For dual-form/transformation CG pairs (e.g., two outfits or realms of the same character):

1. **Sub-Pixel Iris-to-Iris Similarity Registration**: In Phase 2, measure both iris centers per form to compute exact similarity alignment (`scale`, `rotRad`, `dCenter`, `hCenter`) and store in `RIG.align`. Render Form A and Form B into separate full-res offscreen FBOs, then warp Form A/B smoothly toward the shared midpoint alignment in the composite pass so eyes and facial contours lock with zero ghosting.
2. **Overscan & Midpoint Dolly-Breath**: Raise `overscan` (e.g., `~1.072`) so scaling/rotating either FBO during morphing or Portal Lens never exposes canvas borders, and pair morph progress with a subtle midpoint zoom-breath (`Anamorphic Dolly-Breath`) plus optional slow-blink bridge.
3. **Form-Exclusive Dissolve & Cursor Portal Lens**:
   - Dissolve form-exclusive layers (horns, tail, foreground props) with noise-thresholded warm ember/crimson-gold edge glow rather than flat alpha fade.
   - Support a `Cursor Portal Lens` mode in `project.json` that reveals the alternate FBO through a soft radial distortion/glow aperture tracking the cursor.
