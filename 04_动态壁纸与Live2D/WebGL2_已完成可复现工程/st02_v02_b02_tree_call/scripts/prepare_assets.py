#!/usr/bin/env python3
"""Phase 2 asset preparation for st02_v02_b02_tree_call (Rozelica — World Tree's Call)."""

import json
import sys
from pathlib import Path
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, label, binary_fill_holes, binary_closing

SKILL_SCRIPTS = Path(r"<WALLPAPER_WORKSPACE>\.agents\skills\anime-25d-wallpaper\scripts")
sys.path.insert(0, str(SKILL_SCRIPTS))
import qc_and_bleed as qb

PROJ = Path(r"<WALLPAPER_WORKSPACE>\projects\02_终焉魔女的幸福\st02_v02_b02_tree_call")
RAW = PROJ / "raw_layers"
SRC = PROJ / "source" / "v02_cg_b02_world_tree_call.png"
OUT = PROJ / "wallpaper" / "assets"
DBG = PROJ / "review" / "prep_debug"
OUT.mkdir(parents=True, exist_ok=True)
DBG.mkdir(parents=True, exist_ok=True)


def fit_reinhard_affine(src_rgb, ref_rgb, mask, gain_bounds=(0.88, 1.12), bias_bounds=(-14.0, 14.0)):
    g = np.ones(3, np.float32); b = np.zeros(3, np.float32)
    if np.count_nonzero(mask) < 150:
        return g, b
    s = src_rgb[mask].astype(np.float32)
    r = ref_rgb[mask].astype(np.float32)
    for c in range(3):
        sm, rm = float(np.median(s[:, c])), float(np.median(r[:, c]))
        ss = float(np.percentile(s[:, c], 75) - np.percentile(s[:, c], 25)) / 1.349
        rs = float(np.percentile(r[:, c], 75) - np.percentile(r[:, c], 25)) / 1.349
        gc = float(np.clip(rs / ss, gain_bounds[0], gain_bounds[1])) if ss > 2.0 else 1.0
        bc = float(np.clip(rm - gc * sm, bias_bounds[0], bias_bounds[1]))
        g[c], b[c] = gc, bc
    return g, b


def apply_affine(rgb, g, b, strength=0.45):
    f = rgb.astype(np.float32)
    return np.clip(np.round(f * (1 - strength) + (f * g[None, None, :] + b[None, None, :]) * strength), 0, 255).astype(np.uint8)


def build_eye_mask(head_open, head_sclera, iris):
    h, w = head_open.shape[:2]
    diff = np.linalg.norm(head_open[:, :, :3].astype(np.float32) - head_sclera[:, :, :3].astype(np.float32), axis=2)
    sc_f = head_sclera[:, :, :3].astype(np.float32)
    sc_lum = 0.299 * sc_f[:, :, 0] + 0.587 * sc_f[:, :, 1] + 0.114 * sc_f[:, :, 2]
    sc_rb = sc_f[:, :, 0] - sc_f[:, :, 2]
    op_f = head_open[:, :, :3].astype(np.float32)
    op_lum = 0.299 * op_f[:, :, 0] + 0.587 * op_f[:, :, 1] + 0.114 * op_f[:, :, 2]

    lbl_i, n_i = label(iris[:, :, 3] > 20)
    eyes = []
    for cid in range(1, n_i + 1):
        ys, xs = np.where(lbl_i == cid)
        if len(xs) > 40:
            eyes.append((cid, float(xs.mean()), float(ys.mean()), int(xs.min()), int(ys.min()), int(xs.max()), int(ys.max())))
    eyes.sort(key=lambda t: t[1])
    assert len(eyes) == 2, f"Expected 2 iris blobs, got {len(eyes)}"

    tilt = float(np.arctan2(eyes[1][2] - eyes[0][2], eyes[1][1] - eyes[0][1]))
    ca, sa = np.cos(-tilt), np.sin(-tilt)
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)

    mask_f = np.zeros((h, w), dtype=np.float32)
    info = []
    for idx, (cid, cx, cy, ix0, iy0, ix1, iy1) in enumerate(eyes):
        i_ys, i_xs = np.where(lbl_i == cid)
        irx = (i_xs - cx) * ca - (i_ys - cy) * sa
        iry = (i_xs - cx) * sa + (i_ys - cy) * ca
        rmin_x, rmax_x = float(np.percentile(irx, 1)), float(np.percentile(irx, 99))
        rmin_y, rmax_y = float(np.percentile(iry, 1)), float(np.percentile(iry, 99))
        rw, rh = rmax_x - rmin_x, rmax_y - rmin_y
        rcx, rcy = 0.5 * (rmin_x + rmax_x), 0.5 * (rmin_y + rmax_y)

        rx = (xx - cx) * ca - (yy - cy) * sa
        ry = (xx - cx) * sa + (yy - cy) * ca
        ell = (((rx - rcx) / (rw * 0.72)) ** 2 + ((ry - rcy) / (rh * 0.56)) ** 2) <= 1.0
        iris_diff = (diff > 10.0) & ell
        iris_pix = (iris[:, :, 3] > 28) & ell
        cand = binary_fill_holes(binary_closing(iris_diff | iris_pix, iterations=1))
        # Trim above upper lash dark ridge & below lower lid
        dark_lash = (ry < rcy - rh * 0.14) & (op_lum < 140) & (sc_lum < 175)
        cand &= ~dark_lash
        cand &= (ry >= rmin_y + 0.5) & (ry <= rmax_y + 1.5)
        clbl, cn = label(cand)
        best = np.zeros_like(cand); ba = 0
        for k in range(1, cn + 1):
            cm = clbl == k
            if np.count_nonzero(cm) > ba:
                ba = int(np.count_nonzero(cm)); best = cm
        soft = gaussian_filter(best.astype(np.float32), sigma=0.75)
        mask_f = np.maximum(mask_f, soft)
        ys_e, xs_e = np.where(best)
        info.append({
            "name": "left" if idx == 0 else "right",
            "iris_center": [round(cx, 1), round(cy, 1)],
            "iris_bbox": [ix0, iy0, ix1, iy1],
            "mask_bbox": [int(xs_e.min()), int(ys_e.min()), int(xs_e.max()), int(ys_e.max())],
            "rw": round(rw, 1), "rh": round(rh, 1),
        })
    return np.clip(np.round(mask_f * 255.0), 0, 255).astype(np.uint8), {"tilt_deg": round(float(np.degrees(tilt)), 2), "eyes": info}


