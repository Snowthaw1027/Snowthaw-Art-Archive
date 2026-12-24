"""Phase 2 asset preparation, tonal harmonization, eye calibration & dual-form alignment for xugou_dual_form."""

from __future__ import annotations

import json
import sys
import zipfile
from pathlib import Path

import cv2
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, label

PROJECT_DIR = Path(r"<WALLPAPER_WORKSPACE>\projects\xugou_dual_form")
RAW_DIR = PROJECT_DIR / "raw_layers"
SRC_DIR = PROJECT_DIR / "source"
OUT_DIR = PROJECT_DIR / "wallpaper" / "assets"
KF_DIR = PROJECT_DIR / "review" / "keyframes"

REF_DEMON = SRC_DIR / "REF_01_恶魔定妆.png"
REF_HUMAN = SRC_DIR / "REF_02_人类礼服定妆.png"

TARGET_W, TARGET_H = 1672, 941

SKILL_SCRIPTS = Path(r"<WALLPAPER_WORKSPACE>\.agents\skills\anime-25d-wallpaper\scripts")
sys.path.insert(0, str(SKILL_SCRIPTS))
from qc_and_bleed import decontaminate_rgb, _lash_y_centroid  # noqa: E402


DEMON_ZIPS = [
    "xugou_b1_demon_scene.zip",
    "xugou_b2_demon_head.zip",
]
HUMAN_ZIPS = [
    "xugou_b3_human_scene.zip",
    "xugou_b4_human_head.zip",
]

DEMON_STACK = [
    "d_01_bg_clean.png",
    "d_04_tail_back.png",
    "d_05_hair_back.png",
    "d_06_body_torso.png",
    "d_07_ribbon_bell.png",
    "d_08_horns.png",
    "d_10_head_open.png",
    "d_15_hair_side_left.png",
    "d_16_hair_side_right.png",
    "d_17_hair_bangs.png",
    "d_03_fg_candles.png",
]

HUMAN_STACK = [
    "h_01_bg_clean.png",
    "h_03_bg_roses_ivy.png",
    "h_04_hair_back.png",
    "h_05_body_torso.png",
    "h_06_jewelry_bow.png",
    "h_08_head_open.png",
    "h_13_hair_side_left.png",
    "h_14_hair_side_right.png",
    "h_15_hair_bangs.png",
]


def unpack_zips() -> None:
    RAW_DIR.mkdir(parents=True, exist_ok=True)
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    KF_DIR.mkdir(parents=True, exist_ok=True)
    for zname in DEMON_ZIPS + HUMAN_ZIPS:
        zp = RAW_DIR / zname
        if not zp.exists():
            raise FileNotFoundError(f"Missing raw zip: {zp}")
        with zipfile.ZipFile(zp, "r") as zf:
            for member in zf.infolist():
                base = Path(member.filename).name
                if not base:
                    continue
                target = RAW_DIR / base
                target.write_bytes(zf.read(member.filename))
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
    """Smooth Reinhard-style per-channel linear tone fit (src -> ref) with safe contrast bounds."""
    gains = np.ones(3, dtype=np.float32)
    biases = np.zeros(3, dtype=np.float32)
    # Filter gross outlier pixels (e.g. inpainted/changed objects) while preserving genuine exposure shifts
    luma_s = 0.299 * src_pix[:, 0] + 0.587 * src_pix[:, 1] + 0.114 * src_pix[:, 2]
    luma_r = 0.299 * ref_pix[:, 0] + 0.587 * ref_pix[:, 1] + 0.114 * ref_pix[:, 2]
    med_shift = float(np.median(luma_r - luma_s))
    inlier = np.abs((luma_r - luma_s) - med_shift) <= 38.0
    if inlier.sum() > 200:
        s_in = src_pix[inlier]
        r_in = ref_pix[inlier]
    else:
        s_in, r_in = src_pix, ref_pix

    for ch in range(3):
        s = s_in[:, ch]
        r = r_in[:, ch]
        s_std = float(np.std(s))
        r_std = float(np.std(r))
        g = (r_std / max(s_std, 12.0)) if s_std > 12.0 else 1.0
        # Cap contrast gain tightly so colors never become neon or washed out
        g = float(np.clip(0.55 * g + 0.45, 0.76, 1.14))
        b = float(np.mean(r) - g * np.mean(s))
        b = float(np.clip(b, -95.0, 95.0))
        gains[ch] = g
        biases[ch] = b
    return gains, biases


