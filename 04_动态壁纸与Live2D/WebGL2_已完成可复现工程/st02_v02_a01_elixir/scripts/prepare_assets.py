#!/usr/bin/env python3
"""Phase 2 asset preparation for st02_v02_a01_elixir (Susanna - Legendary Elixir)."""

import json
import sys
from pathlib import Path
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, label, binary_fill_holes, binary_closing, binary_dilation

SKILL_SCRIPTS = Path(r"<WALLPAPER_WORKSPACE>\.agents\skills\anime-25d-wallpaper\scripts")
sys.path.insert(0, str(SKILL_SCRIPTS))
import qc_and_bleed as qb

PROJ = Path(r"<WALLPAPER_WORKSPACE>\projects\02_终焉魔女的幸福\st02_v02_a01_elixir")
RAW = PROJ / "raw_layers"
SRC = PROJ / "source" / "v02_cg_a01_legendary_elixir.png"
OUT = PROJ / "wallpaper" / "assets"
DBG = PROJ / "review" / "prep_debug"

OUT.mkdir(parents=True, exist_ok=True)
DBG.mkdir(parents=True, exist_ok=True)


def fit_reinhard_affine(src_rgb: np.ndarray, ref_rgb: np.ndarray, mask: np.ndarray, gain_bounds=(0.82, 1.18), bias_bounds=(-24.0, 24.0)):
    """Median/IQR-robust per-channel affine tone map (src -> ref) on mask pixels."""
    gains = np.ones(3, dtype=np.float32)
    biases = np.zeros(3, dtype=np.float32)
    if np.count_nonzero(mask) < 200:
        return gains, biases
    s = src_rgb[mask].astype(np.float32)
    r = ref_rgb[mask].astype(np.float32)
    for c in range(3):
        sm, rm = float(np.median(s[:, c])), float(np.median(r[:, c]))
        ss = float(np.percentile(s[:, c], 75) - np.percentile(s[:, c], 25)) / 1.349
        rs = float(np.percentile(r[:, c], 75) - np.percentile(r[:, c], 25)) / 1.349
        if ss > 2.0:
            g = np.clip(rs / ss, gain_bounds[0], gain_bounds[1])
        else:
            g = 1.0
        b = np.clip(rm - g * sm, bias_bounds[0], bias_bounds[1])
        gains[c] = g
        biases[c] = b
    return gains, biases


def apply_affine(rgb: np.ndarray, gains: np.ndarray, biases: np.ndarray, strength: float = 1.0) -> np.ndarray:
    f = rgb.astype(np.float32)
    mapped = f * gains[None, None, :] + biases[None, None, :]
    blended = f * (1.0 - strength) + mapped * strength
    return np.clip(np.round(blended), 0, 255).astype(np.uint8)


def compute_unoccluded_mask(layer_order_alphas: list[np.ndarray], target_idx: int) -> np.ndarray:
    m = layer_order_alphas[target_idx] > 235
    for j in range(target_idx + 1, len(layer_order_alphas)):
        m &= layer_order_alphas[j] < 16
    return m


