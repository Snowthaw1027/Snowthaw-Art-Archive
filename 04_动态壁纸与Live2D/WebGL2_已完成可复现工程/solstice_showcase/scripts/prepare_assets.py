"""Phase 2 asset unpacking, cleaning, C2 pinhole repair, tilted-axis eye calibration,
c2_05 shard reflection meta map, and dual-form iris registration for solstice_showcase.
"""

from __future__ import annotations

import json
import sys
import zipfile
from pathlib import Path

import cv2
import numpy as np
from PIL import Image, ImageDraw
from scipy.ndimage import binary_dilation, binary_erosion, binary_fill_holes, gaussian_filter, label

PROJECT_DIR = Path(r"<WALLPAPER_WORKSPACE>\projects\solstice_showcase")
RAW_DIR = PROJECT_DIR / "raw_layers"
SRC_DIR = PROJECT_DIR / "source"
OUT_DIR = PROJECT_DIR / "wallpaper" / "assets"
KF_DIR = PROJECT_DIR / "review" / "keyframes"
SCRIPTS_DIR = PROJECT_DIR / "scripts"

REF_C1 = SRC_DIR / "雪窗星铃与猫耳少女.png"
REF_C2 = SRC_DIR / "被抹除的原型草稿.png"

TARGET_W, TARGET_H = 1672, 941

SKILL_SCRIPTS = Path(r"<WALLPAPER_WORKSPACE>\.agents\skills\anime-25d-wallpaper\scripts")
sys.path.insert(0, str(SKILL_SCRIPTS))
from qc_and_bleed import decontaminate_rgb  # noqa: E402

ALL_ZIPS = [
    "solstice_b1_c1_scene.zip",
    "solstice_b2_c1_head.zip",
    "solstice_b3_c2_world.zip",
    "solstice_b4_c2_body.zip",
    "solstice_b5_c2_head.zip",
]

C1_STACK = [
    "c1_01_bg_clean.png",
    "c1_05_tail_back.png",
    "c1_06_hair_back.png",
    "c1_07_body_torso.png",
    "c1_08_cat_ears.png",
    "c1_09_head_open.png",
    "c1_14_hair_side_left.png",
    "c1_15_hair_side_right.png",
    "c1_16_hair_bangs.png",
    "c1_17_star_hairpins.png",
    "c1_04_cloche_specimen.png",
    "c1_03_pendant_lamp.png",
]

C2_STACK = [
    "c2_01_bg_clean.png",
    "c2_06_torn_drafts.png",
    "c2_07_tail_back.png",
    "c2_08_hair_back.png",
    "c2_09_body_torso.png",
    "c2_10_cat_ears.png",
    "c2_11_head_open.png",
    "c2_16_hair_side_left.png",
    "c2_17_hair_side_right.png",
    "c2_18_hair_bangs.png",
    "c2_19_star_hairpins.png",
    "c2_03_red_spider_lilies.png",
    "c2_04_shattered_cloche.png",
    "c2_05_sky_shards.png",
]

C1_HEAD_CHAIN = [
    "c1_09_head_open.png",
    "c1_10_head_sclera.png",
    "c1_11_eyes_iris.png",
    "c1_12_head_blink_half.png",
    "c1_13_head_blink_closed.png",
]

C2_HEAD_CHAIN = [
    "c2_11_head_open.png",
    "c2_12_head_sclera.png",
    "c2_13_eyes_iris.png",
    "c2_14_head_blink_half.png",
    "c2_15_head_blink_closed.png",
]

C1_SKIP_TONE = {"c1_04_cloche_specimen.png", "c1_07_body_torso.png", "c1_03_pendant_lamp.png"}
C2_SKIP_TONE = {"c2_04_shattered_cloche.png", "c2_03_red_spider_lilies.png"}

C2_OPAQUE_PINHOLE_LAYERS = {
    "c2_05_sky_shards.png",
    "c2_06_torn_drafts.png",
    "c2_07_tail_back.png",
    "c2_08_hair_back.png",
    "c2_09_body_torso.png",
    "c2_10_cat_ears.png",
    "c2_11_head_open.png",
    "c2_12_head_sclera.png",
    "c2_14_head_blink_half.png",
    "c2_15_head_blink_closed.png",
    "c2_16_hair_side_left.png",
    "c2_17_hair_side_right.png",
    "c2_18_hair_bangs.png",
    "c2_19_star_hairpins.png",
}


def unpack_zips() -> None:
    RAW_DIR.mkdir(parents=True, exist_ok=True)
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    KF_DIR.mkdir(parents=True, exist_ok=True)
    SCRIPTS_DIR.mkdir(parents=True, exist_ok=True)
    for zname in ALL_ZIPS:
        zp = RAW_DIR / zname
        if not zp.exists():
            raise FileNotFoundError(f"Missing zip: {zp}")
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


def repair_interior_pinholes(arr: np.ndarray, name: str) -> np.ndarray:
    """Boost strictly enclosed interior pixels (not connected to border exterior alpha<16) to 255."""
    out = arr.copy()
    alpha = out[:, :, 3]
    # Exterior mask: pixels with alpha < 16 reachable from image borders
    low = (alpha < 16).astype(np.uint8)
    _, labels = cv2.connectedComponents(low, connectivity=4)
    border_labels = set(np.unique(labels[0, :]).tolist())
    border_labels.update(np.unique(labels[-1, :]).tolist())
    border_labels.update(np.unique(labels[:, 0]).tolist())
    border_labels.update(np.unique(labels[:, -1]).tolist())
    border_labels.discard(0)
    exterior = np.isin(labels, list(border_labels)) if border_labels else np.zeros_like(low, dtype=bool)
    # Interior enclosed region
    interior = ~exterior
    # Erode slightly so outer 1-2px AA fringe stays silky
    interior_core = binary_erosion(interior, iterations=2)
    pinholes = interior_core & (alpha >= 160) & (alpha < 255)
    cnt = int(pinholes.sum())
    if cnt > 0:
        out[:, :, 3] = np.where(pinholes, 255, alpha).astype(np.uint8)
        print(f"  [PINHOLE] {name:28s} boosted {cnt} interior pixels to alpha=255")
    return out


