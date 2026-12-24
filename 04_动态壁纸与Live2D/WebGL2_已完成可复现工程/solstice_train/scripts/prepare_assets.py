"""Phase 2 asset preparation, surgical fixes, tonal harmonization, tilted-axis eye calibration & dual-form alignment for solstice_train."""

from __future__ import annotations

import json
import sys
import zipfile
from pathlib import Path

import cv2
import numpy as np
from PIL import Image, ImageDraw
from scipy.ndimage import gaussian_filter, label

PROJECT_DIR = Path(r"<WALLPAPER_WORKSPACE>\projects\solstice_train")
RAW_DIR = PROJECT_DIR / "raw_layers"
SRC_DIR = PROJECT_DIR / "source"
OUT_DIR = PROJECT_DIR / "wallpaper" / "assets"
KF_DIR = PROJECT_DIR / "review" / "keyframes"

REF_A1 = SRC_DIR / "暮光雪国列车中的猫耳少女.png"
REF_A2 = SRC_DIR / "红彼岸花下的幽夜猫姬.png"

TARGET_W, TARGET_H = 1672, 941

SKILL_SCRIPTS = Path(r"<WALLPAPER_WORKSPACE>\.agents\skills\anime-25d-wallpaper\scripts")
sys.path.insert(0, str(SKILL_SCRIPTS))
from qc_and_bleed import decontaminate_rgb, _lash_y_centroid  # noqa: E402

ALL_ZIPS = [
    "solstice_b1_a1_scene.zip",
    "solstice_b2_a1_head.zip",
    "solstice_b3_a2_scene.zip",
    "solstice_b4_a2_head.zip",
]

A1_STACK = [
    "a1_01_bg_outside.png",
    "a1_03_bg_cabin.png",
    "a1_04_handstraps.png",
    "a1_05_sill_lily_umbrella.png",
    "a1_06_tail_back.png",
    "a1_07_hair_back.png",
    "a1_08_body_torso.png",
    "a1_11_cat_ears_ahoge.png",
    "a1_12_head_open.png",
    "a1_09_arm_hand_chin.png",
    "a1_17_hair_side_left.png",
    "a1_18_hair_side_right.png",
    "a1_19_hair_bangs.png",
    "a1_20_hairpin_star.png",
]

# NOTE: a2_04_handstraps is intentionally placed ABOVE a2_05_lycoris_canopy
# so the silver triangular handstraps pop cleanly in front of the dark hanging spider lilies.
A2_STACK = [
    "a2_01_bg_outside.png",
    "a2_03_bg_cabin.png",
    "a2_05_lycoris_canopy.png",
    "a2_04_handstraps.png",
    "a2_06_tail_back.png",
    "a2_10_halo_crimson.png",
    "a2_07_hair_back.png",
    "a2_08_body_torso.png",
    "a2_12_cat_ears_ahoge.png",
    "a2_13_head_open.png",
    "a2_09_arm_hand_chin.png",
    "a2_19_hair_side_left.png",
    "a2_20_hair_side_right.png",
    "a2_21_hair_bangs.png",
    "a2_22_hairpin_star.png",
]


def unpack_zips() -> None:
    RAW_DIR.mkdir(parents=True, exist_ok=True)
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    KF_DIR.mkdir(parents=True, exist_ok=True)
    for zname in ALL_ZIPS:
        zp = RAW_DIR / zname
        if not zp.exists():
            raise FileNotFoundError(f"Missing raw zip: {zp}")
        with zipfile.ZipFile(zp, "r") as zf:
            for member in zf.infolist():
                base = Path(member.filename).name
                if not base:
                    continue
                (RAW_DIR / base).write_bytes(zf.read(member.filename))
        print(f"[UNZIP] {zname}")


def load_rgba(path: Path) -> np.ndarray:
    im = Image.open(path).convert("RGBA")
    if im.size != (TARGET_W, TARGET_H):
        im = im.resize((TARGET_W, TARGET_H), Image.Resampling.LANCZOS)
    return np.array(im, dtype=np.uint8)


def load_rgb(path: Path) -> np.ndarray:
    im = Image.open(path).convert("RGB")
    if im.size != (TARGET_W, TARGET_H):
        im = im.resize((TARGET_W, TARGET_H), Image.Resampling.LANCZOS)
    return np.array(im, dtype=np.uint8)


def save_rgba(arr: np.ndarray, path: Path) -> None:
    Image.fromarray(arr, mode="RGBA").save(path, optimize=True)