def main():
    bg_probe = Image.open(RAW / "01_bg_clean.png")
    w, h = bg_probe.size  # 1344x756
    src_rgb = np.array(Image.open(SRC).convert("RGB").resize((w, h), Image.Resampling.LANCZOS))
    print(f"Working canvas: {w}x{h}")

    names = [
        "01_bg_clean.png",
        "02_bg_depth.png",
        "03_fx_ribbons_back.png",
        "04_hair_back.png",
        "05_body_torso.png",
        "06_skirt_flow.png",
        "07_arm_reaching.png",
        "08_head_open.png",
        "09_head_sclera.png",
        "10_eyes_iris.png",
        "11_head_blink_half.png",
        "12_head_blink_closed.png",
        "12b_head_yearning_call.png",
        "12c_head_fading_resolve.png",
        "13_hair_front.png",
        "14_fg_ribbons_front.png",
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

    # Lock contour across all head variants
    head_layers = [
        "08_head_open.png", "09_head_sclera.png", "11_head_blink_half.png",
        "12_head_blink_closed.png", "12b_head_yearning_call.png", "12c_head_fading_resolve.png",
    ]
    base_a = imgs["08_head_open.png"][:, :, 3]
    for fn in head_layers[1:]:
        imgs[fn][:, :, 3] = np.minimum(imgs[fn][:, :, 3], base_a)

    # Check neck overlap
    hys, _ = np.where(base_a > 128)
    tys, _ = np.where(imgs["05_body_torso.png"][:, :, 3] > 128)
    print(f"Head bottom y={hys.max()}, Torso top y={tys.min()} -> overlap={hys.max() - tys.min()}px")

    # Gentle Reinhard harmonization
    stack = [
        "01_bg_clean.png", "03_fx_ribbons_back.png", "04_hair_back.png",
        "05_body_torso.png", "06_skirt_flow.png", "08_head_open.png",
        "13_hair_front.png", "07_arm_reaching.png", "14_fg_ribbons_front.png",
    ]
    alphas = [np.full((h, w), 255, np.uint8) if fn == "01_bg_clean.png" else imgs[fn][:, :, 3] for fn in stack]
    for i, fn in enumerate(stack):
        m = np.array(alphas[i] > 235)
        for j in range(i + 1, len(stack)):
            m &= alphas[j] < 16
        if fn == "01_bg_clean.png":
            g, b = fit_reinhard_affine(imgs[fn], src_rgb, m, (0.90, 1.12), (-14, 16))
            imgs[fn] = apply_affine(imgs[fn], g, b, 0.45)
        elif fn == "08_head_open.png":
            g, b = fit_reinhard_affine(imgs[fn][:, :, :3], src_rgb, m, (0.92, 1.10), (-10, 12))
            for hfn in head_layers + ["10_eyes_iris.png"]:
                imgs[hfn][:, :, :3] = apply_affine(imgs[hfn][:, :, :3], g, b, 0.50)
        elif fn in ("03_fx_ribbons_back.png", "14_fg_ribbons_front.png"):
            g, b = fit_reinhard_affine(imgs[fn][:, :, :3], src_rgb, m, (0.90, 1.10), (-12, 14))
            imgs[fn][:, :, :3] = apply_affine(imgs[fn][:, :, :3], g, b, 0.40)
        else:
            g, b = fit_reinhard_affine(imgs[fn][:, :, :3], src_rgb, m, (0.90, 1.10), (-12, 12))
            imgs[fn][:, :, :3] = apply_affine(imgs[fn][:, :, :3], g, b, 0.38)

    eye_mask, eye_info = build_eye_mask(imgs["08_head_open.png"], imgs["09_head_sclera.png"], imgs["10_eyes_iris.png"])
    imgs["02_bg_depth.png"] = np.clip(np.round(gaussian_filter(imgs["02_bg_depth.png"].astype(np.float32), sigma=10.0)), 0, 255).astype(np.uint8)

    for fn, arr in imgs.items():
        if fn == "01_bg_clean.png":
            Image.fromarray(arr, mode="RGB").save(OUT / fn, optimize=True)
        elif fn == "02_bg_depth.png":
            Image.fromarray(arr, mode="L").save(OUT / fn, optimize=True)
        else:
            Image.fromarray(qb.decontaminate_rgb(arr, iterations=8), mode="RGBA").save(OUT / fn, optimize=True)
    Image.fromarray(eye_mask, mode="L").save(OUT / "eye_mask.png", optimize=True)

    # Build BOTH dual-DoF atlases (cherry petals + mana-drain energy sparks)
    qb.cmd_build_atlases(RAW / "15_fx_petals_sheet.png", OUT, cols=4, rows=2, cell_size=256)
    qb.cmd_build_atlases(RAW / "15b_fx_energy_sparks_sheet.png", OUT, cols=4, rows=2, cell_size=256)

    # Debug overlays & expression strip
    ex0, ey0, ex1, ey1 = 610, 155, 760, 255
    ov = imgs["08_head_open.png"][ey0:ey1, ex0:ex1, :3].astype(np.float32).copy()
    em = eye_mask[ey0:ey1, ex0:ex1].astype(np.float32) / 255.0
    ov[:, :, 1] = np.clip(ov[:, :, 1] * (1 - em * 0.45) + 255 * em * 0.45, 0, 255)
    ov[:, :, 0] = np.clip(ov[:, :, 0] * (1 - em * 0.25), 0, 255)
    Image.fromarray(ov.astype(np.uint8)).resize((600, 400), Image.NEAREST).save(DBG / "eye_mask_overlay.png")

    # Expressions strip: open | yearning_call | fading_resolve | blink_closed
    fx0, fy0, fx1, fy1 = 600, 145, 760, 265
    strip = Image.new("RGB", (4 * (fx1 - fx0), fy1 - fy0), (245, 245, 245))
    for i, fn in enumerate(["08_head_open.png", "12b_head_yearning_call.png", "12c_head_fading_resolve.png", "12_head_blink_closed.png"]):
        a_arr = imgs[fn][fy0:fy1, fx0:fx1]
        a = a_arr[:, :, 3:4].astype(np.float32) / 255.0
        out_p = np.clip(a_arr[:, :, :3].astype(np.float32) * a + 245.0 * (1 - a), 0, 255).astype(np.uint8)
        strip.paste(Image.fromarray(out_p), (i * (fx1 - fx0), 0))
    strip.resize((1280, 240), Image.LANCZOS).save(DBG / "expressions_strip.png")

    (DBG / "prep_meta.json").write_text(json.dumps({"canvas": [w, h], "eye_info": eye_info}, indent=2, ensure_ascii=False), encoding="utf-8")
    print("Eye info:", json.dumps(eye_info, ensure_ascii=False))
    qb.cmd_eye_measure([
        OUT / "08_head_open.png",
        OUT / "09_head_sclera.png",
        OUT / "10_eyes_iris.png",
        OUT / "11_head_blink_half.png",
        OUT / "12_head_blink_closed.png",
        OUT / "eye_mask.png",
    ])


if __name__ == "__main__":
    main()