def build_eye_mask(head_open: np.ndarray, head_sclera: np.ndarray, iris: np.ndarray) -> tuple[np.ndarray, dict]:
    """Build notch-free sclera-gated anatomical eye mask supporting tilted eyes."""
    h, w = head_open.shape[:2]
    diff = np.linalg.norm(
        head_open[:, :, :3].astype(np.float32) - head_sclera[:, :, :3].astype(np.float32), axis=2
    )
    scl_rgb = head_sclera[:, :, :3].astype(np.float32)
    scl_lum = 0.299 * scl_rgb[:, :, 0] + 0.587 * scl_rgb[:, :, 1] + 0.114 * scl_rgb[:, :, 2]
    scl_rb = scl_rgb[:, :, 0] - scl_rgb[:, :, 2]

    # Separate two eyes using iris alpha components
    lbl_i, n_i = label(iris[:, :, 3] > 20)
    iris_eyes = []
    for cid in range(1, n_i + 1):
        ys, xs = np.where(lbl_i == cid)
        if len(xs) > 150:
            iris_eyes.append((float(xs.mean()), float(ys.mean()), int(xs.min()), int(ys.min()), int(xs.max()), int(ys.max())))
    iris_eyes.sort(key=lambda t: t[0])
    assert len(iris_eyes) == 2, f"Expected 2 iris blobs, got {len(iris_eyes)}"

    # Inter-eye tilt angle
    dx_e = iris_eyes[1][0] - iris_eyes[0][0]
    dy_e = iris_eyes[1][1] - iris_eyes[0][1]
    tilt_rad = float(np.arctan2(dy_e, dx_e))
    ca, sa = np.cos(-tilt_rad), np.sin(-tilt_rad)

    mask_f = np.zeros((h, w), dtype=np.float32)
    info_eyes = []

    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)

    for idx, (cx, cy, ix0, iy0, ix1, iy1) in enumerate(iris_eyes):
        iw = ix1 - ix0 + 1
        ih = iy1 - iy0 + 1
        # Sample sclera chroma & luminance right inside iris diff zone
        local_diff = diff[max(0, iy0 - 14):min(h, iy1 + 14), max(0, ix0 - 24):min(w, ix1 + 24)]
        local_rb = scl_rb[max(0, iy0 - 14):min(h, iy1 + 14), max(0, ix0 - 24):min(w, ix1 + 24)]
        local_lum = scl_lum[max(0, iy0 - 14):min(h, iy1 + 14), max(0, ix0 - 24):min(w, ix1 + 24)]
        core = local_diff > 14.0
        rb_med = float(np.median(local_rb[core])) if np.any(core) else 10.0
        lum_med = float(np.median(local_lum[core])) if np.any(core) else 225.0

        # Rotated local coords centered on iris
        rx = (xx - cx) * ca - (yy - cy) * sa
        ry = (xx - cx) * sa + (yy - cy) * ca

        # Tight anatomical rotated ellipse covering sclera corners around iris
        rad_x = iw * 0.88
        rad_y = ih * 0.72
        ell = ((rx / rad_x) ** 2 + (ry / rad_y) ** 2) <= 1.0

        # Sclera candidate: brighter than cheek skin & cooler R-B, OR strong iris diff
        scl_gate = (scl_lum >= lum_med - 42.0) & (scl_rb <= rb_med + 12.0)
        cand = ell & (head_open[:, :, 3] > 200) & ((diff > 10.0) | scl_gate | (iris[:, :, 3] > 18))

        # Suppress dark upper-eyelash ridge (keeps mask strictly below lashes)
        open_rgb = head_open[:, :, :3].astype(np.float32)
        open_lum = 0.299 * open_rgb[:, :, 0] + 0.587 * open_rgb[:, :, 1] + 0.114 * open_rgb[:, :, 2]
        lash_dark = (scl_lum - open_lum > 38.0) & (diff < 12.0) & (ry < -ih * 0.15)
        # Also exclude dark pixels directly in sclera along upper edge
        scl_dark_edge = (scl_lum < lum_med - 62.0) & (ry < -ih * 0.12)
        cand &= ~(lash_dark | scl_dark_edge)

        # Keep largest connected component intersecting iris
        cand = binary_closing(cand, iterations=2)
        cand = binary_fill_holes(cand)
        clbl, cn = label(cand)
        best = np.zeros_like(cand)
        best_overlap = 0
        for cid in range(1, cn + 1):
            cm = clbl == cid
            ov = int(np.count_nonzero(cm & (iris[:, :, 3] > 30)))
            if ov > best_overlap:
                best_overlap = ov
                best = cm

        # Slight safety union with core iris interior trimmed away from extreme upper lash
        iris_core = (iris[:, :, 3] > 40) & (ry > -ih * 0.45) & ell
        eye_bin = binary_fill_holes(binary_closing(best | iris_core, iterations=1))

        # Gentle feathering attenuated near upper lash
        soft = gaussian_filter(eye_bin.astype(np.float32), sigma=0.95)
        upper_atten = np.clip((ry + ih * 0.56) / max(6.0, ih * 0.18), 0.0, 1.0)
        # Keep lower/middle intact, slightly guard very top
        soft *= np.where(ry < -ih * 0.30, np.clip(upper_atten * 1.15, 0.0, 1.0), 1.0)
        mask_f = np.maximum(mask_f, soft)

        ys_e, xs_e = np.where(eye_bin)
        info_eyes.append({
            "name": "left" if idx == 0 else "right",
            "iris_center": [round(cx, 1), round(cy, 1)],
            "iris_bbox": [ix0, iy0, ix1, iy1],
            "mask_bbox": [int(xs_e.min()), int(ys_e.min()), int(xs_e.max()), int(ys_e.max())],
            "rb_med": round(rb_med, 1),
            "lum_med": round(lum_med, 1),
        })

    return np.clip(np.round(mask_f * 255.0), 0, 255).astype(np.uint8), {
        "tilt_deg": round(float(np.degrees(tilt_rad)), 2),
        "eyes": info_eyes,
    }