def fit_affine_tone(src_pix: np.ndarray, ref_pix: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    gains = np.ones(3, dtype=np.float32)
    biases = np.zeros(3, dtype=np.float32)
    luma_s = 0.299 * src_pix[:, 0] + 0.587 * src_pix[:, 1] + 0.114 * src_pix[:, 2]
    luma_r = 0.299 * ref_pix[:, 0] + 0.587 * ref_pix[:, 1] + 0.114 * ref_pix[:, 2]
    med_shift = float(np.median(luma_r - luma_s))
    inlier = np.abs((luma_r - luma_s) - med_shift) <= 38.0
    if inlier.sum() > 200:
        s_in, r_in = src_pix[inlier], ref_pix[inlier]
    else:
        s_in, r_in = src_pix, ref_pix

    for ch in range(3):
        s, r = s_in[:, ch], r_in[:, ch]
        s_std, r_std = float(np.std(s)), float(np.std(r))
        g = (r_std / max(s_std, 12.0)) if s_std > 12.0 else 1.0
        g = float(np.clip(0.55 * g + 0.45, 0.76, 1.14))
        b = float(np.clip(float(np.mean(r)) - g * float(np.mean(s)), -85.0, 85.0))
        gains[ch] = g
        biases[ch] = b
    return gains, biases


def apply_affine_tone(arr: np.ndarray, gains: np.ndarray, biases: np.ndarray) -> np.ndarray:
    out = arr.copy()
    mapped = out[:, :, :3].astype(np.float32) * gains[None, None, :] + biases[None, None, :]
    out[:, :, :3] = np.clip(np.round(mapped), 0, 255).astype(np.uint8)
    return out


def alpha_over(dst: np.ndarray, src: np.ndarray) -> np.ndarray:
    sa = src[:, :, 3:4].astype(np.float32) / 255.0
    return dst * (1.0 - sa) + src[:, :, :3].astype(np.float32) * sa


def compute_composite_mae(bg_rgb: np.ndarray, layers: dict[str, np.ndarray], stack: list[str], ref_rgb: np.ndarray) -> tuple[float, float]:
    comp = bg_rgb.astype(np.float32)
    for k in stack[1:]:
        comp = alpha_over(comp, layers[k])
    diff = np.abs(comp - ref_rgb.astype(np.float32))
    return float(diff.mean()), float(diff[180:460, 800:1120].mean())


def rebuild_a1_tail_from_source(ref_a1: np.ndarray, raw_a2_tail: np.ndarray) -> np.ndarray:
    """Surgical Fix #1: Reconstruct A1 fluffy tail using A2's low silhouette + A1 source fur RGB so clear umbrella is uncovered."""
    base_a = raw_a2_tail[:, :, 3].copy()
    # Slight dilation + soft feather so the fluffy rim is preserved without eating into the umbrella above
    kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (11, 11))
    dil = cv2.dilate(base_a, kernel, iterations=1)
    soft_a = gaussian_filter(dil.astype(np.float32), sigma=1.6)
    # Clamp strictly below y=748 so upper clear umbrella is never covered
    y_idx = np.arange(TARGET_H)[:, None]
    y_gate = np.clip((y_idx - 746.0) / 14.0, 0.0, 1.0)
    soft_a *= y_gate

    # Build RGB directly from A1 source CG inside the tail mask
    rgb = ref_a1.copy().astype(np.float32)

    # Extend hidden left root underneath a1_07_hair_back (x=1195..1270, y=800..941)
    # using median row color from x=1265..1295 so tail sway never reveals a seam
    a_out = soft_a.copy()
    for y in range(795, TARGET_H):
        row_a = soft_a[y, 1255:1305]
        if row_a.max() < 30:
            continue
        first_solid = int(np.argmax(row_a > 120)) + 1255 if np.any(row_a > 120) else 1270
        sample_x0 = min(TARGET_W - 10, first_solid)
        sample_x1 = min(TARGET_W, sample_x0 + 22)
        col_fill = np.median(rgb[y, sample_x0:sample_x1], axis=0)
        ext_x0 = max(0, first_solid - 60)
        for x in range(ext_x0, first_solid):
            t = (x - ext_x0) / max(1.0, float(first_solid - ext_x0))
            fade = float(t * t * (3.0 - 2.0 * t)) * float(np.clip(row_a.max() / 255.0, 0.0, 1.0))
            if fade > a_out[y, x] / 255.0:
                a_out[y, x] = fade * 255.0
                rgb[y, x] = col_fill

    out = np.zeros((TARGET_H, TARGET_W, 4), dtype=np.uint8)
    out[:, :, :3] = np.clip(np.round(rgb), 0, 255).astype(np.uint8)
    out[:, :, 3] = np.clip(np.round(a_out), 0, 255).astype(np.uint8)
    # Clean stray dust above y=746
    out[:746, :, 3] = 0
    ys, xs = np.where(out[:, :, 3] > 16)
    print(f"[FIX:A1_TAIL] Rebuilt from A2 silhouette + A1 source RGB: bbox=({xs.min()},{ys.min()})..({xs.max()},{ys.max()})")
    return out


def trim_a1_chin_stub(a1_layers: dict[str, np.ndarray], a1_jaw_keys: list[str], a2_head_open: np.ndarray) -> None:
    """Surgical Fix #2: Remove A1's triangular pink neck stub (y=410..437) using A2's clean jawline silhouette."""
    ref_a2 = a2_head_open[:, :, 3].copy()
    # A1->A2 head shift is (+1.04, +2.13) px, so shift A2 alpha back by (-1, -2) to sit on A1 chin
    M = np.float32([[1, 0, -1.0], [0, 1, -2.0]])
    a2_shifted = cv2.warpAffine(ref_a2, M, (TARGET_W, TARGET_H), flags=cv2.INTER_LINEAR, borderValue=0)
    # Slightly dilate by 2px so we preserve A1's natural soft jawline anti-aliasing
    a2_clean = cv2.dilate(a2_shifted, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (5, 5)), iterations=1)
    a2_clean = gaussian_filter(a2_clean.astype(np.float32), sigma=0.8)

    y_cut = 392
    for k in a1_jaw_keys:
        a = a1_layers[k][:, :, 3].astype(np.float32)
        trimmed = np.minimum(a[y_cut:, :], a2_clean[y_cut:, :])
        # Blend smoothly across y=392..398
        ramp = np.clip((np.arange(y_cut, TARGET_H) - y_cut) / 6.0, 0.0, 1.0)[:, None]
        a[y_cut:, :] = a[y_cut:, :] * (1.0 - ramp) + trimmed * ramp
        a1_layers[k][:, :, 3] = np.clip(np.round(a), 0, 255).astype(np.uint8)

    # Intersect across all 4 A1 head states below y=375
    shared_a = np.minimum.reduce([a1_layers[k][:, :, 3] for k in a1_jaw_keys])
    for k in a1_jaw_keys:
        a_out = a1_layers[k][:, :, 3].copy()
        a_out[375:, :] = np.minimum(a_out[375:, :], shared_a[375:, :])
        a1_layers[k][:, :, 3] = a_out
    ys, xs = np.where(a1_layers[a1_jaw_keys[0]][:, :, 3] > 128)
    print(f"[FIX:A1_CHIN] Trimmed neck stub: A1 head y range now {ys.min()}..{ys.max()}")


def intersect_head_jaw(layers: dict[str, np.ndarray], jaw_keys: list[str], y_cut: int = 375) -> None:
    shared_a = np.minimum.reduce([layers[k][:, :, 3] for k in jaw_keys])
    for k in jaw_keys:
        a_out = layers[k][:, :, 3].copy()
        a_out[y_cut:, :] = np.minimum(a_out[y_cut:, :], shared_a[y_cut:, :])
        layers[k][:, :, 3] = a_out