def apply_affine_tone(arr: np.ndarray, gains: np.ndarray, biases: np.ndarray) -> np.ndarray:
    """Apply smooth per-channel linear tone mapping preserving pure black/white rolloff."""
    out = arr.copy()
    rgb = out[:, :, :3].astype(np.float32)
    # Linear mapped candidate
    mapped = rgb * gains[None, None, :] + biases[None, None, :]
    # Gentle soft-shoulder blend near 0 and 255 to preserve crisp blacks & highlights
    mapped = np.clip(mapped, 0.0, 255.0)
    if out.shape[2] == 4:
        w = np.clip(out[:, :, 3:4].astype(np.float32) / 255.0, 0.0, 1.0)
        # Apply full remap where opaque; still remap edge RGB cleanly for bleed
        out[:, :, :3] = np.clip(np.round(mapped), 0, 255).astype(np.uint8)
        _ = w
    else:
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
    full_mae = float(diff.mean())
    face_mae = float(diff[180:520, 620:1060].mean())
    return full_mae, face_mae


def harmonize_form(
    label_name: str,
    stack: list[str],
    head_chain: list[str],
    head_master: str,
    ref_rgb: np.ndarray,
    mae_thresh: float = 6.5,
) -> dict[str, np.ndarray]:
    """Load and tonally harmonize all non-depth/non-FX layers of one form against its master CG."""
    all_keys = list(dict.fromkeys(stack + head_chain))
    layers: dict[str, np.ndarray] = {}
    for k in all_keys:
        if k.endswith("bg_clean.png"):
            layers[k] = load_rgb(RAW_DIR / k)
        else:
            layers[k] = load_rgba(RAW_DIR / k)

    before_full, before_face = compute_composite_mae(layers[stack[0]], layers, stack, ref_rgb)
    print(f"\n=== [{label_name}] Tonal Harmonization (BEFORE: full MAE={before_full:.2f}, face MAE={before_face:.2f}) ===")

    # Compute unoccluded visible masks top-down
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

    # Optional: fit single shared head transform from head_master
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
        if k == head_master and mae > mae_thresh:
            g, b = fit_affine_tone(lay_pix, ref_pix)
            # Check improvement on head master
            remapped = np.clip(lay_pix * g[None, :] + b[None, :], 0.0, 255.0)
            new_mae = float(np.abs(remapped - ref_pix).mean())
            if new_mae < mae - 1.5:
                head_transform = (g, b)
                print(f"  [FIT-HEAD] {k:24s} MAE {mae:5.2f} -> {new_mae:5.2f}  gain={g.round(3).tolist()} bias={b.round(1).tolist()}")
            else:
                print(f"  [KEEP    ] {k:24s} MAE {mae:5.2f}")
        elif k.endswith("bg_clean.png"):
            # BG has large inpainted regions; fit ONLY on strong-agreement pixels where structure matches
            # Use conservative gain/bias to gently match exposure without distorting inpainted stonework/sky
            if mae > mae_thresh:
                g, b = fit_affine_tone(lay_pix, ref_pix)
                # Blend gently toward identity (60%) for clean backgrounds so darks don't crush
                g_bg = 0.65 * g + 0.35
                b_bg = float_vec = 0.65 * b
                remapped = np.clip(lay_pix * g_bg[None, :] + b_bg[None, :], 0.0, 255.0)
                new_mae = float(np.abs(remapped - ref_pix).mean())
                if new_mae < mae - 0.8:
                    layers[k] = apply_affine_tone(arr, g_bg, b_bg)
                    print(f"  [FIT-BG  ] {k:24s} MAE {mae:5.2f} -> {new_mae:5.2f}  gain={g_bg.round(3).tolist()} bias={float_vec.round(1).tolist()}")
                else:
                    print(f"  [KEEP-BG ] {k:24s} MAE {mae:5.2f}")
        elif k in ("h_03_bg_roses_ivy.png",):
            # Roses/ivy layer has soft edge glow & slight exposure shift vs bright background
            if mae > mae_thresh:
                g, b = fit_affine_tone(lay_pix, ref_pix)
                g_r = 0.70 * g + 0.30
                b_r = 0.70 * b
                remapped = np.clip(lay_pix * g_r[None, :] + b_r[None, :], 0.0, 255.0)
                new_mae = float(np.abs(remapped - ref_pix).mean())
                if new_mae < mae - 1.5:
                    layers[k] = apply_affine_tone(arr, g_r, b_r)
                    print(f"  [FIT     ] {k:24s} MAE {mae:5.2f} -> {new_mae:5.2f}  gain={g_r.round(3).tolist()} bias={b_r.round(1).tolist()}")
                else:
                    print(f"  [KEEP    ] {k:24s} MAE {mae:5.2f}")
        elif mae > mae_thresh:
            g, b = fit_affine_tone(lay_pix, ref_pix)
            remapped = np.clip(lay_pix * g[None, :] + b[None, :], 0.0, 255.0)
            new_mae = float(np.abs(remapped - ref_pix).mean())
            if new_mae < mae - 1.2:
                layers[k] = apply_affine_tone(arr, g, b)
                print(f"  [FIT     ] {k:24s} MAE {mae:5.2f} -> {new_mae:5.2f}  gain={g.round(3).tolist()} bias={b.round(1).tolist()}")
            else:
                print(f"  [KEEP    ] {k:24s} MAE {mae:5.2f}")
        else:
            print(f"  [OK      ] {k:24s} MAE {mae:5.2f}")

    # Apply the EXACT same head transform to the entire 5-layer eye/head chain!
    if head_transform is not None:
        g, b = head_transform
        for hk in head_chain:
            layers[hk] = apply_affine_tone(layers[hk], g, b)
        print(f"  [LOCKED  ] Applied shared head transform to all {len(head_chain)} head/eye layers: {head_chain}")

    after_full, after_face = compute_composite_mae(layers[stack[0]], layers, stack, ref_rgb)
    print(f"=== [{label_name}] Tonal Harmonization (AFTER : full MAE={after_full:.2f}, face MAE={after_face:.2f}) ===")
    return layers