def fit_affine_tone(src_pix: np.ndarray, ref_pix: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    luma_s = 0.299 * src_pix[:, 0] + 0.587 * src_pix[:, 1] + 0.114 * src_pix[:, 2]
    luma_r = 0.299 * ref_pix[:, 0] + 0.587 * ref_pix[:, 1] + 0.114 * ref_pix[:, 2]
    med_shift = float(np.median(luma_r - luma_s))
    inlier = np.abs((luma_r - luma_s) - med_shift) <= 36.0
    s_in, r_in = (src_pix[inlier], ref_pix[inlier]) if inlier.sum() > 250 else (src_pix, ref_pix)
    gains = np.ones(3, dtype=np.float32)
    biases = np.zeros(3, dtype=np.float32)
    for ch in range(3):
        s, r = s_in[:, ch], r_in[:, ch]
        s_std, r_std = float(np.std(s)), float(np.std(r))
        g = (r_std / max(s_std, 12.0)) if s_std > 12.0 else 1.0
        g = float(np.clip(0.55 * g + 0.45, 0.78, 1.12))
        b = float(np.clip(float(np.mean(r) - g * np.mean(s)), -80.0, 80.0))
        gains[ch], biases[ch] = g, b
    return gains, biases


def apply_affine_tone(arr: np.ndarray, gains: np.ndarray, biases: np.ndarray) -> np.ndarray:
    out = arr.copy()
    mapped = np.clip(out[:, :, :3].astype(np.float32) * gains[None, None, :] + biases[None, None, :], 0.0, 255.0)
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
    return float(diff.mean()), float(diff[180:460, 820:1180].mean())


def harmonize_form(
    label_name: str,
    stack: list[str],
    head_chain: list[str],
    head_master: str,
    ref_rgb: np.ndarray,
    skip_layers: set[str],
    mae_thresh: float = 7.5,
) -> dict[str, np.ndarray]:
    all_keys = list(dict.fromkeys(stack + head_chain))
    layers: dict[str, np.ndarray] = {}
    for k in all_keys:
        layers[k] = load_rgb(RAW_DIR / k) if k.endswith("bg_clean.png") else load_rgba(RAW_DIR / k)

    before_full, before_face = compute_composite_mae(layers[stack[0]], layers, stack, ref_rgb)
    print(f"\n=== [{label_name}] Tonal Harmonization (BEFORE: full MAE={before_full:.2f}, face MAE={before_face:.2f}) ===")

    vis_masks: dict[str, np.ndarray] = {}
    occluded = np.zeros((TARGET_H, TARGET_W), dtype=bool)
    for k in reversed(stack):
        arr = layers[k]
        if arr.shape[2] == 4:
            vis = (arr[:, :, 3] > 235) & (~occluded)
            occluded |= arr[:, :, 3] > 20
        else:
            vis = ~occluded
        vis_masks[k] = vis

    head_transform: tuple[np.ndarray, np.ndarray] | None = None
    ref_f = ref_rgb.astype(np.float32)

    for k in stack:
        if k in skip_layers:
            print(f"  [SKIP    ] {k:28s} (preserved intentional edit/translucency)")
            continue
        arr = layers[k]
        vis = vis_masks[k]
        if vis.sum() < 400:
            continue
        lay_pix = arr[:, :, :3].astype(np.float32)[vis]
        ref_pix = ref_f[vis]
        mae = float(np.abs(lay_pix - ref_pix).mean())
        if k == head_master and mae > mae_thresh:
            g, b = fit_affine_tone(lay_pix, ref_pix)
            new_mae = float(np.abs(np.clip(lay_pix * g[None, :] + b[None, :], 0.0, 255.0) - ref_pix).mean())
            if new_mae < mae - 1.5:
                head_transform = (g, b)
                print(f"  [FIT-HEAD] {k:28s} MAE {mae:5.2f} -> {new_mae:5.2f}  gain={g.round(3).tolist()} bias={b.round(1).tolist()}")
            else:
                print(f"  [KEEP    ] {k:28s} MAE {mae:5.2f}")
        elif k.endswith("bg_clean.png"):
            if mae > mae_thresh:
                g, b = fit_affine_tone(lay_pix, ref_pix)
                g_bg = 0.60 * g + 0.40
                b_bg = 0.60 * b
                new_mae = float(np.abs(np.clip(lay_pix * g_bg[None, :] + b_bg[None, :], 0.0, 255.0) - ref_pix).mean())
                if new_mae < mae - 1.5:
                    layers[k] = apply_affine_tone(arr, g_bg, b_bg)
                    print(f"  [FIT-BG  ] {k:28s} MAE {mae:5.2f} -> {new_mae:5.2f}  gain={g_bg.round(3).tolist()} bias={b_bg.round(1).tolist()}")
                else:
                    print(f"  [KEEP-BG ] {k:28s} MAE {mae:5.2f}")
            else:
                print(f"  [OK      ] {k:28s} MAE {mae:5.2f}")
        elif mae > mae_thresh:
            g, b = fit_affine_tone(lay_pix, ref_pix)
            new_mae = float(np.abs(np.clip(lay_pix * g[None, :] + b[None, :], 0.0, 255.0) - ref_pix).mean())
            if new_mae < mae - 1.5:
                layers[k] = apply_affine_tone(arr, g, b)
                print(f"  [FIT     ] {k:28s} MAE {mae:5.2f} -> {new_mae:5.2f}  gain={g.round(3).tolist()} bias={b.round(1).tolist()}")
            else:
                print(f"  [KEEP    ] {k:28s} MAE {mae:5.2f}")
        else:
            print(f"  [OK      ] {k:28s} MAE {mae:5.2f}")

    if head_transform is not None:
        g, b = head_transform
        for hk in head_chain:
            layers[hk] = apply_affine_tone(layers[hk], g, b)
        print(f"  [LOCKED  ] Shared head transform applied to {head_chain}")

    after_full, after_face = compute_composite_mae(layers[stack[0]], layers, stack, ref_rgb)
    print(f"=== [{label_name}] Tonal Harmonization (AFTER : full MAE={after_full:.2f}, face MAE={after_face:.2f}) ===")
    return layers


def intersect_and_trim_jaw(layers: dict[str, np.ndarray], jaw_keys: list[str], y_cut: int = 385, hard_y_max: int | None = None, label_name: str = "") -> None:
    shared_a = np.minimum.reduce([layers[k][:, :, 3] for k in jaw_keys])
    for k in jaw_keys:
        a_out = layers[k][:, :, 3].copy()
        a_out[y_cut:, :] = np.minimum(a_out[y_cut:, :], shared_a[y_cut:, :])
        layers[k][:, :, 3] = a_out

    if hard_y_max is not None:
        # Smooth chin trim using a soft 3px fade below hard_y_max on any stray neck stub
        ref_a = layers[jaw_keys[0]][:, :, 3]
        ys, xs = np.where(ref_a > 30)
        if len(ys) and ys.max() > hard_y_max + 2:
            print(f"  [CHIN_TRIM:{label_name}] Detected head bottom y={ys.max()} (> {hard_y_max}); trimming stub cleanly below jawline")
            # Build smooth vertical fade mask starting at hard_y_max - 4 down to hard_y_max + 2
            yy = np.arange(TARGET_H, dtype=np.float32)[:, None]
            keep = np.clip((hard_y_max + 2.0 - yy) / 6.0, 0.0, 1.0)
            for k in jaw_keys:
                a_f = layers[k][:, :, 3].astype(np.float32) * keep
                layers[k][:, :, 3] = np.clip(np.round(a_f), 0, 255).astype(np.uint8)


def apply_table_clip(arr: np.ndarray, mode: str, name: str) -> np.ndarray:
    """Clip back-hair/tail cleanly at the curved tablecloth / cracked stone tabletop edge."""
    # Exact parabolic table lip measured from source C1 & C2:
    # (0, 887), (200, 881), (400, 879), (600, 877), (800, 878), (1000, 881), (1200, 886), (1300, 892), (1360, 898), (1405, 920+)
    xs = np.arange(TARGET_W, dtype=np.float32)
    pts_x = np.array([0, 100, 200, 300, 400, 520, 600, 800, 900, 1000, 1100, 1200, 1300, 1360, 1395, 1425, 1672], dtype=np.float32)
    if mode == "C1":
        pts_y = np.array([887, 883, 881, 880, 879, 877, 876, 877, 879, 881, 883, 886, 892, 899, 916, 945, 945], dtype=np.float32)
    else:
        pts_y = np.array([887, 885, 881, 881, 880, 878, 879, 880, 882, 881, 884, 888, 893, 898, 918, 945, 945], dtype=np.float32)
    curve_y = np.interp(xs, pts_x, pts_y)[None, :]  # (1, W)
    yy = np.arange(TARGET_H, dtype=np.float32)[:, None]  # (H, 1)
    # Soft 2.5px feather cleanly right at the table top lip
    keep = np.clip((curve_y + 1.5 - yy) / 2.5, 0.0, 1.0)
    out = arr.copy()
    before = int((out[:, :, 3] > 20).sum())
    out[:, :, 3] = np.clip(np.round(out[:, :, 3].astype(np.float32) * keep), 0, 255).astype(np.uint8)
    after = int((out[:, :, 3] > 20).sum())
    print(f"  [TABLE_CLIP:{mode}] {name:28s} clipped {before - after} px below curved tabletop lip")
    return out


def build_tilted_eye_mask_and_metrics(
    label_name: str,
    open_im: np.ndarray,
    sclera_im: np.ndarray,
    iris_im: np.ndarray,
    half_im: np.ndarray,
    closed_im: np.ndarray,
    out_mask_path: Path,
    pale_scene: bool = False,
) -> tuple[np.ndarray, dict]:
    """Build notch-free tilted-axis eye mask strictly below upper eyelashes and measure lash travel along vAxis."""
    rgb_open = open_im[:, :, :3].astype(np.float32)
    rgb_scl = sclera_im[:, :, :3].astype(np.float32)
    rgb_half = half_im[:, :, :3].astype(np.float32)
    rgb_closed = closed_im[:, :, :3].astype(np.float32)
    luma_scl = 0.299 * rgb_scl[:, :, 0] + 0.587 * rgb_scl[:, :, 1] + 0.114 * rgb_scl[:, :, 2]
    diff_os = np.max(np.abs(rgb_open - rgb_scl), axis=2)

    ia_full = iris_im[:, :, 3] > 30
    ys, xs = np.where(ia_full)
    x_mid = int(round((int(xs.min()) + int(xs.max())) * 0.5))

    eye_centers = []
    eye_boxes = []
    for side, x_lo, x_hi in [("left", int(xs.min()) - 20, x_mid), ("right", x_mid, int(xs.max()) + 20)]:
        sub = ia_full[:, max(0, x_lo) : min(TARGET_W, x_hi)]
        sy, sx = np.where(sub)
        ix0, ix1 = max(0, x_lo) + int(sx.min()), max(0, x_lo) + int(sx.max())
        iy0, iy1 = int(sy.min()), int(sy.max())
        cx = float(max(0, x_lo) + sx.mean())
        cy = float(sy.mean())
        eye_centers.append(np.array([cx, cy], dtype=np.float64))
        eye_boxes.append((side, ix0, iy0, ix1, iy1, (cx, cy)))

    L_c, R_c = eye_centers[0], eye_centers[1]
    eye_mid = (L_c + R_c) * 0.5
    vec = R_c - L_c
    ipd = float(np.linalg.norm(vec))
    u_axis = vec / ipd
    # Downward perpendicular in screen coords (y down): rotate u_axis by +90 deg -> (-uy, ux)
    v_axis = np.array([-u_axis[1], u_axis[0]], dtype=np.float64)
    if v_axis[1] < 0:
        v_axis = -v_axis
    angle_deg = float(np.degrees(np.arctan2(u_axis[1], u_axis[0])))

    mask = np.zeros((TARGET_H, TARGET_W), dtype=np.float32)
    per_eye = []
    d1_list, d2_list = [], []
    all_lu, all_lv = [], []

    for side, ix0, iy0, ix1, iy1, (cx, cy) in eye_boxes:
        rx0 = max(0, ix0 - 30)
        rx1 = min(TARGET_W, ix1 + 30)
        ry0 = max(0, iy0 - 22)
        ry1 = min(TARGET_H, iy1 + 20)
        roi_luma = luma_scl[ry0:ry1, rx0:rx1]
        roi_diff = diff_os[ry0:ry1, rx0:rx1]
        roi_alpha = sclera_im[ry0:ry1, rx0:rx1, 3]
        roi_rgb_s = rgb_scl[ry0:ry1, rx0:rx1]
        h_roi, w_roi = roi_luma.shape

        valid = roi_alpha > 180
        hole = (roi_diff > 12.0) & valid
        if hole.sum() > 150:
            scl_med = float(np.percentile(roi_luma[hole], 58))
            roi_rb = roi_rgb_s[:, :, 0] - roi_rgb_s[:, :, 2]
            scl_rb = float(np.median(roi_rb[hole]))
        else:
            scl_med = float(np.percentile(roi_luma[valid], 82)) if np.any(valid) else 220.0
            roi_rb = roi_rgb_s[:, :, 0] - roi_rgb_s[:, :, 2]
            scl_rb = 0.0

        lash_thr = scl_med * (0.78 if pale_scene else 0.72)
        chroma_ok = roi_rb <= scl_rb + (10.0 if pale_scene else 14.0)
        bright_scl = (roi_luma >= scl_med * 0.89) & chroma_ok & valid
        iris_zone = (roi_diff > 11.0) & (roi_luma >= lash_thr) & valid
        cand = (bright_scl | iris_zone).astype(np.uint8)

        # Tilted elliptical anatomical clamp aligned to u_axis / v_axis
        yy, xx = np.mgrid[ry0:ry1, rx0:rx1]
        dx = xx - cx
        dy = yy - cy
        lu_e = dx * u_axis[0] + dy * u_axis[1]
        lv_e = dx * v_axis[0] + dy * v_axis[1]
        # Iris half-width/height in local axes
        ia_roi = iris_im[ry0:ry1, rx0:rx1, 3] > 30
        ilu = lu_e[ia_roi]
        ilv = lv_e[ia_roi]
        erx = (float(ilu.max() - ilu.min()) * 0.5) + (15.5 if pale_scene else 17.5)
        ery = (float(ilv.max() - ilv.min()) * 0.5) + (0.8 if pale_scene else 2.6)
        anat_ell = ((lu_e / max(erx, 1.0)) ** 2 + ((lv_e - 0.5) / max(ery, 1.0)) ** 2) <= 1.0

        # Per-column upper lash barrier strictly above eye center & lower lid stop
        rel_iy0, rel_iy1 = iy0 - ry0, iy1 - ry0
        mid_y = int(round((rel_iy0 + rel_iy1) * 0.5))
        wall = np.zeros_like(cand)
        for col_x in range(w_roi):
            col_l = roi_luma[:, col_x]
            # Approximate tilted eye center row at this column
            cx_abs = rx0 + col_x
            cy_col = cy + (cx_abs - cx) * (u_axis[1] / max(abs(u_axis[0]), 0.25)) * np.sign(u_axis[0])
            cy_rel = int(round(cy_col - ry0))
            upper_dark = np.where((np.arange(h_roi) < max(cy_rel - 2, rel_iy0 + 10)) & (col_l < lash_thr))[0]
            if len(upper_dark):
                top_y = int(upper_dark.max()) + 1
            else:
                d_col = np.where(roi_diff[:, col_x] > 10.0)[0]
                top_y = int(d_col.min()) if len(d_col) else h_roi
            bot_dark = np.where((np.arange(h_roi) > max(top_y + 8, cy_rel + 8)) & (col_l < scl_med * (0.88 if pale_scene else 0.80)))[0]
            c_col = np.where(cand[:, col_x] > 0)[0]
            if len(bot_dark):
                bot_y = int(bot_dark.min())
            elif len(c_col):
                bot_y = int(c_col.max()) + 1
            else:
                bot_y = min(h_roi - 1, cy_rel + 15)
            bot_y = min(bot_y, max(cy_rel + (18 if pale_scene else 21), rel_iy1 + 1))
            if bot_y > top_y + 2:
                wall[top_y:bot_y, col_x] = 1

        allowed = ((cand > 0) & (wall > 0) & anat_ell).astype(np.uint8)
        seed_x = int(round(cx - rx0))
        seed_y = int(round(cy - ry0))
        _, labels = cv2.connectedComponents(allowed, connectivity=4)
        seed_lbl = int(labels[seed_y, seed_x])
        if seed_lbl == 0:
            patch = labels[max(0, seed_y - 8) : seed_y + 9, max(0, seed_x - 8) : seed_x + 9]
            vals, cnts = np.unique(patch, return_counts=True)
            nz = vals > 0
            if np.any(nz):
                seed_lbl = int(vals[nz][np.argmax(cnts[nz])])
        eye_comp = (labels == seed_lbl).astype(np.uint8) if seed_lbl > 0 else ((roi_diff > 12.0) & valid & anat_ell).astype(np.uint8)
        eye_comp = cv2.morphologyEx(eye_comp, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (7, 5)))
        # Shift 1px along v_axis downward buffer away from upper lashes
        shifted = np.roll(eye_comp, 1, axis=0)
        shifted[0, :] = 0
        eye_comp = eye_comp & shifted

        eye_soft = gaussian_filter(eye_comp.astype(np.float32), sigma=0.80)
        dark_gate = np.clip((roi_luma - lash_thr * 0.85) / max(lash_thr * 0.22, 10.0), 0.0, 1.0)
        eye_soft = np.clip(eye_soft * dark_gate, 0.0, 1.0)
        mask[ry0:ry1, rx0:rx1] = np.maximum(mask[ry0:ry1, rx0:rx1], eye_soft)

        # Compute local tilted coordinates for eye mask ROI
        my_abs, mx_abs = np.where(eye_comp > 0)
        my_abs += ry0
        mx_abs += rx0
        m_lu = (mx_abs - eye_mid[0]) * u_axis[0] + (my_abs - eye_mid[1]) * u_axis[1]
        m_lv = (mx_abs - eye_mid[0]) * v_axis[0] + (my_abs - eye_mid[1]) * v_axis[1]
        all_lu.extend([float(m_lu.min()), float(m_lu.max())])
        all_lv.extend([float(m_lv.min()), float(m_lv.max())])

        # Measure upper-lash centroid travel projected onto v_axis!
        alpha_ok = (open_im[ry0:ry1, rx0:rx1, 3] > 180) & (half_im[ry0:ry1, rx0:rx1, 3] > 180) & (closed_im[ry0:ry1, rx0:rx1, 3] > 180)
        eye_luma_open = 0.299 * rgb_open[ry0:ry1, rx0:rx1, 0] + 0.587 * rgb_open[ry0:ry1, rx0:rx1, 1] + 0.114 * rgb_open[ry0:ry1, rx0:rx1, 2]
        eye_luma_half = 0.299 * rgb_half[ry0:ry1, rx0:rx1, 0] + 0.587 * rgb_half[ry0:ry1, rx0:rx1, 1] + 0.114 * rgb_half[ry0:ry1, rx0:rx1, 2]
        eye_luma_closed = 0.299 * rgb_closed[ry0:ry1, rx0:rx1, 0] + 0.587 * rgb_closed[ry0:ry1, rx0:rx1, 1] + 0.114 * rgb_closed[ry0:ry1, rx0:rx1, 2]

        # Local v coord relative to eye center
        d_sc = np.linalg.norm(rgb_scl[ry0:ry1, rx0:rx1] - rgb_closed[ry0:ry1, rx0:rx1], axis=2)
        d_ho = np.linalg.norm(rgb_half[ry0:ry1, rx0:rx1] - rgb_open[ry0:ry1, rx0:rx1], axis=2)
        d_co = np.linalg.norm(rgb_closed[ry0:ry1, rx0:rx1] - rgb_open[ry0:ry1, rx0:rx1], axis=2)

        def v_centroid(luma_arr, diff_arr):
            w = np.clip((180.0 - luma_arr) / 140.0, 0.0, 1.0) * np.clip((diff_arr - 10.0) / 30.0, 0.0, 1.0) * alpha_ok * anat_ell
            # focus on top/upper eyelid zone (lv_e in [-28, +26])
            w *= (lv_e >= -28.0) & (lv_e <= 26.0)
            s = float(w.sum())
            return float((w * lv_e).sum() / s) if s > 5.0 else 0.0

        v_open = v_centroid(eye_luma_open, d_sc)
        v_half = v_centroid(eye_luma_half, d_ho)
        v_closed = v_centroid(eye_luma_closed, d_co)
        d1 = max(6.0, float(v_half - v_open))
        d2 = max(6.0, float(v_closed - v_half))
        d1_list.append(d1)
        d2_list.append(d2)

        # Clearance along uAxis/vAxis
        clr_x = max(2.2, min(6.2, float((float(m_lu.max() - m_lu.min()) - float(ilu.max() - ilu.min())) * 0.36)))
        clr_y = max(1.4, min(3.0, 2.1))
        per_eye.append({
            "side": side,
            "iris": [ix0, iy0, ix1, iy1],
            "irisCenter": [round(cx, 2), round(cy, 2)],
            "d1": round(d1, 2),
            "d2": round(d2, 2),
            "maskPx": int((eye_comp > 0).sum()),
            "clrX": round(clr_x, 2),
        })
        print(f"  [EYE_MASK:{label_name}:{side}] center=({cx:.1f},{cy:.1f}) px={(eye_comp>0).sum()} scl_med={scl_med:.1f} d1={d1:.2f} d2={d2:.2f}")

    mask_u8 = np.clip(np.round(mask * 255.0), 0, 255).astype(np.uint8)
    Image.fromarray(mask_u8, mode="L").save(out_mask_path, optimize=True)

    shift1 = float(np.clip(np.mean(d1_list), 7.0, 28.0))
    shift2 = float(np.clip(np.mean(d2_list), 7.0, 32.0))
    lu0, lu1 = min(all_lu), max(all_lu)
    lv0, lv1 = min(all_lv), max(all_lv)

    metrics = {
        "eyeMid": [round(float(eye_mid[0]), 2), round(float(eye_mid[1]), 2)],
        "ipd": round(ipd, 2),
        "angleDeg": round(angle_deg, 3),
        "uAxis": [round(float(u_axis[0]), 6), round(float(u_axis[1]), 6)],
        "vAxis": [round(float(v_axis[0]), 6), round(float(v_axis[1]), 6)],
        "localU0": round(lu0 - 24.0, 2),
        "localU1": round(lu1 + 24.0, 2),
        "localV0": round(lv0 - 26.0, 2),
        "localV1": round(lv0 - 7.0, 2),
        "localV2": round(lv1 + 3.0, 2),
        "localV3": round(lv1 + 19.0, 2),
        "shift1Px": round(shift1, 2),
        "shift2Px": round(shift2, 2),
        "gazeMaxX": round(min(e["clrX"] for e in per_eye), 2),
        "gazeMaxY": 2.0,
        "eyes": per_eye,
    }
    return mask, metrics