def harmonize_form(
    label_name: str,
    stack: list[str],
    head_chain: list[str],
    head_master: str,
    ref_rgb: np.ndarray,
    override_layers: dict[str, np.ndarray] | None = None,
    mae_thresh: float = 6.0,
) -> dict[str, np.ndarray]:
    all_keys = list(dict.fromkeys(stack + head_chain))
    layers: dict[str, np.ndarray] = {}
    for k in all_keys:
        if override_layers and k in override_layers:
            layers[k] = override_layers[k].copy()
        elif k.endswith("bg_outside.png"):
            layers[k] = load_rgb(RAW_DIR / k)
        else:
            layers[k] = load_rgba(RAW_DIR / k)

    before_full, before_face = compute_composite_mae(layers[stack[0]], layers, stack, ref_rgb)
    print(f"\n=== [{label_name}] Tonal Harmonization (BEFORE: full MAE={before_full:.2f}, face MAE={before_face:.2f}) ===")

    vis_masks: dict[str, np.ndarray] = {}
    occluded = np.zeros((TARGET_H, TARGET_W), dtype=bool)
    for k in reversed(stack):
        arr = layers[k]
        if arr.shape[2] == 4:
            vis = (arr[:, :, 3] > 215) & (~occluded)
            occluded |= arr[:, :, 3] > 25
        else:
            vis = ~occluded
        vis_masks[k] = vis

    head_transform: tuple[np.ndarray, np.ndarray] | None = None
    ref_f = ref_rgb.astype(np.float32)

    for k in stack:
        arr = layers[k]
        vis = vis_masks[k]
        if vis.sum() < 400:
            continue
        lay_pix = arr[:, :, :3].astype(np.float32)[vis]
        ref_pix = ref_f[vis]
        mae = float(np.abs(lay_pix - ref_pix).mean())
        if k == head_master:
            if mae > mae_thresh:
                g, b = fit_affine_tone(lay_pix, ref_pix)
                new_mae = float(np.abs(np.clip(lay_pix * g[None, :] + b[None, :], 0, 255) - ref_pix).mean())
                if new_mae < mae - 0.8:
                    head_transform = (g, b)
                    print(f"  [FIT-HEAD] {k:28s} MAE {mae:5.2f} -> {new_mae:5.2f} gain={g.round(3).tolist()} bias={b.round(1).tolist()}")
                else:
                    print(f"  [KEEP    ] {k:28s} MAE {mae:5.2f}")
            else:
                print(f"  [OK-HEAD ] {k:28s} MAE {mae:5.2f}")
        elif k.endswith("bg_outside.png") or k.endswith("bg_cabin.png"):
            if mae > mae_thresh:
                g, b = fit_affine_tone(lay_pix, ref_pix)
                blend = 0.68
                g_c = blend * g + (1.0 - blend)
                b_c = blend * b
                new_mae = float(np.abs(np.clip(lay_pix * g_c[None, :] + b_c[None, :], 0, 255) - ref_pix).mean())
                if new_mae < mae - 0.8:
                    layers[k] = apply_affine_tone(arr, g_c, b_c)
                    print(f"  [FIT-ENV ] {k:28s} MAE {mae:5.2f} -> {new_mae:5.2f} gain={g_c.round(3).tolist()} bias={b_c.round(1).tolist()}")
                else:
                    print(f"  [KEEP-ENV] {k:28s} MAE {mae:5.2f}")
            else:
                print(f"  [OK-ENV  ] {k:28s} MAE {mae:5.2f}")
        elif k in ("a1_06_tail_back.png", "a2_05_lycoris_canopy.png", "a2_10_halo_crimson.png"):
            # Skip aggressive gain shifts on source-rebuilt tail, delicate crimson spider-lilies, or glowing halo
            print(f"  [PRESERVE] {k:28s} MAE {mae:5.2f}")
        elif mae > mae_thresh:
            g, b = fit_affine_tone(lay_pix, ref_pix)
            # Slightly conservative blend on small props/hairpins so highlights stay crisp
            blend = 0.72 if ("hairpin" in k or "handstraps" in k or "lily" in k) else 0.90
            g_c = blend * g + (1.0 - blend)
            b_c = blend * b
            new_mae = float(np.abs(np.clip(lay_pix * g_c[None, :] + b_c[None, :], 0, 255) - ref_pix).mean())
            if new_mae < mae - 1.0:
                layers[k] = apply_affine_tone(arr, g_c, b_c)
                print(f"  [FIT     ] {k:28s} MAE {mae:5.2f} -> {new_mae:5.2f} gain={g_c.round(3).tolist()} bias={b_c.round(1).tolist()}")
            else:
                print(f"  [KEEP    ] {k:28s} MAE {mae:5.2f}")
        else:
            print(f"  [OK      ] {k:28s} MAE {mae:5.2f}")

    if head_transform is not None:
        g, b = head_transform
        for hk in head_chain:
            layers[hk] = apply_affine_tone(layers[hk], g, b)
        print(f"  [LOCKED  ] Applied shared head transform to all {len(head_chain)} head/eye layers.")

    after_full, after_face = compute_composite_mae(layers[stack[0]], layers, stack, ref_rgb)
    print(f"=== [{label_name}] Tonal Harmonization (AFTER : full MAE={after_full:.2f}, face MAE={after_face:.2f}) ===")
    return layers