def intersect_head_jaw(layers: dict[str, np.ndarray], jaw_keys: list[str], y_cut: int = 395) -> None:
    shared_a = np.minimum.reduce([layers[k][:, :, 3] for k in jaw_keys])
    for k in jaw_keys:
        a_out = layers[k][:, :, 3].copy()
        a_out[y_cut:, :] = np.minimum(a_out[y_cut:, :], shared_a[y_cut:, :])
        layers[k][:, :, 3] = a_out


def build_eye_mask(
    label_name: str,
    head_open: np.ndarray,
    head_sclera: np.ndarray,
    iris: np.ndarray,
    out_path: Path,
    dark_scene: bool = False,
) -> np.ndarray:
    """Build pixel-exact, notch-free interior eye opening mask strictly below upper eyelashes."""
    rgb_open = head_open[:, :, :3].astype(np.float32)
    rgb_sclera = head_sclera[:, :, :3].astype(np.float32)
    luma_scl = 0.299 * rgb_sclera[:, :, 0] + 0.587 * rgb_sclera[:, :, 1] + 0.114 * rgb_sclera[:, :, 2]
    diff = np.max(np.abs(rgb_open - rgb_sclera), axis=2)

    ia = iris[:, :, 3] > 30
    ys, xs = np.where(ia)
    if len(xs) == 0:
        raise RuntimeError(f"[{label_name}] iris has no visible pixels!")
    x_mid = int(round((int(xs.min()) + int(xs.max())) * 0.5))

    mask = np.zeros((TARGET_H, TARGET_W), dtype=np.float32)
    eye_boxes = []
    for side, x_lo, x_hi in [("left", int(xs.min()) - 42, x_mid - 6), ("right", x_mid + 6, int(xs.max()) + 42)]:
        sub_ia = ia[:, max(0, x_lo) : min(TARGET_W, x_hi)]
        sy, sx = np.where(sub_ia)
        if not len(sx):
            continue
        ix0 = max(0, x_lo) + int(sx.min())
        ix1 = max(0, x_lo) + int(sx.max())
        iy0 = int(sy.min())
        iy1 = int(sy.max())
        rx0 = max(0, ix0 - 38)
        rx1 = min(TARGET_W, ix1 + 38)
        ry0 = max(0, iy0 - 24)
        ry1 = min(TARGET_H, iy1 + 22)
        seed_xy = (int((ix0 + ix1) * 0.5), int((iy0 + iy1) * 0.5))
        eye_boxes.append((side, rx0, rx1, ry0, ry1, seed_xy, (ix0, iy0, ix1, iy1)))

    for side, x0, x1, y0, y1, seed_xy, (ix0, iy0, ix1, iy1) in eye_boxes:
        roi_luma = luma_scl[y0:y1, x0:x1]
        roi_diff = diff[y0:y1, x0:x1]
        roi_alpha = head_sclera[y0:y1, x0:x1, 3]
        h_roi, w_roi = roi_luma.shape

        valid = roi_alpha > 180
        # Estimate sclera brightness & whiteness strictly inside the iris hole (where open != sclera)
        hole = (roi_diff > 14.0) & valid
        if hole.sum() > 200:
            sclera_med = float(np.percentile(roi_luma[hole], 55))
            sclera_hi = float(np.percentile(roi_luma[hole], 90))
            # Sclera is cooler/less pinkish-warm than adjacent cheek skin!
            roi_rb = (rgb_sclera[y0:y1, x0:x1, 0] - rgb_sclera[y0:y1, x0:x1, 2])
            sclera_rb_med = float(np.median(roi_rb[hole]))
        else:
            sclera_med = float(np.percentile(roi_luma[valid], 82)) if np.any(valid) else 220.0
            sclera_hi = sclera_med * 1.04
            roi_rb = (rgb_sclera[y0:y1, x0:x1, 0] - rgb_sclera[y0:y1, x0:x1, 2])
            sclera_rb_med = 0.0

        # Upper eyelashes are distinctly darker than sclera
        lash_thr = sclera_med * (0.62 if dark_scene else 0.72)
        # Sclera pixels must be bright AND non-skin-colored (chroma near neutral sclera, not warm cheek skin)
        chroma_ok = (roi_rb <= sclera_rb_med + (18.0 if dark_scene else 14.0))
        bright_sclera = (roi_luma >= sclera_med * 0.88) & chroma_ok & valid
        iris_zone = (roi_diff > 12.0) & (roi_luma >= lash_thr) & valid
        candidate = (bright_sclera | iris_zone).astype(np.uint8)

        rel_iy0 = iy0 - y0
        rel_iy1 = iy1 - y0
        rel_ix0 = ix0 - x0
        rel_ix1 = ix1 - x0
        mid_iris_y = int(round((rel_iy0 + rel_iy1) * 0.5))

        # Tight elliptical anatomical eye-opening clamp so NO rectangular tab can ever leak onto cheek skin
        yy, xx = np.mgrid[0:h_roi, 0:w_roi]
        ecx = (rel_ix0 + rel_ix1) * 0.5
        ecy = (rel_iy0 + rel_iy1) * 0.5 + 1.5
        erx = (rel_ix1 - rel_ix0) * 0.5 + 19.0
        ery = (rel_iy1 - rel_iy0) * 0.5 + 3.5
        anat_ellipse = (((xx - ecx) / max(erx, 1.0)) ** 2 + ((yy - ecy) / max(ery, 1.0)) ** 2) <= 1.0

        lower_wall = np.zeros_like(candidate)
        for cx in range(w_roi):
            col_l = roi_luma[:, cx]
            upper_dark = np.where((np.arange(h_roi) < max(mid_iris_y - 4, rel_iy0 + 14)) & (col_l < lash_thr))[0]
            if len(upper_dark):
                top_y = int(upper_dark.max()) + 1
            else:
                diff_col = np.where(roi_diff[:, cx] > 12.0)[0]
                top_y = int(diff_col.min()) if len(diff_col) else h_roi
            # Stop cleanly at the lower lid edge (dark lash line, lower skin transition, or bottom of candidate)
            bot_dark = np.where((np.arange(h_roi) > max(top_y + 8, mid_iris_y + 8)) & (col_l < sclera_med * 0.78))[0]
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
        sx, sy = seed_xy[0] - x0, seed_xy[1] - y0
        _, labels = cv2.connectedComponents(allowed, connectivity=4)
        seed_label = int(labels[sy, sx])
        if seed_label == 0:
            patch = labels[max(0, sy - 10) : sy + 11, max(0, sx - 10) : sx + 11]
            vals, counts = np.unique(patch, return_counts=True)
            nz = vals > 0
            if np.any(nz):
                seed_label = int(vals[nz][np.argmax(counts[nz])])

        if seed_label > 0:
            eye_comp = (labels == seed_label).astype(np.uint8)
        else:
            eye_comp = ((roi_diff > 14.0) & valid & anat_ellipse).astype(np.uint8)

        eye_comp = cv2.morphologyEx(eye_comp, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (9, 7)))
        # Keep 1px buffer strictly below upper eyelash ridge
        shifted_down = np.roll(eye_comp, 1, axis=0)
        shifted_down[0, :] = 0
        eye_comp = eye_comp & shifted_down

        eye_soft = gaussian_filter(eye_comp.astype(np.float32), sigma=0.85)
        dark_lash_gate = np.clip((roi_luma - lash_thr * 0.85) / max(lash_thr * 0.22, 12.0), 0.0, 1.0)
        eye_soft = np.clip(eye_soft * dark_lash_gate, 0.0, 1.0)
        mask[y0:y1, x0:x1] = np.maximum(mask[y0:y1, x0:x1], eye_soft)
        print(f"  [EYE_MASK:{label_name}:{side}] roi=[{x0},{y0},{x1},{y1}] iris=[{ix0},{iy0},{ix1},{iy1}] px={(eye_comp > 0).sum()} sclera_med={sclera_med:.1f} lash_thr={lash_thr:.1f}")

    mask_u8 = np.clip(np.round(mask * 255.0), 0, 255).astype(np.uint8)
    Image.fromarray(mask_u8, mode="L").save(out_path, optimize=True)
    return mask