def harmonize_iris(head_open: np.ndarray, iris_in: np.ndarray, eye_mask: np.ndarray, label_name: str) -> np.ndarray:
    iris = iris_in.astype(np.float32)
    core = (iris[:, :, 3] > 220) & (eye_mask > 0.7)
    if np.any(core):
        mean_open = head_open[:, :, :3].astype(np.float32)[core].mean(axis=0)
        mean_iris = iris[:, :, :3][core].mean(axis=0)
        delta = np.clip(mean_open - mean_iris, -14.0, 14.0)
        w = np.clip(iris[:, :, 3:4] / 255.0, 0.0, 1.0)
        iris[:, :, :3] = np.clip(iris[:, :, :3] + delta[None, None, :] * w, 0.0, 255.0)
        print(f"  [IRIS:{label_name}] RGB delta={delta.round(1).tolist()}")
    return np.clip(np.round(iris), 0, 255).astype(np.uint8)


def build_shard_meta(shards_arr: np.ndarray, out_path: Path) -> list[dict]:
    """Generate c2_05_shard_meta.png (R=sky interior mask, G=shard ID hash, B=bevel edge mask)."""
    alpha = shards_arr[:, :, 3]
    rgb = shards_arr[:, :, :3].astype(np.float32)
    solid = alpha > 160
    # Erode 3px so reflective blue-sky interior stays strictly inside beveled silver rim
    inner = binary_erosion(solid, iterations=3)
    # Weight interior gently toward blue-sky tones (bright B > R - 10) while still covering pale snow inside shards
    blue_w = np.clip((rgb[:, :, 2] - rgb[:, :, 0] + 22.0) / 48.0, 0.35, 1.0)
    r_ch = gaussian_filter((inner.astype(np.float32) * blue_w), sigma=1.1)
    r_ch = np.clip(r_ch * 1.15, 0.0, 1.0)

    # Bevel edge highlight mask: ring around perimeter of shards
    outer = binary_dilation(alpha > 40, iterations=1)
    bevel = (outer & (~binary_erosion(solid, iterations=3))).astype(np.float32)
    b_ch = gaussian_filter(bevel, sigma=0.65)
    b_ch = np.clip(b_ch * 1.35, 0.0, 1.0)

    # Connected component IDs for per-shard live UV offset & zero-g phase
    labeled, n_comp = label(alpha > 40)
    g_ch = np.zeros((TARGET_H, TARGET_W), dtype=np.uint8)
    comps_meta = []
    for cid in range(1, n_comp + 1):
        ys, xs = np.where(labeled == cid)
        if len(xs) < 25:
            continue
        id_val = int(((cid * 73 + 29) % 240) + 10)
        g_ch[labeled == cid] = id_val
        comps_meta.append({
            "id": cid,
            "hash": id_val,
            "area": int(len(xs)),
            "bbox": [int(xs.min()), int(ys.min()), int(xs.max()), int(ys.max())],
            "center": [round(float(xs.mean()), 1), round(float(ys.mean()), 1)],
        })
    comps_meta.sort(key=lambda d: -d["area"])
    meta_rgb = np.stack([
        np.clip(np.round(r_ch * 255.0), 0, 255).astype(np.uint8),
        g_ch,
        np.clip(np.round(b_ch * 255.0), 0, 255).astype(np.uint8),
    ], axis=2)
    Image.fromarray(meta_rgb, mode="RGB").save(out_path, optimize=True)
    print(f"[SHARD_META] Saved {out_path.name} with {len(comps_meta)} shards")
    return comps_meta