def compute_iris_centers(iris: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    ia = iris[:, :, 3] > 30
    ys, xs = np.where(ia)
    if len(xs) == 0:
        raise RuntimeError("Iris layer has no visible pixels!")
    x_mid = int(round((int(xs.min()) + int(xs.max())) * 0.5))
    ly, lx = np.where(ia[:, :x_mid])
    ry, rx = np.where(ia[:, x_mid:])
    if len(lx) == 0 or len(rx) == 0:
        raise RuntimeError("Failed to split left/right irises!")
    L = np.array([float(lx.mean()), float(ly.mean())], dtype=np.float64)
    R = np.array([float(x_mid + rx.mean()), float(ry.mean())], dtype=np.float64)
    return L, R


def build_tilted_eye_mask_and_metrics(
    label_name: str,
    head_open: np.ndarray,
    head_sclera: np.ndarray,
    iris: np.ndarray,
    head_half: np.ndarray,
    head_closed: np.ndarray,
    out_mask_path: Path,
    dark_scene: bool = False,
) -> tuple[np.ndarray, dict]:
    """Build notch-free eye mask and measure optical-flow lash travel in tilted-eye horizontal space."""
    L, R = compute_iris_centers(iris)
    eye_mid = (L + R) * 0.5
    v = R - L
    theta_rad = float(np.arctan2(v[1], v[0]))
    tangent = np.array([np.cos(theta_rad), np.sin(theta_rad)], dtype=np.float64)
    normal = np.array([-np.sin(theta_rad), np.cos(theta_rad)], dtype=np.float64)  # downward perpendicular to eye line

    # Rotate whole local frame around eye_mid by theta_rad (OpenCV CCW=+deg, so negative theta rotates R down to horizontal)
    rot_angle_deg = float(np.degrees(theta_rad))
    M = cv2.getRotationMatrix2D((float(eye_mid[0]), float(eye_mid[1])), rot_angle_deg, 1.0)
    M_inv = cv2.invertAffineTransform(M)

    def warp_to_horiz(img: np.ndarray) -> np.ndarray:
        return cv2.warpAffine(img, M, (TARGET_W, TARGET_H), flags=cv2.INTER_LINEAR, borderValue=0)

    r_open = warp_to_horiz(head_open)
    r_sclera = warp_to_horiz(head_sclera)
    r_iris = warp_to_horiz(iris)
    r_half = warp_to_horiz(head_half)
    r_closed = warp_to_horiz(head_closed)

    rgb_open = r_open[:, :, :3].astype(np.float32)
    rgb_scl = r_sclera[:, :, :3].astype(np.float32)
    luma_scl = 0.299 * rgb_scl[:, :, 0] + 0.587 * rgb_scl[:, :, 1] + 0.114 * rgb_scl[:, :, 2]
    diff = np.max(np.abs(rgb_open - rgb_scl), axis=2)

    ia = r_iris[:, :, 3] > 30
    ys, xs = np.where(ia)
    x_mid_h = int(round((int(xs.min()) + int(xs.max())) * 0.5))

    mask_h = np.zeros((TARGET_H, TARGET_W), dtype=np.float32)
    per_eye = []
    d1_list, d2_list = [], []
    all_x0, all_y0, all_x1, all_y1 = TARGET_W, TARGET_H, 0, 0

    for side, x_lo, x_hi in [("left", int(xs.min()) - 38, x_mid_h - 6), ("right", x_mid_h + 6, int(xs.max()) + 38)]:
        sub_ia = ia[:, max(0, x_lo) : min(TARGET_W, x_hi)]
        sy, sx = np.where(sub_ia)
        if not len(sx):
            continue
        ix0, ix1 = max(0, x_lo) + int(sx.min()), max(0, x_lo) + int(sx.max())
        iy0, iy1 = int(sy.min()), int(sy.max())
        rx0, rx1 = max(0, ix0 - 30), min(TARGET_W, ix1 + 30)
        ry0, ry1 = max(0, iy0 - 20), min(TARGET_H, iy1 + 18)

        roi_luma = luma_scl[ry0:ry1, rx0:rx1]
        roi_diff = diff[ry0:ry1, rx0:rx1]
        roi_alpha = r_sclera[ry0:ry1, rx0:rx1, 3]
        h_roi, w_roi = roi_luma.shape
        valid = roi_alpha > 180

        hole = (roi_diff > 14.0) & valid
        roi_rb = rgb_scl[ry0:ry1, rx0:rx1, 0] - rgb_scl[ry0:ry1, rx0:rx1, 2]
        if hole.sum() > 150:
            sclera_med = float(np.percentile(roi_luma[hole], 55))
            sclera_rb_med = float(np.median(roi_rb[hole]))
        else:
            sclera_med = float(np.percentile(roi_luma[valid], 82)) if np.any(valid) else 220.0
            sclera_rb_med = 0.0

        lash_thr = sclera_med * (0.64 if dark_scene else 0.72)
        chroma_ok = roi_rb <= sclera_rb_med + (18.0 if dark_scene else 14.0)
        bright_sclera = (roi_luma >= sclera_med * 0.88) & chroma_ok & valid
        iris_zone = (roi_diff > 12.0) & (roi_luma >= lash_thr) & valid
        candidate = (bright_sclera | iris_zone).astype(np.uint8)

        rel_iy0, rel_iy1 = iy0 - ry0, iy1 - ry0
        rel_ix0, rel_ix1 = ix0 - rx0, ix1 - rx0
        mid_iris_y = int(round((rel_iy0 + rel_iy1) * 0.5))

        yy, xx = np.mgrid[0:h_roi, 0:w_roi]
        ecx, ecy = (rel_ix0 + rel_ix1) * 0.5, (rel_iy0 + rel_iy1) * 0.5 + 1.0
        erx, ery = (rel_ix1 - rel_ix0) * 0.5 + 15.0, (rel_iy1 - rel_iy0) * 0.5 + 2.5
        anat_ellipse = (((xx - ecx) / max(erx, 1.0)) ** 2 + ((yy - ecy) / max(ery, 1.0)) ** 2) <= 1.0

        lower_wall = np.zeros_like(candidate)
        for cx in range(w_roi):
            col_l = roi_luma[:, cx]
            upper_dark = np.where((np.arange(h_roi) < max(mid_iris_y - 3, rel_iy0 + 11)) & (col_l < lash_thr))[0]
            if len(upper_dark):
                top_y = int(upper_dark.max()) + 1
            else:
                diff_col = np.where(roi_diff[:, cx] > 12.0)[0]
                top_y = int(diff_col.min()) if len(diff_col) else h_roi
            bot_dark = np.where((np.arange(h_roi) > max(top_y + 6, mid_iris_y + 6)) & (col_l < sclera_med * 0.78))[0]
            cand_col = np.where(candidate[:, cx] > 0)[0]
            if len(bot_dark):
                bot_y = int(bot_dark.min())
            elif len(cand_col):
                bot_y = int(cand_col.max()) + 1
            else:
                bot_y = min(h_roi - 1, rel_iy1 + 1)
            bot_y = min(bot_y, rel_iy1 + 2)
            if bot_y > top_y + 2:
                lower_wall[top_y:bot_y, cx] = 1

        allowed = ((candidate > 0) & (lower_wall > 0) & anat_ellipse).astype(np.uint8)
        seed_x, seed_y = int((ix0 + ix1) * 0.5) - rx0, int((iy0 + iy1) * 0.5) - ry0
        _, labels_cc = cv2.connectedComponents(allowed, connectivity=4)
        seed_label = int(labels_cc[seed_y, seed_x])
        if seed_label == 0:
            patch = labels_cc[max(0, seed_y - 8) : seed_y + 9, max(0, seed_x - 8) : seed_x + 9]
            vals, counts = np.unique(patch, return_counts=True)
            nz = vals > 0
            if np.any(nz):
                seed_label = int(vals[nz][np.argmax(counts[nz])])

        eye_comp = (labels_cc == seed_label).astype(np.uint8) if seed_label > 0 else ((roi_diff > 14.0) & valid & anat_ellipse).astype(np.uint8)
        eye_comp = cv2.morphologyEx(eye_comp, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (7, 5)))
        shifted_down = np.roll(eye_comp, 1, axis=0)
        shifted_down[0, :] = 0
        eye_comp = eye_comp & shifted_down

        eye_soft = gaussian_filter(eye_comp.astype(np.float32), sigma=0.75)
        dark_lash_gate = np.clip((roi_luma - lash_thr * 0.85) / max(lash_thr * 0.22, 12.0), 0.0, 1.0)
        eye_soft = np.clip(eye_soft * dark_lash_gate, 0.0, 1.0)
        mask_h[ry0:ry1, rx0:rx1] = np.maximum(mask_h[ry0:ry1, rx0:rx1], eye_soft)

        my, mx = np.where(eye_comp > 0)
        mx0, my0, mx1, my1 = rx0 + int(mx.min()), ry0 + int(my.min()), rx0 + int(mx.max()), ry0 + int(my.max())
        all_x0, all_y0 = min(all_x0, mx0), min(all_y0, my0)
        all_x1, all_y1 = max(all_x1, mx1), max(all_y1, my1)
        mw, mh = mx1 - mx0 + 1, my1 - my0 + 1

        # Measure upper-eyelash travel vertically in horizontal eye space (= along eye normal N in canvas space!)
        lx0, lx1 = max(0, mx0 - 12), min(TARGET_W, mx1 + 12)
        ly0, ly1 = max(0, my0 - max(8, int(round(mh * 0.45)))), min(TARGET_H, my1 + max(4, int(round(mh * 0.14))) + 1)
        open_sub = r_open[ly0:ly1, lx0:lx1, :3].astype(np.float32)
        scl_sub = r_sclera[ly0:ly1, lx0:lx1, :3].astype(np.float32)
        half_sub = r_half[ly0:ly1, lx0:lx1, :3].astype(np.float32)
        closed_sub = r_closed[ly0:ly1, lx0:lx1, :3].astype(np.float32)
        a_ok = (r_open[ly0:ly1, lx0:lx1, 3] > 180) & (r_half[ly0:ly1, lx0:lx1, 3] > 180) & (r_closed[ly0:ly1, lx0:lx1, 3] > 180)

        y_open = _lash_y_centroid(scl_sub, np.linalg.norm(scl_sub - closed_sub, axis=2), a_ok, ly0, mh)
        y_half = _lash_y_centroid(half_sub, np.linalg.norm(half_sub - open_sub, axis=2), a_ok, ly0, mh)
        y_closed = _lash_y_centroid(closed_sub, np.linalg.norm(closed_sub - open_sub, axis=2), a_ok, ly0, mh)
        d1 = float(y_half - y_open)
        d2 = float(y_closed - y_half)
        d1_list.append(d1)
        d2_list.append(d2)
        per_eye.append({
            "side": side,
            "irisCenter": [round(float((L if side == "left" else R)[0]), 2), round(float((L if side == "left" else R)[1]), 2)],
            "d1": round(d1, 2),
            "d2": round(d2, 2),
            "maskPx": int((eye_comp > 0).sum()),
            "horizMaskBox": [mx0, my0, mx1, my1],
        })
        print(f"  [EYE_MASK:{label_name}:{side}] px={(eye_comp > 0).sum()} sclera_med={sclera_med:.1f} d1={d1:.2f} d2={d2:.2f}")

    # Rotate horizontal eye mask back to original canvas coordinates
    mask_canvas = cv2.warpAffine(mask_h, M_inv, (TARGET_W, TARGET_H), flags=cv2.INTER_LINEAR, borderValue=0)
    mask_canvas = np.clip(mask_canvas, 0.0, 1.0)
    Image.fromarray(np.clip(np.round(mask_canvas * 255.0), 0, 255).astype(np.uint8), mode="L").save(out_mask_path, optimize=True)

    shift1 = float(np.clip(np.mean(d1_list), 5.0, 26.0))
    shift2 = float(np.clip(np.mean(d2_list), 5.0, 28.0))
    # Signed projections relative to eye_mid in horizontal rotated space
    mid_x_h, mid_y_h = float(eye_mid[0]), float(eye_mid[1])
    metrics = {
        "eyeMid": [round(mid_x_h, 2), round(mid_y_h, 2)],
        "thetaRad": round(theta_rad, 5),
        "thetaDeg": round(float(np.degrees(theta_rad)), 2),
        "eyeTangent": [round(float(tangent[0]), 5), round(float(tangent[1]), 5)],
        "eyeNormal": [round(float(normal[0]), 5), round(float(normal[1]), 5)],
        "roiHalfW": round(max(abs(all_x1 - mid_x_h), abs(mid_x_h - all_x0)) + 24.0, 2),
        "roiHalfH": round(max(abs(all_y1 - mid_y_h), abs(mid_y_h - all_y0)) + 22.0, 2),
        "lidN0": round((all_y0 - mid_y_h) - 20.0, 2),
        "lidN1": round((all_y0 - mid_y_h) - 4.0, 2),
        "lidN2": round((all_y1 - mid_y_h) + 2.0, 2),
        "lidN3": round((all_y1 - mid_y_h) + 18.0, 2),
        "shift1Px": round(shift1, 2),
        "shift2Px": round(shift2, 2),
        "eyes": per_eye,
    }
    print(f"[TILTED_EYE:{label_name}] mid={metrics['eyeMid']} theta={metrics['thetaDeg']}deg normal={metrics['eyeNormal']} shift1={shift1:.2f}px shift2={shift2:.2f}px")
    return mask_canvas, metrics