def main():
    src_rgb = np.array(Image.open(SRC).convert("RGB"))
    h, w = src_rgb.shape[:2]
    print(f"Source CG: {w}x{h}")

    # Load all raw PNGs
    names = [
        "01_bg_clean.png",
        "02_bg_depth.png",
        "03_hair_back.png",
        "04_body_torso.png",
        "05_ribbon_collar.png",
        "06_hand_fg.png",
        "07_head_open.png",
        "08_head_sclera.png",
        "09_eyes_iris.png",
        "10_head_blink_half.png",
        "11_head_blink_closed.png",
        "11b_head_smile_happy.png",
        "11c_head_wink_playful.png",
        "11d_head_teasing_smirk.png",
        "12_hair_side_left.png",
        "13_hair_side_right.png",
        "14_hair_bangs.png",
        "15_fg_lilies_right.png",
        "15b_fg_elixir_orb_right.png",
        "15c_fg_books_hourglass_left.png",
    ]
    imgs = {}
    for fn in names:
        im = Image.open(RAW / fn)
        if fn == "01_bg_clean.png":
            imgs[fn] = np.array(im.convert("RGB"))
        elif fn == "02_bg_depth.png":
            imgs[fn] = np.array(im.convert("L"))
        else:
            imgs[fn] = np.array(im.convert("RGBA"))

    # 1. Unified chin-trim check & lock across all head layers (except eyes_iris)
    head_layers = [
        "07_head_open.png",
        "08_head_sclera.png",
        "10_head_blink_half.png",
        "11_head_blink_closed.png",
        "11b_head_smile_happy.png",
        "11c_head_wink_playful.png",
        "11d_head_teasing_smirk.png",
    ]
    base_alpha = imgs["07_head_open.png"][:, :, 3]
    for fn in head_layers[1:]:
        # Intersect outer alpha subtly only where base_alpha is zero (keeps contour identically locked)
        cur = imgs[fn]
        cur[:, :, 3] = np.minimum(cur[:, :, 3], base_alpha)
        imgs[fn] = cur

    # Check neck overlap between head bottom and torso
    hys, hxs = np.where(base_alpha > 128)
    tys, txs = np.where(imgs["04_body_torso.png"][:, :, 3] > 128)
    print(f"Head bottom y={hys.max()}, Torso top y={tys.min()} -> overlap={hys.max() - tys.min()}px")

    # 2. Unoccluded masks & Reinhard tonal harmonization toward source CG
    # Note: 01_bg_clean was dehazed strongly relative to source's dreamy sunlit haze.
    # Apply gentle conservative harmonization (strength=0.45) to preserve crisp detail while warming greenhouse.
    stack_names = [
        "01_bg_clean.png",
        "03_hair_back.png",
        "04_body_torso.png",
        "05_ribbon_collar.png",
        "06_hand_fg.png",
        "07_head_open.png",
        "12_hair_side_left.png",
        "13_hair_side_right.png",
        "14_hair_bangs.png",
        "15c_fg_books_hourglass_left.png",
        "15b_fg_elixir_orb_right.png",
        "15_fg_lilies_right.png",
    ]
    alphas = [np.full((h, w), 255, dtype=np.uint8) if fn == "01_bg_clean.png" else imgs[fn][:, :, 3] for fn in stack_names]

    tone_report = {}
    for i, fn in enumerate(stack_names):
        m = compute_unoccluded_mask(alphas, i)
        if fn == "01_bg_clean.png":
            g, b = fit_reinhard_affine(imgs[fn], src_rgb, m, gain_bounds=(0.82, 1.12), bias_bounds=(-18.0, 22.0))
            imgs[fn] = apply_affine(imgs[fn], g, b, strength=0.48)
            tone_report[fn] = {"gain": g.round(3).tolist(), "bias": b.round(1).tolist(), "strength": 0.48}
        elif fn == "07_head_open.png":
            g, b = fit_reinhard_affine(imgs[fn][:, :, :3], src_rgb, m, gain_bounds=(0.90, 1.12), bias_bounds=(-12.0, 12.0))
            # Apply EXACT same tone map to all head layers & iris so blinking never flashes brightness!
            for hfn in head_layers + ["09_eyes_iris.png"]:
                imgs[hfn][:, :, :3] = apply_affine(imgs[hfn][:, :, :3], g, b, strength=0.55)
            tone_report["head_group"] = {"gain": g.round(3).tolist(), "bias": b.round(1).tolist(), "strength": 0.55}
        elif fn in ("15b_fg_elixir_orb_right.png", "15c_fg_books_hourglass_left.png"):
            # Addon props already match source tightly; apply very light lock
            g, b = fit_reinhard_affine(imgs[fn][:, :, :3], src_rgb, m, gain_bounds=(0.92, 1.08), bias_bounds=(-10.0, 10.0))
            imgs[fn][:, :, :3] = apply_affine(imgs[fn][:, :, :3], g, b, strength=0.35)
            tone_report[fn] = {"gain": g.round(3).tolist(), "bias": b.round(1).tolist(), "strength": 0.35}
        else:
            g, b = fit_reinhard_affine(imgs[fn][:, :, :3], src_rgb, m, gain_bounds=(0.88, 1.12), bias_bounds=(-14.0, 14.0))
            imgs[fn][:, :, :3] = apply_affine(imgs[fn][:, :, :3], g, b, strength=0.45)
            tone_report[fn] = {"gain": g.round(3).tolist(), "bias": b.round(1).tolist(), "strength": 0.45}

    # 3. Match 09_eyes_iris core RGB slightly closer to 07_head_open inside eye area
    eye_mask, eye_info = build_eye_mask(imgs["07_head_open.png"], imgs["08_head_sclera.png"], imgs["09_eyes_iris.png"])
    iris_core = (imgs["09_eyes_iris.png"][:, :, 3] > 180) & (eye_mask > 180)
    if np.count_nonzero(iris_core) > 100:
        im_m = imgs["09_eyes_iris.png"][iris_core, :3].astype(np.float32).mean(axis=0)
        op_m = imgs["07_head_open.png"][iris_core, :3].astype(np.float32).mean(axis=0)
        delta = np.clip((op_m - im_m) * 0.5, -14.0, 14.0)
        imgs["09_eyes_iris.png"][:, :, :3] = np.clip(
            np.round(imgs["09_eyes_iris.png"][:, :, :3].astype(np.float32) + delta[None, None, :]), 0, 255
        ).astype(np.uint8)
        print("Iris RGB shift toward head_open:", delta.round(2).tolist())

    # 4. Smooth depth map
    depth_sm = gaussian_filter(imgs["02_bg_depth.png"].astype(np.float32), sigma=12.0)
    imgs["02_bg_depth.png"] = np.clip(np.round(depth_sm), 0, 255).astype(np.uint8)

    # 5. Save cleaned + RGB-decontaminated assets
    for fn, arr in imgs.items():
        if fn == "01_bg_clean.png":
            Image.fromarray(arr, mode="RGB").save(OUT / fn, optimize=True)
        elif fn == "02_bg_depth.png":
            Image.fromarray(arr, mode="L").save(OUT / fn, optimize=True)
        else:
            cleaned = qb.decontaminate_rgb(arr, iterations=8)
            Image.fromarray(cleaned, mode="RGBA").save(OUT / fn, optimize=True)
    Image.fromarray(eye_mask, mode="L").save(OUT / "eye_mask.png", optimize=True)

    # 6. Dual-DoF particle atlases
    qb.build_atlases if hasattr(qb, "build_atlases") else None
    qb.cmd_build_atlases(RAW / "16_fx_petals_sparkles_sheet.png", OUT, cols=4, rows=2, cell_size=256)

    # 7. Debug composites & eye_mask overlay
    comp = Image.fromarray(imgs["01_bg_clean.png"], mode="RGB").convert("RGBA")
    for fn in stack_names[1:]:
        comp = Image.alpha_composite(comp, Image.fromarray(imgs[fn], mode="RGBA"))
    side = Image.new("RGB", (w, h // 2))
    side.paste(Image.fromarray(src_rgb).resize((w // 2, h // 2), Image.LANCZOS), (0, 0))
    side.paste(comp.convert("RGB").resize((w // 2, h // 2), Image.LANCZOS), (w // 2, 0))
    side.save(DBG / "compare_source_vs_comp.jpg", quality=92)

    # Crop eye region with mask tint overlay
    ex0, ey0, ex1, ey1 = 590, 145, 920, 365
    eye_ov = imgs["07_head_open.png"][ey0:ey1, ex0:ex1, :3].astype(np.float32).copy()
    em = eye_mask[ey0:ey1, ex0:ex1].astype(np.float32) / 255.0
    eye_ov[:, :, 1] = np.clip(eye_ov[:, :, 1] * (1 - em * 0.45) + 255 * em * 0.45, 0, 255)
    eye_ov[:, :, 0] = np.clip(eye_ov[:, :, 0] * (1 - em * 0.25), 0, 255)
    Image.fromarray(eye_ov.astype(np.uint8)).resize((660, 440), Image.NEAREST).save(DBG / "eye_mask_overlay.png")

    # Save metadata report
    meta = {"canvas": [w, h], "eye_info": eye_info, "tone": tone_report}
    (DBG / "prep_meta.json").write_text(json.dumps(meta, indent=2, ensure_ascii=False), encoding="utf-8")
    print("Prepared assets in:", OUT)
    print("Eye info:", json.dumps(eye_info, ensure_ascii=False))
    print("Running eye-measure...")
    qb.cmd_eye_measure([
        OUT / "07_head_open.png",
        OUT / "08_head_sclera.png",
        OUT / "09_eyes_iris.png",
        OUT / "10_head_blink_half.png",
        OUT / "11_head_blink_closed.png",
        OUT / "eye_mask.png",
    ])


if __name__ == "__main__":
    main()