def harmonize_iris(head_open: np.ndarray, iris_in: np.ndarray, eye_mask: np.ndarray, label_name: str) -> np.ndarray:
    iris = iris_in.astype(np.float32)
    core = (iris[:, :, 3] > 220) & (eye_mask > 0.7)
    if np.any(core):
        mean_open = head_open[:, :, :3].astype(np.float32)[core].mean(axis=0)
        mean_iris = iris[:, :, :3][core].mean(axis=0)
        delta = np.clip(mean_open - mean_iris, -16.0, 16.0)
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
        blurred = gaussian_filter(buf, sigma=(sigma, sigma, 0.0))
        a_out = np.clip(blurred[:, :, 3] * alpha_gain, 0.0, 1.0)
        rgb_out = np.where(
            blurred[:, :, 3:4] > 1e-4,
            blurred[:, :, :3] / np.maximum(blurred[:, :, 3:4], 1e-4),
            248.0,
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
            atlas_mid[r * cell_size : (r + 1) * cell_size, c * cell_size : (c + 1) * cell_size] = bake(crop, cell_size * 0.68, 3.8, 1.25)
            atlas_bokeh[r * cell_size : (r + 1) * cell_size, c * cell_size : (c + 1) * cell_size] = bake(crop, cell_size * 0.49, 13.5, 1.55)

    stem = sheet_path.stem.replace("_sheet", "")
    save_rgba(decontaminate_rgb(atlas_mid, iterations=6), out_dir / f"{stem}_atlas.png")
    save_rgba(decontaminate_rgb(atlas_bokeh, iterations=6), out_dir / f"{stem}_bokeh_atlas.png")
    print(f"[ATLAS] {stem}_atlas.png + {stem}_bokeh_atlas.png")


def measure_eye_metrics(label_name: str, open_im: np.ndarray, sclera_im: np.ndarray, iris_im: np.ndarray, half_im: np.ndarray, closed_im: np.ndarray, mask_u8: np.ndarray) -> dict:
    labeled, num_feat = label(mask_u8 > 128)
    raw_comps = []
    for cid in range(1, num_feat + 1):
        ys, xs = np.where(labeled == cid)
        if len(xs):
            raw_comps.append((len(xs), float(xs.mean()), int(xs.min()), int(ys.min()), int(xs.max()), int(ys.max())))
    max_area = max(c[0] for c in raw_comps)
    comps = sorted([c for c in raw_comps if c[0] >= max(16, int(max_area * 0.05))], key=lambda c: c[1])

    all_x0 = min(c[2] for c in comps)
    all_y0 = min(c[3] for c in comps)
    all_x1 = max(c[4] for c in comps)
    all_y1 = max(c[5] for c in comps)

    per_eye = []
    d1_list, d2_list = [], []
    for idx, (_, _, mx0, my0, mx1, my1) in enumerate(comps):
        mw, mh = mx1 - mx0 + 1, my1 - my0 + 1
        pad_x = max(8, int(round(mw * 0.25)))
        sx0 = max(0, mx0 - pad_x)
        sx1 = min(TARGET_W, mx1 + pad_x + 1)
        if idx > 0:
            sx0 = max(sx0, (comps[idx - 1][4] + mx0) // 2)
        if idx + 1 < len(comps):
            sx1 = min(sx1, (mx1 + comps[idx + 1][2]) // 2)
        ly0 = max(0, my0 - max(10, int(round(mh * 0.45))))
        ly1 = min(TARGET_H, my1 + max(4, int(round(mh * 0.12))) + 1)

        ia = iris_im[ly0:ly1, sx0:sx1, 3] > 30
        iy, ix = np.where(ia)
        iris_box = [sx0 + int(ix.min()), ly0 + int(iy.min()), sx0 + int(ix.max()), ly0 + int(iy.max())] if len(ix) else None
        open_sub = open_im[ly0:ly1, sx0:sx1, :3].astype(np.float32)
        sclera_sub = sclera_im[ly0:ly1, sx0:sx1, :3].astype(np.float32)
        half_sub = half_im[ly0:ly1, sx0:sx1, :3].astype(np.float32)
        closed_sub = closed_im[ly0:ly1, sx0:sx1, :3].astype(np.float32)
        alpha_ok = (open_im[ly0:ly1, sx0:sx1, 3] > 180) & (half_im[ly0:ly1, sx0:sx1, 3] > 180) & (closed_im[ly0:ly1, sx0:sx1, 3] > 180)

        y_open = _lash_y_centroid(sclera_sub, np.linalg.norm(sclera_sub - closed_sub, axis=2), alpha_ok, ly0, mh)
        y_half = _lash_y_centroid(half_sub, np.linalg.norm(half_sub - open_sub, axis=2), alpha_ok, ly0, mh)
        y_closed = _lash_y_centroid(closed_sub, np.linalg.norm(closed_sub - open_sub, axis=2), alpha_ok, ly0, mh)
        d1 = float(y_half - y_open)
        d2 = float(y_closed - y_half)
        d1_list.append(d1)
        d2_list.append(d2)
        cx, cy = float(sx0 + ix.mean()), float(ly0 + iy.mean())
        per_eye.append({"mask": [mx0, my0, mx1, my1], "iris": iris_box, "irisCenter": [round(cx, 2), round(cy, 2)], "d1": round(d1, 2), "d2": round(d2, 2)})

    shift1 = float(np.clip(np.mean(d1_list), 6.0, 32.0))
    shift2 = float(np.clip(np.mean(d2_list), 6.0, 36.0))
    metrics = {
        "roiX0": max(0, all_x0 - 26),
        "roiX1": min(TARGET_W, all_x1 + 26),
        "roiY0": max(0, all_y0 - 32),
        "roiY1": min(TARGET_H, all_y1 + 22),
        "lidY0": max(0, all_y0 - 28),
        "lidY1": max(0, all_y0 - 6),
        "lidY2": min(TARGET_H, all_y1 + 2),
        "lidY3": min(TARGET_H, all_y1 + 20),
        "shift1Px": round(shift1, 2),
        "shift2Px": round(shift2, 2),
        "eyes": per_eye,
    }
    print(f"[EYE_METRICS:{label_name}] roi=({metrics['roiX0']},{metrics['roiY0']}..{metrics['roiX1']},{metrics['roiY1']}) shift1={shift1:.2f}px shift2={shift2:.2f}px")
    for i, e in enumerate(per_eye):
        print(f"   eye{i}: mask={e['mask']} iris={e['iris']} center={e['irisCenter']} d1={e['d1']} d2={e['d2']}")
    return metrics


def build_verify_sheet(label_name: str, src_rgb: np.ndarray, layers_order: list[str], head_open_k: str, head_half_k: str, head_closed_k: str, eye_mask: np.ndarray, out_path: Path) -> None:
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

    # Panel 3: Split Half (left) / Closed (right) inside face crop
    fbox = (600, 175, 1080, 465)
    half_crop = np.array(c_half.crop(fbox))
    closed_crop = np.array(c_closed.crop(fbox))
    split = np.hstack([half_crop[:, :240], closed_crop[:, 240:]])
    panel3 = Image.fromarray(split).resize((836, 470), Image.Resampling.LANCZOS)

    # Panel 4: Green overlay of eye_mask over head_open face crop
    h_arr = np.array(c_open.crop(fbox)).astype(np.float32)
    m_crop = eye_mask[fbox[1]:fbox[3], fbox[0]:fbox[2]]
    overlay = h_arr.copy()
    overlay[:, :, 1] = np.clip(overlay[:, :, 1] * (1.0 - 0.55 * m_crop) + 255.0 * 0.55 * m_crop, 0, 255)
    overlay[:, :, 0] = overlay[:, :, 0] * (1.0 - 0.35 * m_crop)
    overlay[:, :, 2] = overlay[:, :, 2] * (1.0 - 0.35 * m_crop)
    panel4 = Image.fromarray(overlay.astype(np.uint8)).resize((836, 470), Image.Resampling.LANCZOS)

    sheet = Image.new("RGB", (836 * 2 + 8, 470 * 2 + 8), (24, 20, 30))
    sheet.paste(orig.resize((836, 470), Image.Resampling.LANCZOS), (0, 0))
    sheet.paste(c_open.resize((836, 470), Image.Resampling.LANCZOS), (844, 0))
    sheet.paste(panel3, (0, 478))
    sheet.paste(panel4, (844, 478))
    sheet.save(out_path, optimize=True)
    print(f"[VERIFY] Saved {out_path.name}")


def build_align_sheet(demon_metrics: dict, human_metrics: dict, out_path: Path) -> dict:
    dL = np.array(demon_metrics["eyes"][0]["irisCenter"], dtype=np.float64)
    dR = np.array(demon_metrics["eyes"][1]["irisCenter"], dtype=np.float64)
    hL = np.array(human_metrics["eyes"][0]["irisCenter"], dtype=np.float64)
    hR = np.array(human_metrics["eyes"][1]["irisCenter"], dtype=np.float64)
    vd = dR - dL
    vh = hR - hL
    scale = float(np.linalg.norm(vh) / np.linalg.norm(vd))
    rot_rad = float(np.arctan2(vh[1], vh[0]) - np.arctan2(vd[1], vd[0]))
    d_mid = (dL + dR) * 0.5
    h_mid = (hL + hR) * 0.5

    # Warp Demon composite into Human coordinate frame
    def comp_full(order: list[str]) -> np.ndarray:
        c = Image.open(OUT_DIR / order[0]).convert("RGBA")
        for fn in order[1:]:
            c = Image.alpha_composite(c, Image.open(OUT_DIR / fn).convert("RGBA"))
        return np.array(c.convert("RGB"), dtype=np.uint8)

    d_comp = comp_full(DEMON_STACK)
    h_comp = comp_full(HUMAN_STACK)
    M = cv2.getRotationMatrix2D((float(d_mid[0]), float(d_mid[1])), -np.degrees(rot_rad), scale)
    M[0, 2] += float(h_mid[0] - d_mid[0])
    M[1, 2] += float(h_mid[1] - d_mid[1])
    d_warped = cv2.warpAffine(d_comp, M, (TARGET_W, TARGET_H), flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)

    blend50 = np.clip(d_warped.astype(np.float32) * 0.5 + h_comp.astype(np.float32) * 0.5, 0, 255).astype(np.uint8)
    # Show full-frame 50/50 blend (left) + tight face zoom 50/50 blend (right)
    fbox = (580, 140, 1110, 520)
    left = Image.fromarray(blend50).resize((836, 470), Image.Resampling.LANCZOS)
    right = Image.fromarray(blend50).crop(fbox).resize((836, 470), Image.Resampling.LANCZOS)
    # Also draw red/cyan anaglyph edge overlay on face crop at bottom
    dg = cv2.cvtColor(d_warped[fbox[1]:fbox[3], fbox[0]:fbox[2]], cv2.COLOR_RGB2GRAY)
    hg = cv2.cvtColor(h_comp[fbox[1]:fbox[3], fbox[0]:fbox[2]], cv2.COLOR_RGB2GRAY)
    anag = np.zeros((dg.shape[0], dg.shape[1], 3), dtype=np.uint8)
    anag[:, :, 0] = dg
    anag[:, :, 1] = hg
    anag[:, :, 2] = hg
    bottom_l = Image.fromarray(d_warped).crop(fbox).resize((836, 470), Image.Resampling.LANCZOS)
    bottom_r = Image.fromarray(anag).resize((836, 470), Image.Resampling.LANCZOS)

    sheet = Image.new("RGB", (836 * 2 + 8, 470 * 2 + 8), (24, 20, 30))
    sheet.paste(left, (0, 0))
    sheet.paste(right, (844, 0))
    sheet.paste(bottom_l, (0, 478))
    sheet.paste(bottom_r, (844, 478))
    sheet.save(out_path, optimize=True)
    align = {
        "scale": round(scale, 5),
        "rotRad": round(rot_rad, 5),
        "rotDeg": round(float(np.degrees(rot_rad)), 3),
        "dCenter": [round(float(d_mid[0]), 2), round(float(d_mid[1]), 2)],
        "hCenter": [round(float(h_mid[0]), 2), round(float(h_mid[1]), 2)],
    }
    print(f"[ALIGN] Demon -> Human similarity: {align}")
    return align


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


def main() -> None:
    unpack_zips()

    ref_d = load_rgb(REF_DEMON)
    ref_h = load_rgb(REF_HUMAN)

    d_head_chain = ["d_10_head_open.png", "d_11_head_sclera.png", "d_12_eyes_iris.png", "d_13_head_blink_half.png", "d_14_head_blink_closed.png"]
    h_head_chain = ["h_08_head_open.png", "h_09_head_sclera.png", "h_10_eyes_iris.png", "h_11_head_blink_half.png", "h_12_head_blink_closed.png"]

    d_layers = harmonize_form("DEMON", DEMON_STACK, d_head_chain, "d_10_head_open.png", ref_d, mae_thresh=6.5)
    h_layers = harmonize_form("HUMAN", HUMAN_STACK, h_head_chain, "h_08_head_open.png", ref_h, mae_thresh=6.5)

    # Intersect jaw alpha across all 4 face states per form
    intersect_head_jaw(d_layers, ["d_10_head_open.png", "d_11_head_sclera.png", "d_13_head_blink_half.png", "d_14_head_blink_closed.png"], y_cut=405)
    intersect_head_jaw(h_layers, ["h_08_head_open.png", "h_09_head_sclera.png", "h_11_head_blink_half.png", "h_12_head_blink_closed.png"], y_cut=405)

    # Build notch-free eye masks
    print("\n=== Building Eye Masks & Iris Harmonization ===")
    d_mask = build_eye_mask("DEMON", d_layers["d_10_head_open.png"], d_layers["d_11_head_sclera.png"], d_layers["d_12_eyes_iris.png"], OUT_DIR / "d_eye_mask.png", dark_scene=True)
    h_mask = build_eye_mask("HUMAN", h_layers["h_08_head_open.png"], h_layers["h_09_head_sclera.png"], h_layers["h_10_eyes_iris.png"], OUT_DIR / "h_eye_mask.png", dark_scene=False)

    d_layers["d_12_eyes_iris.png"] = harmonize_iris(d_layers["d_10_head_open.png"], d_layers["d_12_eyes_iris.png"], d_mask, "DEMON")
    h_layers["h_10_eyes_iris.png"] = harmonize_iris(h_layers["h_08_head_open.png"], h_layers["h_10_eyes_iris.png"], h_mask, "HUMAN")

    # Save RGB backgrounds, smoothed depth maps, and RGB-decontaminated RGBA layers
    print("\n=== Saving Cleaned Assets to wallpaper/assets/ ===")
    bboxes: dict[str, list[int]] = {}
    for layers_dict in (d_layers, h_layers):
        for k, arr in layers_dict.items():
            if k.endswith("bg_clean.png"):
                Image.fromarray(arr, mode="RGB").save(OUT_DIR / k, optimize=True)
            else:
                cleaned = decontaminate_rgb(arr, iterations=8)
                save_rgba(cleaned, OUT_DIR / k)
                bboxes[k] = tight_bbox(cleaned, pad=8)

    for depth_fn in ("d_02_bg_depth.png", "h_02_bg_depth.png"):
        im = Image.open(RAW_DIR / depth_fn).convert("L")
        if im.size != (TARGET_W, TARGET_H):
            im = im.resize((TARGET_W, TARGET_H), Image.Resampling.LANCZOS)
        sm = gaussian_filter(np.array(im, dtype=np.float32), sigma=12.0)
        Image.fromarray(np.clip(np.round(sm), 0, 255).astype(np.uint8), mode="L").save(OUT_DIR / depth_fn, optimize=True)
        print(f"[DEPTH] {depth_fn} smoothed (sigma=12.0)")

    # Build Dual-DoF FX atlases for both realms
    build_atlases(RAW_DIR / "d_09_fx_demon_sheet.png", OUT_DIR)
    build_atlases(RAW_DIR / "h_07_fx_dream_sheet.png", OUT_DIR)

    # Eye metrics
    print("\n=== Measuring Optical-Flow Blink Metrics ===")
    d_mask_u8 = np.clip(np.round(d_mask * 255.0), 0, 255).astype(np.uint8)
    h_mask_u8 = np.clip(np.round(h_mask * 255.0), 0, 255).astype(np.uint8)
    d_metrics = measure_eye_metrics("DEMON", d_layers["d_10_head_open.png"], d_layers["d_11_head_sclera.png"], d_layers["d_12_eyes_iris.png"], d_layers["d_13_head_blink_half.png"], d_layers["d_14_head_blink_closed.png"], d_mask_u8)
    h_metrics = measure_eye_metrics("HUMAN", h_layers["h_08_head_open.png"], h_layers["h_09_head_sclera.png"], h_layers["h_10_eyes_iris.png"], h_layers["h_11_head_blink_half.png"], h_layers["h_12_head_blink_closed.png"], h_mask_u8)

    # Verification sheets
    print("\n=== Building Verification Sheets ===")
    build_verify_sheet("DEMON", ref_d, DEMON_STACK, "d_10_head_open.png", "d_13_head_blink_half.png", "d_14_head_blink_closed.png", d_mask, KF_DIR / "prep_verify_demon.png")
    build_verify_sheet("HUMAN", ref_h, HUMAN_STACK, "h_08_head_open.png", "h_11_head_blink_half.png", "h_12_head_blink_closed.png", h_mask, KF_DIR / "prep_verify_human.png")
    align = build_align_sheet(d_metrics, h_metrics, KF_DIR / "prep_verify_align.png")

    meta = {"align": align, "demonEyes": d_metrics, "humanEyes": h_metrics, "bboxes": bboxes}
    meta_path = PROJECT_DIR / "scripts" / "measured_rig_meta.json"
    meta_path.write_text(json.dumps(meta, indent=2, ensure_ascii=False), encoding="utf-8")
    print(f"[META] Wrote {meta_path}")


if __name__ == "__main__":
    main()