def harmonize_iris(head_open: np.ndarray, iris_in: np.ndarray, eye_mask: np.ndarray, label_name: str) -> np.ndarray:
    iris = iris_in.astype(np.float32)
    core = (iris[:, :, 3] > 220) & (eye_mask > 0.65)
    if np.any(core):
        mean_open = head_open[:, :, :3].astype(np.float32)[core].mean(axis=0)
        mean_iris = iris[:, :, :3][core].mean(axis=0)
        delta = np.clip(mean_open - mean_iris, -14.0, 14.0)
        w = np.clip(iris[:, :, 3:4] / 255.0, 0.0, 1.0)
        iris[:, :, :3] = np.clip(iris[:, :, :3] + delta[None, None, :] * w, 0.0, 255.0)
        print(f"  [IRIS:{label_name}] harmonized RGB delta={delta.round(1).tolist()}")
    return np.clip(np.round(iris), 0, 255).astype(np.uint8)


def build_atlases(sheet_path: Path, out_dir: Path, cols: int = 4, rows: int = 2, cell_size: int = 256) -> None:
    arr = np.array(Image.open(sheet_path).convert("RGBA"), dtype=np.uint8)
    sh, sw = arr.shape[:2]
    cw, ch = sw // cols, sh // rows
    atlas_mid = np.zeros((cell_size * rows, cell_size * cols, 4), dtype=np.uint8)
    atlas_bokeh = np.zeros((cell_size * rows, cell_size * cols, 4), dtype=np.uint8)

    def bake(crop: Image.Image, target_span: float, sigma: float, alpha_gain: float) -> np.ndarray:
        bw, bh = crop.size
        sc = min(target_span / bw, target_span / bh)
        nw, nh = max(1, int(round(bw * sc))), max(1, int(round(bh * sc)))
        res = np.array(crop.resize((nw, nh), Image.Resampling.LANCZOS), dtype=np.float32)
        buf = np.zeros((cell_size, cell_size, 4), dtype=np.float32)
        ox, oy = (cell_size - nw) // 2, (cell_size - nh) // 2
        a_raw = res[:, :, 3] / 255.0
        buf[oy : oy + nh, ox : ox + nw, :3] = res[:, :, :3] * a_raw[:, :, None]
        buf[oy : oy + nh, ox : ox + nw, 3] = a_raw
        blurred = gaussian_filter(buf, sigma=(sigma, sigma, 0.0)) if sigma > 0 else buf
        a_out = np.clip(blurred[:, :, 3] * alpha_gain, 0.0, 1.0)
        rgb_out = np.where(
            blurred[:, :, 3:4] > 1e-4,
            blurred[:, :, :3] / np.maximum(blurred[:, :, 3:4], 1e-4),
            245.0,
        )
        a_out[:4, :] = 0.0; a_out[-4:, :] = 0.0; a_out[:, :4] = 0.0; a_out[:, -4:] = 0.0
        cell = np.zeros((cell_size, cell_size, 4), dtype=np.uint8)
        cell[:, :, :3] = np.clip(np.round(rgb_out), 0, 255).astype(np.uint8)
        cell[:, :, 3] = np.clip(np.round(a_out * 255.0), 0, 255).astype(np.uint8)
        return cell

    for r in range(rows):
        for c in range(cols):
            sub = arr[r * ch : (r + 1) * ch, c * cw : (c + 1) * cw]
            ys, xs = np.where(sub[:, :, 3] > 6)
            if not len(xs):
                continue
            crop = Image.fromarray(sub[int(ys.min()) : int(ys.max()) + 1, int(xs.min()) : int(xs.max()) + 1], mode="RGBA")
            # Keep crisp mid particles (sigma=1.8 so snowflakes & spider-lily petals stay sharp and delicate)
            atlas_mid[r * cell_size : (r + 1) * cell_size, c * cell_size : (c + 1) * cell_size] = bake(crop, cell_size * 0.72, 1.8, 1.15)
            atlas_bokeh[r * cell_size : (r + 1) * cell_size, c * cell_size : (c + 1) * cell_size] = bake(crop, cell_size * 0.48, 13.0, 1.50)

    stem = sheet_path.stem.replace("_sheet", "")
    save_rgba(decontaminate_rgb(atlas_mid, iterations=6), out_dir / f"{stem}_atlas.png")
    save_rgba(decontaminate_rgb(atlas_bokeh, iterations=6), out_dir / f"{stem}_bokeh_atlas.png")
    print(f"[ATLAS] {stem}_atlas.png + {stem}_bokeh_atlas.png")


