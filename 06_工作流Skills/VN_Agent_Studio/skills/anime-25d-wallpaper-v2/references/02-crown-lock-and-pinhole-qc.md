# Crown Lock, Interior Pinhole Repair & Tilted-Axis Blink Reference

## 1. Rigid Crown + Twin-Bun Head Lock (`deformBackHair` in `engine.js`)
Verified in `solstice_showcase/wallpaper/engine.js`:

```js
var dBunL = Math.hypot(bx - piv.bunLeft[0], by - piv.bunLeft[1]);
var dBunR = Math.hypot(bx - piv.bunRight[0], by - piv.bunRight[1]);
var bunW = Math.max(
  1.0 - smoothstep(45.0, 125.0, dBunL),
  1.0 - smoothstep(45.0, 125.0, dBunR)
);
// Full crown + twin-bun rigid head lock eliminates downward-mouse crown ghosting
var crownLock = Math.max(bunW, 1.0 - smoothstep(hpy - 10.0, hpy + 190.0, by));
var damp = 1.0 - crownLock * 0.85;
var sx = mix(ox * (0.30 + 0.70 * w) + bX - st.camPxX * 0.08, hRotX, crownLock * 0.97);
var sy = mix(oy * (0.30 + 0.70 * w) + bY - st.camPxY * 0.04, hRotY, crownLock * 0.97);
```

## 2. Pale-Subject Interior Pinhole Repair
When hair, torn paper, or clothing approaches the background luminance (e.g. `solstice_showcase` C2 pale draft where bg `mean=219.6`, crown `mean=197.3`):
- Pass those filenames in `hair_spec.json` under `"pinhole_layers"`.
- `repair_interior_pinholes()` flood-fills the border-connected exterior (`alpha < 16`), erodes inward 2 px to protect silky anti-aliased outlines, and boosts strictly enclosed interior pixels with `160 <= alpha < 255` to solid `alpha = 255`.

## 3. Mandatory Downward-Mouse Verification Shot
In `capture_demo.mjs`, always include a keyframe with cursor moved far downward (`my = +0.75`) zoomed onto the crown/buns/horns junction. Fail review immediately if any doubled hair edge appears.

## 4. Tilted-Axis Blink & Dual-Form Alignment
- If the character's head is tilted (e.g., `-22°` in `solstice_showcase`), project upper-eyelash blink travel along the inter-ocular axis rather than pure screen `+Y`.
- For dual-form wallpapers, align Form B to Form A inside dual offscreen FBOs using iris-to-iris similarity transform (`scale`, `rotRad`, `dCenter`, `hCenter`) with higher `overscan` (`~1.055–1.07`).