def extract_component_bboxes(arr: np.ndarray, min_area: int = 800) -> list[dict]:
    labeled, n_comp = label(arr[:, :, 3] > 80)
    out = []
    for cid in range(1, n_comp + 1):
        ys, xs = np.where(labeled == cid)
        if len(xs) < min_area:
            continue
        out.append({
            "area": int(len(xs)),
            "bbox": [int(xs.min()), int(ys.min()), int(xs.max()), int(ys.max())],
            "center": [round(float(xs.mean()), 1), round(float(ys.mean()), 1)],
        })
    out.sort(key=lambda d: (d["center"][0], d["center"][1]))
    return out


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
        blurred = gaussian_filter(buf, sigma=(sigma, sigma, 0.0))
        a_out = np.clip(blurred[:, :, 3] * alpha_gain, 0.0, 1.0)
        rgb_out = np.where(blurred[:, :, 3:4] > 1e-4, blurred[:, :, :3] / np.maximum(blurred[:, :, 3:4], 1e-4), 248.0)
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
            atlas_mid[r * cell_size : (r + 1) * cell_size, c * cell_size : (c + 1) * cell_size] = bake(crop, cell_size * 0.68, 3.0, 1.25)
            atlas_bokeh[r * cell_size : (r + 1) * cell_size, c * cell_size : (c + 1) * cell_size] = bake(crop, cell_size * 0.49, 13.0, 1.50)

    stem = sheet_path.stem.replace("_sheet", "")
    save_rgba(decontaminate_rgb(atlas_mid, iterations=6), out_dir / f"{stem}_atlas.png")
    save_rgba(decontaminate_rgb(atlas_bokeh, iterations=6), out_dir / f"{stem}_bokeh_atlas.png")
    print(f"[ATLAS] {stem}_atlas.png + {stem}_bokeh_atlas.png")