def tight_bbox(arr: np.ndarray, pad: int = 8) -> list[int]:
    ys, xs = np.where(arr[:, :, 3] > 6)
    if len(xs) == 0:
        return [0, 0, TARGET_W, TARGET_H]
    return [
        max(0, int(xs.min()) - pad),
        max(0, int(ys.min()) - pad),
        min(TARGET_W, int(xs.max()) + pad + 1),
        min(TARGET_H, int(ys.max()) + pad + 1),
    ]


def sub_bbox(arr: np.ndarray, x_lo: int, x_hi: int, pad: int = 8) -> list[int]:
    sub = arr[:, x_lo:x_hi, 3] > 6
    ys, xs = np.where(sub)
    if len(xs) == 0:
        return [x_lo, 0, x_hi, TARGET_H]
    return [
        max(0, x_lo + int(xs.min()) - pad),
        max(0, int(ys.min()) - pad),
        min(TARGET_W, x_lo + int(xs.max()) + pad + 1),
        min(TARGET_H, int(ys.max()) + pad + 1),
    ]


def build_verify_sheet(
    label_name: str,
    src_rgb: np.ndarray,
    layers_order: list[str],
    head_open_k: str,
    head_half_k: str,
    head_closed_k: str,
    eye_mask: np.ndarray,
    out_path: Path,
    head_vuln_k: str | None = None,
) -> None:
    def comp(head_name: str) -> Image.Image:
        c = Image.open(OUT_DIR / layers_order[0]).convert("RGBA")
        for fn in layers_order[1:]:
            use_fn = head_name if fn == head_open_k else fn
            c = Image.alpha_composite(c, Image.open(OUT_DIR / use_fn).convert("RGBA"))
        return c.convert("RGB")

    orig = Image.fromarray(src_rgb, mode="RGB")
    c_open = comp(head_open_k)
    c_half = comp(head_half_k)
    c_closed = comp(head_closed_k)

    fbox = (770, 175, 1130, 445)
    half_crop = np.array(c_half.crop(fbox))
    closed_crop = np.array(c_closed.crop(fbox))
    if head_vuln_k:
        vuln_crop = np.array(comp(head_vuln_k).crop(fbox))
        split = np.hstack([half_crop[:, :120], closed_crop[:, 120:240], vuln_crop[:, 240:]])
    else:
        split = np.hstack([half_crop[:, :180], closed_crop[:, 180:]])
    panel3 = Image.fromarray(split).resize((836, 470), Image.Resampling.LANCZOS)

    h_arr = np.array(c_open.crop(fbox)).astype(np.float32)
    m_crop = eye_mask[fbox[1]:fbox[3], fbox[0]:fbox[2]]
    overlay = h_arr.copy()
    overlay[:, :, 1] = np.clip(overlay[:, :, 1] * (1.0 - 0.58 * m_crop) + 255.0 * 0.58 * m_crop, 0, 255)
    overlay[:, :, 0] *= (1.0 - 0.35 * m_crop)
    overlay[:, :, 2] *= (1.0 - 0.35 * m_crop)
    panel4 = Image.fromarray(overlay.astype(np.uint8)).resize((836, 470), Image.Resampling.LANCZOS)

    sheet = Image.new("RGB", (836 * 2 + 8, 470 * 2 + 8), (22, 18, 28))
    sheet.paste(orig.resize((836, 470), Image.Resampling.LANCZOS), (0, 0))
    sheet.paste(c_open.resize((836, 470), Image.Resampling.LANCZOS), (844, 0))
    sheet.paste(panel3, (0, 478))
    sheet.paste(panel4, (844, 478))
    draw = ImageDraw.Draw(sheet)
    draw.text((8, 8), f"{label_name} SOURCE", fill=(255, 240, 170))
    draw.text((852, 8), f"{label_name} CLEANED COMPOSITE", fill=(170, 255, 190))
    draw.text((8, 486), "HALF / CLOSED" + (" / VULNERABLE" if head_vuln_k else ""), fill=(255, 220, 180))
    draw.text((852, 486), f"{label_name} TILTED EYE MASK", fill=(160, 255, 160))
    sheet.save(out_path, optimize=True)
    print(f"[VERIFY] Saved {out_path.name}")


def build_align_sheet(m1: dict, m2: dict, out_path: Path) -> dict:
    p1L = np.array(m1["eyes"][0]["irisCenter"], dtype=np.float64)
    p1R = np.array(m1["eyes"][1]["irisCenter"], dtype=np.float64)
    p2L = np.array(m2["eyes"][0]["irisCenter"], dtype=np.float64)
    p2R = np.array(m2["eyes"][1]["irisCenter"], dtype=np.float64)
    v1, v2 = p1R - p1L, p2R - p2L
    scale = float(np.linalg.norm(v2) / np.linalg.norm(v1))
    rot_rad = float(np.arctan2(v2[1], v2[0]) - np.arctan2(v1[1], v1[0]))
    c1, c2 = (p1L + p1R) * 0.5, (p2L + p2R) * 0.5

    def comp_full(order: list[str]) -> np.ndarray:
        c = Image.open(OUT_DIR / order[0]).convert("RGBA")
        for fn in order[1:]:
            c = Image.alpha_composite(c, Image.open(OUT_DIR / fn).convert("RGBA"))
        return np.array(c.convert("RGB"), dtype=np.uint8)

    im1 = comp_full(A1_STACK)
    im2 = comp_full(A2_STACK)
    M = cv2.getRotationMatrix2D((float(c1[0]), float(c1[1])), -np.degrees(rot_rad), scale)
    M[0, 2] += float(c2[0] - c1[0])
    M[1, 2] += float(c2[1] - c1[1])
    im1_w = cv2.warpAffine(im1, M, (TARGET_W, TARGET_H), flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)

    blend50 = np.clip(im1_w.astype(np.float32) * 0.5 + im2.astype(np.float32) * 0.5, 0, 255).astype(np.uint8)
    fbox = (720, 120, 1180, 480)
    dg = cv2.cvtColor(im1_w[fbox[1]:fbox[3], fbox[0]:fbox[2]], cv2.COLOR_RGB2GRAY)
    hg = cv2.cvtColor(im2[fbox[1]:fbox[3], fbox[0]:fbox[2]], cv2.COLOR_RGB2GRAY)
    anag = np.zeros((dg.shape[0], dg.shape[1], 3), dtype=np.uint8)
    anag[:, :, 0] = dg
    anag[:, :, 1] = hg
    anag[:, :, 2] = hg

    sheet = Image.new("RGB", (836 * 2 + 8, 470 * 2 + 8), (22, 18, 28))
    sheet.paste(Image.fromarray(blend50).resize((836, 470), Image.Resampling.LANCZOS), (0, 0))
    sheet.paste(Image.fromarray(blend50).crop(fbox).resize((836, 470), Image.Resampling.LANCZOS), (844, 0))
    sheet.paste(Image.fromarray(im1_w).crop(fbox).resize((836, 470), Image.Resampling.LANCZOS), (0, 478))
    sheet.paste(Image.fromarray(anag).resize((836, 470), Image.Resampling.LANCZOS), (844, 478))
    draw = ImageDraw.Draw(sheet)
    draw.text((8, 8), "A1 -> A2 50/50 ALIGNED FULL", fill=(255, 240, 170))
    draw.text((852, 8), "FACE ZOOM 50/50", fill=(255, 240, 170))
    draw.text((8, 486), "A1 WARPED FACE", fill=(180, 220, 255))
    draw.text((852, 486), "RED/CYAN ANAGLYPH FACE", fill=(255, 190, 210))
    sheet.save(out_path, optimize=True)

    align = {
        "scale": round(scale, 5),
        "rotRad": round(rot_rad, 5),
        "rotDeg": round(float(np.degrees(rot_rad)), 3),
        "a1Center": [round(float(c1[0]), 2), round(float(c1[1]), 2)],
        "a2Center": [round(float(c2[0]), 2), round(float(c2[1]), 2)],
    }
    print(f"[ALIGN] A1 -> A2 iris similarity: {align}")
    return align