def build_verify_sheet(label_name: str, src_rgb: np.ndarray, stack: list[str], head_open_k: str, head_half_k: str, head_closed_k: str, eye_mask: np.ndarray, out_path: Path) -> None:
    def comp(head_name: str) -> Image.Image:
        c = Image.open(OUT_DIR / stack[0]).convert("RGBA")
        for fn in stack[1:]:
            use_fn = head_name if fn == head_open_k else fn
            c = Image.alpha_composite(c, Image.open(OUT_DIR / use_fn).convert("RGBA"))
        return c.convert("RGB")

    orig = Image.fromarray(src_rgb, mode="RGB")
    c_open = comp(head_open_k)
    c_half = comp(head_half_k)
    c_closed = comp(head_closed_k)

    fbox = (830, 195, 1180, 445)
    half_crop = np.array(c_half.crop(fbox))
    closed_crop = np.array(c_closed.crop(fbox))
    hw = half_crop.shape[1] // 2
    split = np.hstack([half_crop[:, :hw], closed_crop[:, hw:]])
    panel3 = Image.fromarray(split).resize((836, 470), Image.Resampling.LANCZOS)

    h_arr = np.array(c_open.crop(fbox)).astype(np.float32)
    m_crop = eye_mask[fbox[1]:fbox[3], fbox[0]:fbox[2]]
    overlay = h_arr.copy()
    overlay[:, :, 1] = np.clip(overlay[:, :, 1] * (1.0 - 0.58 * m_crop) + 255.0 * 0.58 * m_crop, 0, 255)
    overlay[:, :, 0] *= (1.0 - 0.35 * m_crop)
    overlay[:, :, 2] *= (1.0 - 0.35 * m_crop)
    panel4 = Image.fromarray(overlay.astype(np.uint8)).resize((836, 470), Image.Resampling.LANCZOS)

    sheet = Image.new("RGB", (836 * 2 + 8, 470 * 2 + 8), (24, 24, 30))
    sheet.paste(orig.resize((836, 470), Image.Resampling.LANCZOS), (0, 0))
    sheet.paste(c_open.resize((836, 470), Image.Resampling.LANCZOS), (844, 0))
    sheet.paste(panel3, (0, 478))
    sheet.paste(panel4, (844, 478))
    sheet.save(out_path, optimize=True)
    print(f"[VERIFY] {out_path.name}")