def main() -> None:
    unpack_zips()

    ref_a1 = load_rgb(REF_A1)
    ref_a2 = load_rgb(REF_A2)
    raw_a2_tail = load_rgba(RAW_DIR / "a2_06_tail_back.png")

    # Surgical Fix #1: rebuild A1 tail from A2 low silhouette + A1 source fur RGB
    rebuilt_a1_tail = rebuild_a1_tail_from_source(ref_a1, raw_a2_tail)

    a1_head_chain = [
        "a1_12_head_open.png",
        "a1_13_head_sclera.png",
        "a1_14_eyes_iris.png",
        "a1_15_head_blink_half.png",
        "a1_16_head_blink_closed.png",
    ]
    a2_head_chain = [
        "a2_13_head_open.png",
        "a2_14_head_sclera.png",
        "a2_15_eyes_iris.png",
        "a2_16_head_blink_half.png",
        "a2_17_head_blink_closed.png",
        "a2_18_head_vulnerable.png",
    ]

    a1_layers = harmonize_form(
        "A1_TWILIGHT", A1_STACK, a1_head_chain, "a1_12_head_open.png", ref_a1,
        override_layers={"a1_06_tail_back.png": rebuilt_a1_tail},
        mae_thresh=6.0,
    )
    a2_layers = harmonize_form(
        "A2_ECLIPSE", A2_STACK, a2_head_chain, "a2_13_head_open.png", ref_a2,
        mae_thresh=6.0,
    )

    # Surgical Fix #2: trim A1 chin neck-stub & intersect jaw alpha across head states
    trim_a1_chin_stub(a1_layers, ["a1_12_head_open.png", "a1_13_head_sclera.png", "a1_15_head_blink_half.png", "a1_16_head_blink_closed.png"], a2_layers["a2_13_head_open.png"])
    intersect_head_jaw(a2_layers, ["a2_13_head_open.png", "a2_14_head_sclera.png", "a2_16_head_blink_half.png", "a2_17_head_blink_closed.png", "a2_18_head_vulnerable.png"], y_cut=375)

    # Surgical Fix #4: tilted-axis eye masks + optical-flow lash measurement
    print("\n=== Building Tilted-Axis Eye Masks & Measuring Blink Travel ===")
    a1_mask, a1_metrics = build_tilted_eye_mask_and_metrics(
        "A1", a1_layers["a1_12_head_open.png"], a1_layers["a1_13_head_sclera.png"],
        a1_layers["a1_14_eyes_iris.png"], a1_layers["a1_15_head_blink_half.png"],
        a1_layers["a1_16_head_blink_closed.png"], OUT_DIR / "a1_eye_mask.png", dark_scene=False,
    )
    a2_mask, a2_metrics = build_tilted_eye_mask_and_metrics(
        "A2", a2_layers["a2_13_head_open.png"], a2_layers["a2_14_head_sclera.png"],
        a2_layers["a2_15_eyes_iris.png"], a2_layers["a2_16_head_blink_half.png"],
        a2_layers["a2_17_head_blink_closed.png"], OUT_DIR / "a2_eye_mask.png", dark_scene=True,
    )

    a1_layers["a1_14_eyes_iris.png"] = harmonize_iris(a1_layers["a1_12_head_open.png"], a1_layers["a1_14_eyes_iris.png"], a1_mask, "A1")
    a2_layers["a2_15_eyes_iris.png"] = harmonize_iris(a2_layers["a2_13_head_open.png"], a2_layers["a2_15_eyes_iris.png"], a2_mask, "A2")

    # Save cleaned layers + RGB edge decontamination
    print("\n=== Saving Cleaned Assets to wallpaper/assets/ ===")
    bboxes: dict[str, list[int]] = {}
    for layers_dict in (a1_layers, a2_layers):
        for k, arr in layers_dict.items():
            if k.endswith("bg_outside.png"):
                Image.fromarray(arr, mode="RGB").save(OUT_DIR / k, optimize=True)
            else:
                iters = 10 if "lycoris" in k else 8
                cleaned = decontaminate_rgb(arr, iterations=iters)
                save_rgba(cleaned, OUT_DIR / k)
                bboxes[k] = tight_bbox(cleaned, pad=8)

    # Disjoint sub-bboxes for a1_05_sill_lily_umbrella.png
    a1_05_clean = np.array(Image.open(OUT_DIR / "a1_05_sill_lily_umbrella.png").convert("RGBA"))
    bboxes["a1_sill_lily"] = sub_bbox(a1_05_clean, 0, 900, pad=12)
    bboxes["a1_umbrella"] = sub_bbox(a1_05_clean, 900, TARGET_W, pad=12)
    print(f"[SUB_BBOX] a1_sill_lily={bboxes['a1_sill_lily']}  a1_umbrella={bboxes['a1_umbrella']}")

    # Smooth exterior depth maps
    for depth_fn in ("a1_02_bg_outside_depth.png", "a2_02_bg_outside_depth.png"):
        im = Image.open(RAW_DIR / depth_fn).convert("L")
        if im.size != (TARGET_W, TARGET_H):
            im = im.resize((TARGET_W, TARGET_H), Image.Resampling.LANCZOS)
        sm = gaussian_filter(np.array(im, dtype=np.float32), sigma=12.0)
        Image.fromarray(np.clip(np.round(sm), 0, 255).astype(np.uint8), mode="L").save(OUT_DIR / depth_fn, optimize=True)
        print(f"[DEPTH] {depth_fn} smoothed (sigma=12.0)")

    # Build Dual-DoF FX atlases
    build_atlases(RAW_DIR / "a1_10_fx_twilight_sheet.png", OUT_DIR)
    build_atlases(RAW_DIR / "a2_11_fx_eclipse_sheet.png", OUT_DIR)

    # Verification sheets
    print("\n=== Building Verification Sheets ===")
    build_verify_sheet("A1", ref_a1, A1_STACK, "a1_12_head_open.png", "a1_15_head_blink_half.png", "a1_16_head_blink_closed.png", a1_mask, KF_DIR / "prep_verify_a1.png")
    build_verify_sheet("A2", ref_a2, A2_STACK, "a2_13_head_open.png", "a2_16_head_blink_half.png", "a2_17_head_blink_closed.png", a2_mask, KF_DIR / "prep_verify_a2.png", head_vuln_k="a2_18_head_vulnerable.png")
    align = build_align_sheet(a1_metrics, a2_metrics, KF_DIR / "prep_verify_align.png")

    meta = {
        "align": align,
        "a1Eyes": a1_metrics,
        "a2Eyes": a2_metrics,
        "bboxes": bboxes,
    }
    meta_path = PROJECT_DIR / "scripts" / "measured_rig_meta.json"
    meta_path.write_text(json.dumps(meta, indent=2, ensure_ascii=False), encoding="utf-8")
    print(f"[META] Wrote {meta_path}")


if __name__ == "__main__":
    main()