def build_specials_sheet(out_path: Path) -> None:
    """2x2 inspection of C1 cloche fix, C1 flat chest torso fix, C2 sky shards + meta, C2 torn drafts."""
    def over_bg(path: Path, bg_col: tuple[int, int, int], crop_box=None) -> Image.Image:
        im = Image.open(path).convert("RGBA")
        if crop_box:
            im = im.crop(crop_box)
        bg = Image.new("RGBA", im.size, bg_col + (255,))
        # subtle checkerboard for alpha inspection
        arr = np.array(bg)
        yy, xx = np.mgrid[0:im.size[1], 0:im.size[0]]
        chk = ((xx // 20 + yy // 20) % 2) == 0
        arr[chk, :3] = np.clip(arr[chk, :3].astype(int) + 18, 0, 255).astype(np.uint8)
        comp = Image.alpha_composite(Image.fromarray(arr, mode="RGBA"), im).convert("RGB")
        return comp.resize((836, 470), Image.Resampling.LANCZOS)

    p1 = over_bg(OUT_DIR / "c1_04_cloche_specimen.png", (38, 46, 62), (70, 410, 510, 920))
    p2 = over_bg(OUT_DIR / "c1_07_body_torso.png", (42, 48, 62), (620, 340, 1420, 941))
    # Panel 3: left = c2_05_sky_shards over dark, right = c2_05_shard_meta RGB
    sh_l = over_bg(OUT_DIR / "c2_05_sky_shards.png", (28, 30, 36)).crop((0, 0, 418, 470))
    sh_r = Image.open(OUT_DIR / "c2_05_shard_meta.png").convert("RGB").resize((836, 470), Image.Resampling.LANCZOS).crop((418, 0, 836, 470))
    p3 = Image.new("RGB", (836, 470))
    p3.paste(sh_l, (0, 0))
    p3.paste(sh_r, (418, 0))
    p4 = over_bg(OUT_DIR / "c2_06_torn_drafts.png", (40, 42, 48))

    sheet = Image.new("RGB", (836 * 2 + 8, 470 * 2 + 8), (18, 18, 22))
    sheet.paste(p1, (0, 0))
    sheet.paste(p2, (844, 0))
    sheet.paste(p3, (0, 478))
    sheet.paste(p4, (844, 478))
    draw = ImageDraw.Draw(sheet)
    for (tx, ty, txt) in [
        (12, 10, "C1_04 CLOCHE SPECIMEN (NO GREEN LEAVES)"),
        (856, 10, "C1_07 TORSO (FLAT CHEST)"),
        (12, 488, "C2_05 SKY SHARDS | SHARD META RGB"),
        (856, 488, "C2_06 TORN DRAFTS (NO BAKED TEXT)"),
    ]:
        draw.rectangle((tx - 4, ty - 2, tx + len(txt) * 7 + 8, ty + 16), fill=(0, 0, 0))
        draw.text((tx, ty), txt, fill=(240, 240, 245))
    sheet.save(out_path, optimize=True)
    print(f"[VERIFY] {out_path.name}")


def build_align_sheet(c1_metrics: dict, c2_metrics: dict, out_path: Path) -> dict:
    p1L = np.array(c1_metrics["eyes"][0]["irisCenter"], dtype=np.float64)
    p1R = np.array(c1_metrics["eyes"][1]["irisCenter"], dtype=np.float64)
    p2L = np.array(c2_metrics["eyes"][0]["irisCenter"], dtype=np.float64)
    p2R = np.array(c2_metrics["eyes"][1]["irisCenter"], dtype=np.float64)
    v1 = p1R - p1L
    v2 = p2R - p2L
    scale = float(np.linalg.norm(v2) / np.linalg.norm(v1))
    rot_rad = float(np.arctan2(v2[1], v2[0]) - np.arctan2(v1[1], v1[0]))
    c1_mid = (p1L + p1R) * 0.5
    c2_mid = (p2L + p2R) * 0.5

    def comp_full(order: list[str]) -> np.ndarray:
        c = Image.open(OUT_DIR / order[0]).convert("RGBA")
        for fn in order[1:]:
            c = Image.alpha_composite(c, Image.open(OUT_DIR / fn).convert("RGBA"))
        return np.array(c.convert("RGB"), dtype=np.uint8)

    im1 = comp_full(C1_STACK)
    im2 = comp_full(C2_STACK)
    M = cv2.getRotationMatrix2D((float(c1_mid[0]), float(c1_mid[1])), -np.degrees(rot_rad), scale)
    M[0, 2] += float(c2_mid[0] - c1_mid[0])
    M[1, 2] += float(c2_mid[1] - c1_mid[1])
    im1_w = cv2.warpAffine(im1, M, (TARGET_W, TARGET_H), flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)

    blend50 = np.clip(im1_w.astype(np.float32) * 0.5 + im2.astype(np.float32) * 0.5, 0, 255).astype(np.uint8)
    fbox = (810, 170, 1200, 470)
    dg = cv2.cvtColor(im1_w[fbox[1]:fbox[3], fbox[0]:fbox[2]], cv2.COLOR_RGB2GRAY)
    hg = cv2.cvtColor(im2[fbox[1]:fbox[3], fbox[0]:fbox[2]], cv2.COLOR_RGB2GRAY)
    anag = np.stack([dg, hg, hg], axis=2)

    sheet = Image.new("RGB", (836 * 2 + 8, 470 * 2 + 8), (22, 22, 28))
    sheet.paste(Image.fromarray(blend50).resize((836, 470), Image.Resampling.LANCZOS), (0, 0))
    sheet.paste(Image.fromarray(blend50).crop(fbox).resize((836, 470), Image.Resampling.LANCZOS), (844, 0))
    sheet.paste(Image.fromarray(im1_w).crop(fbox).resize((836, 470), Image.Resampling.LANCZOS), (0, 478))
    sheet.paste(Image.fromarray(anag).resize((836, 470), Image.Resampling.LANCZOS), (844, 478))
    sheet.save(out_path, optimize=True)
    align = {
        "scale": round(scale, 5),
        "rotRad": round(rot_rad, 5),
        "rotDeg": round(float(np.degrees(rot_rad)), 3),
        "c1Center": [round(float(c1_mid[0]), 2), round(float(c1_mid[1]), 2)],
        "c2Center": [round(float(c2_mid[0]), 2), round(float(c2_mid[1]), 2)],
    }
    print(f"[ALIGN] C1 -> C2 similarity: {align}")
    return align


def tight_bbox(arr: np.ndarray, pad: int = 8) -> list[int]:
    ys, xs = np.where(arr[:, :, 3] > 6)
    if not len(xs):
        return [0, 0, TARGET_W, TARGET_H]
    return [
        max(0, int(xs.min()) - pad),
        max(0, int(ys.min()) - pad),
        min(TARGET_W, int(xs.max()) + pad + 1),
        min(TARGET_H, int(ys.max()) + pad + 1),
    ]


def main() -> None:
    unpack_zips()
    ref_c1 = load_rgb(REF_C1)
    ref_c2 = load_rgb(REF_C2)

    c1_layers = harmonize_form("C1_NOON", C1_STACK, C1_HEAD_CHAIN, "c1_09_head_open.png", ref_c1, C1_SKIP_TONE)
    c2_layers = harmonize_form("C2_DRAFT", C2_STACK, C2_HEAD_CHAIN, "c2_11_head_open.png", ref_c2, C2_SKIP_TONE)

    # Upgrade 2: C2 light-on-light interior pinhole repair
    print("\n=== Repairing C2 Interior Pinholes ===")
    for k in sorted(C2_OPAQUE_PINHOLE_LAYERS):
        if k in c2_layers:
            c2_layers[k] = repair_interior_pinholes(c2_layers[k], k)

    # Upgrade 2b: Clip back-hair and tail behind the curved tabletop lip (white tablecloth / cracked stone)
    print("\n=== Clipping Back Hair & Tail Behind Curved Tabletop ===")
    for k in ("c1_06_hair_back.png", "c1_05_tail_back.png"):
        c1_layers[k] = apply_table_clip(c1_layers[k], "C1", k)
    for k in ("c2_08_hair_back.png", "c2_07_tail_back.png"):
        c2_layers[k] = apply_table_clip(c2_layers[k], "C2", k)

    # Upgrade 3: Jawline intersection + trim C1 stray neck stub if present below C2 jawline
    print("\n=== Trimming Jawlines ===")
    c2_open_ys = np.where(c2_layers["c2_11_head_open.png"][:, :, 3] > 30)[0]
    c2_chin_y = int(c2_open_ys.max()) if len(c2_open_ys) else 426
    intersect_and_trim_jaw(
        c1_layers,
        ["c1_09_head_open.png", "c1_10_head_sclera.png", "c1_12_head_blink_half.png", "c1_13_head_blink_closed.png"],
        y_cut=385,
        hard_y_max=c2_chin_y + 4,
        label_name="C1",
    )
    intersect_and_trim_jaw(
        c2_layers,
        ["c2_11_head_open.png", "c2_12_head_sclera.png", "c2_14_head_blink_half.png", "c2_15_head_blink_closed.png"],
        y_cut=385,
        hard_y_max=None,
        label_name="C2",
    )

    # Upgrade 4: Tilted-axis eye masks + iris harmonization + lash travel
    print("\n=== Building Tilted-Axis Eye Masks & Measuring Blink Travel ===")
    c1_mask, c1_eyes = build_tilted_eye_mask_and_metrics(
        "C1", c1_layers["c1_09_head_open.png"], c1_layers["c1_10_head_sclera.png"],
        c1_layers["c1_11_eyes_iris.png"], c1_layers["c1_12_head_blink_half.png"],
        c1_layers["c1_13_head_blink_closed.png"], OUT_DIR / "c1_eye_mask.png", pale_scene=False,
    )
    c2_mask, c2_eyes = build_tilted_eye_mask_and_metrics(
        "C2", c2_layers["c2_11_head_open.png"], c2_layers["c2_12_head_sclera.png"],
        c2_layers["c2_13_eyes_iris.png"], c2_layers["c2_14_head_blink_half.png"],
        c2_layers["c2_15_head_blink_closed.png"], OUT_DIR / "c2_eye_mask.png", pale_scene=True,
    )
    c1_layers["c1_11_eyes_iris.png"] = harmonize_iris(c1_layers["c1_09_head_open.png"], c1_layers["c1_11_eyes_iris.png"], c1_mask, "C1")
    c2_layers["c2_13_eyes_iris.png"] = harmonize_iris(c2_layers["c2_11_head_open.png"], c2_layers["c2_13_eyes_iris.png"], c2_mask, "C2")

    # Save cleaned assets to wallpaper/assets/
    print("\n=== Saving Cleaned Assets ===")
    bboxes: dict[str, list[int]] = {}
    for ld in (c1_layers, c2_layers):
        for k, arr in ld.items():
            if k.endswith("bg_clean.png"):
                Image.fromarray(arr, mode="RGB").save(OUT_DIR / k, optimize=True)
            else:
                cleaned = decontaminate_rgb(arr, iterations=8)
                save_rgba(cleaned, OUT_DIR / k)
                bboxes[k] = tight_bbox(cleaned, pad=8)

    # Smooth depth maps (C1 sigma=10.0 keeps mullion edge sharp for outdoor snow mask)
    for depth_fn, sig in [("c1_02_bg_depth.png", 10.0), ("c2_02_bg_depth.png", 12.0)]:
        im = Image.open(RAW_DIR / depth_fn).convert("L")
        if im.size != (TARGET_W, TARGET_H):
            im = im.resize((TARGET_W, TARGET_H), Image.Resampling.LANCZOS)
        sm = gaussian_filter(np.array(im, dtype=np.float32), sigma=sig)
        Image.fromarray(np.clip(np.round(sm), 0, 255).astype(np.uint8), mode="L").save(OUT_DIR / depth_fn, optimize=True)
        print(f"[DEPTH] {depth_fn} smoothed (sigma={sig})")

    # Upgrade 5: c2_05_shard_meta.png for live FBO_C1 sky-in-shard refraction
    shard_comps = build_shard_meta(c2_layers["c2_05_sky_shards.png"], OUT_DIR / "c2_05_shard_meta.png")
    draft_comps = extract_component_bboxes(c2_layers["c2_06_torn_drafts.png"], min_area=1800)

    # Dual-DoF particle atlases
    build_atlases(RAW_DIR / "c1_18_fx_noon_sheet.png", OUT_DIR)
    build_atlases(RAW_DIR / "c2_20_fx_draft_sheet.png", OUT_DIR)

    # Sanity check: C1 cloche green-leaf pixels & C1/C2 star-hairpin tassel split
    cloche = np.array(Image.open(OUT_DIR / "c1_04_cloche_specimen.png").convert("RGBA"))
    gr = (cloche[:, :, 3] > 80) & (cloche[:, :, 1] > cloche[:, :, 0] + 18) & (cloche[:, :, 1] > cloche[:, :, 2] + 12)
    print(f"[CHECK] c1_04 green-leaf pixel count: {int(gr.sum())}")

    # Verification sheets
    print("\n=== Building Verification Sheets ===")
    build_verify_sheet("C1", ref_c1, C1_STACK, "c1_09_head_open.png", "c1_12_head_blink_half.png", "c1_13_head_blink_closed.png", c1_mask, KF_DIR / "prep_verify_c1.png")
    build_verify_sheet("C2", ref_c2, C2_STACK, "c2_11_head_open.png", "c2_14_head_blink_half.png", "c2_15_head_blink_closed.png", c2_mask, KF_DIR / "prep_verify_c2.png")
    align = build_align_sheet(c1_eyes, c2_eyes, KF_DIR / "prep_verify_align.png")
    build_specials_sheet(KF_DIR / "prep_verify_specials.png")

    meta = {
        "align": align,
        "c1Eyes": c1_eyes,
        "c2Eyes": c2_eyes,
        "bboxes": bboxes,
        "shards": shard_comps,
        "draftPapers": draft_comps,
    }
    meta_path = SCRIPTS_DIR / "measured_rig_meta.json"
    meta_path.write_text(json.dumps(meta, indent=2, ensure_ascii=False), encoding="utf-8")
    print(f"[META] Wrote {meta_path}")
    print(f"[META] C1 eyes: {c1_eyes}")
    print(f"[META] C2 eyes: {c2_eyes}")
    print(f"[META] Torn drafts ({len(draft_comps)}): {draft_comps}")


if __name__ == "__main__":
    main()
