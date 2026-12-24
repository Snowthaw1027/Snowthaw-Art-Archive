"""Precision asset preprocessing & reference harmonization for v02_cg_a08_reality_glitch_girl."""

from pathlib import Path
import cv2
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter

ROOT = Path(r"<WALLPAPER_WORKSPACE>")
RAW_DIR = ROOT / "raw_layers"
SRC_CG = ROOT / "source" / "v02_cg_a08_reality_glitch_girl.png"
OUT_DIR = ROOT / "wallpaper" / "assets"
REVIEW_KF = ROOT / "review" / "keyframes"

TARGET_W, TARGET_H = 1672, 941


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


def decontaminate_rgb(rgba: np.ndarray, iterations: int = 8, alpha_thresh: int = 12) -> np.ndarray:
    """Bleed valid RGB values into transparent pixels to prevent WebGL linear-filter fringes."""
    out = rgba.copy()
    rgb = out[:, :, :3].astype(np.float32)
    alpha = out[:, :, 3]
    valid = alpha > alpha_thresh

    for _ in range(iterations):
        pad_rgb = np.pad(rgb, ((1, 1), (1, 1), (0, 0)), mode="edge")
        pad_val = np.pad(valid.astype(np.float32), ((1, 1), (1, 1)), mode="constant", constant_values=0.0)

        sum_rgb = np.zeros_like(rgb)
        cnt = np.zeros(valid.shape, dtype=np.float32)
        for dy in (-1, 0, 1):
            for dx in (-1, 0, 1):
                if dy == 0 and dx == 0:
                    continue
                w = pad_val[1 + dy : 1 + dy + rgb.shape[0], 1 + dx : 1 + dx + rgb.shape[1]]
                nbr = pad_rgb[1 + dy : 1 + dy + rgb.shape[0], 1 + dx : 1 + dx + rgb.shape[1]]
                sum_rgb += nbr * w[:, :, None]
                cnt += w

        fill = (~valid) & (cnt > 0)
        if not np.any(fill):
            break
        rgb[fill] = sum_rgb[fill] / cnt[fill, None]
        valid[fill] = True

    out[:, :, :3] = np.clip(np.round(rgb), 0, 255).astype(np.uint8)
    return out


def smoothstep(e0: float, e1: float, x: np.ndarray) -> np.ndarray:
    t = np.clip((x - e0) / (e1 - e0), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def clean_bg_right_halo(src_rgb: np.ndarray) -> np.ndarray:
    """Clean smeared grey-lavender inpainting halo outside right hair silhouette in 01_bg_clean."""
    bg = load_rgb(RAW_DIR / "01_bg_clean.png").astype(np.float32)

    # Mask around right-hair boundary halo: x in [1050..1245], y in [170..560]
    yy, xx = np.mgrid[0:TARGET_H, 0:TARGET_W].astype(np.float32)
    wx = smoothstep(1045.0, 1085.0, xx) * (1.0 - smoothstep(1205.0, 1255.0, xx))
    wy = smoothstep(160.0, 220.0, yy) * (1.0 - smoothstep(500.0, 580.0, yy))
    roi_w = wx * wy

    # Compare against local smoothed bright mist reference (brighter neighbors)
    bg_blur = gaussian_filter(bg, sigma=(10.0, 10.0, 0.0))
    luma = 0.299 * bg[:, :, 0] + 0.587 * bg[:, :, 1] + 0.114 * bg[:, :, 2]
    src_f = src_rgb.astype(np.float32)

    # Where bg is noticeably darker/greyer than adjacent misty window light (luma < 218 inside halo pocket)
    dark_halo = np.clip((218.0 - luma) / 55.0, 0.0, 1.0) * roi_w
    # Lift smoothly toward bright cool-lavender mist (preserving subtle background architecture)
    mist_target = np.maximum(bg_blur, np.array([204.0, 204.0, 220.0], dtype=np.float32))
    # Also gently blend any clean bright source mist pixels where x > 1130 (outside hair silhouette)
    outer_x = smoothstep(1135.0, 1185.0, xx) * wy
    target = mist_target * 0.65 + np.maximum(src_f, mist_target) * 0.35
    blend_w = np.clip(dark_halo * 0.58 + outer_x * 0.22, 0.0, 0.72)[:, :, None]

    out = bg * (1.0 - blend_w) + target * blend_w

    # Gentle dreamy misty depth wash over right-side background ruins (x > 1120) so they recede into haze
    right_mist_w = smoothstep(1120.0, 1290.0, xx)
    out_luma = 0.299 * out[:, :, 0] + 0.587 * out[:, :, 1] + 0.114 * out[:, :, 2]
    ruin_shadow = np.clip((195.0 - out_luma) / 75.0, 0.0, 1.0) * right_mist_w
    mist_blur = gaussian_filter(out, sigma=(2.2, 2.2, 0.0))
    out = out * (1.0 - right_mist_w[:, :, None] * 0.28) + mist_blur * (right_mist_w[:, :, None] * 0.28)
    out += ruin_shadow[:, :, None] * np.array([15.0, 15.0, 22.0], dtype=np.float32)[None, None, :]

    out_u8 = np.clip(np.round(out), 0, 255).astype(np.uint8)
    Image.fromarray(out_u8, mode="RGB").save(OUT_DIR / "01_bg_clean.png", optimize=True)
    return out_u8


def harmonize_back_hair(src_rgb: np.ndarray) -> np.ndarray:
    """Restore warm rose-lavender backlit glow & dissolve dark edge fringe on left strands."""
    arr = load_rgba(RAW_DIR / "03_hair_back.png").astype(np.float32)
    rgb = arr[:, :, :3]
    a = arr[:, :, 3]
    src_f = src_rgb.astype(np.float32)

    yy, xx = np.mgrid[0:TARGET_H, 0:TARGET_W].astype(np.float32)

    # 1. Left-side backlit rose-lavender glow lift (x < 780)
    left_w = 1.0 - smoothstep(460.0, 790.0, xx)
    # Match shadow floor & pastel-lavender tone on left backlit hair
    luma = 0.299 * rgb[:, :, 0] + 0.587 * rgb[:, :, 1] + 0.114 * rgb[:, :, 2]
    shadow_w = np.clip((185.0 - luma) / 95.0, 0.0, 1.0)
    rgb[:, :, 0] += left_w * (11.0 + 10.0 * shadow_w)
    rgb[:, :, 1] += left_w * (8.5 + 8.5 * shadow_w)
    rgb[:, :, 2] += left_w * (10.5 + 10.0 * shadow_w)

    # 2. Dissolve dark/grey fringe on semi-transparent left stray backlit strands (x < 680)
    stray_w = (1.0 - smoothstep(420.0, 690.0, xx)) * (a > 0) * (a < 238)
    edge_t = np.clip((238.0 - a) / 238.0, 0.0, 1.0) * stray_w
    bloom_col = np.array([248.0, 238.0, 252.0], dtype=np.float32)
    rgb = rgb * (1.0 - edge_t[:, :, None] * 0.72) + bloom_col[None, None, :] * (edge_t[:, :, None] * 0.72)

    # 3. Gently harmonize opaque back-hair midtones toward source CG where unobstructed on left
    unocc_left = (a > 220) & (xx > 340) & (xx < 720) & (yy > 220) & (yy < 760)
    if np.any(unocc_left):
        delta = np.percentile(src_f[unocc_left], 35, axis=0) - np.percentile(rgb[unocc_left], 35, axis=0)
        delta = np.clip(delta, -8.0, 16.0)
        rgb += delta[None, None, :] * (left_w[:, :, None] * 0.45)

    arr[:, :, :3] = np.clip(rgb, 0.0, 255.0)
    out = decontaminate_rgb(np.clip(np.round(arr), 0, 255).astype(np.uint8), iterations=8)
    save_rgba(out, OUT_DIR / "03_hair_back.png")
    return out


def harmonize_torso(src_rgb: np.ndarray) -> np.ndarray:
    """Lift crushed dark uniform fold shadows to match source CG's airy pastel navy."""
    arr = load_rgba(RAW_DIR / "04_body_torso.png").astype(np.float32)
    rgb = arr[:, :, :3]
    luma = 0.299 * rgb[:, :, 0] + 0.587 * rgb[:, :, 1] + 0.114 * rgb[:, :, 2]

    # Lift deep folds (luma < 125) gently toward cool periwinkle-lavender
    shadow_w = np.clip((130.0 - luma) / 70.0, 0.0, 1.0)
    rgb += shadow_w[:, :, None] * np.array([12.0, 11.0, 15.0], dtype=np.float32)[None, None, :]

    arr[:, :, :3] = np.clip(rgb, 0.0, 255.0)
    out = decontaminate_rgb(np.clip(np.round(arr), 0, 255).astype(np.uint8), iterations=8)
    save_rgba(out, OUT_DIR / "04_body_torso.png")
    return out


def restore_blue_streak_and_lift(arr_in: np.ndarray, src_rgb: np.ndarray, shadow_lift: float = 10.0) -> np.ndarray:
    """Softly lift deep shadows and restore crisp pastel-blue hair streak from source CG."""
    arr = arr_in.astype(np.float32)
    rgb = arr[:, :, :3]
    a = arr[:, :, 3]
    src_f = src_rgb.astype(np.float32)

    # 1. Soft shadow floor lift toward airy lavender
    luma = 0.299 * rgb[:, :, 0] + 0.587 * rgb[:, :, 1] + 0.114 * rgb[:, :, 2]
    sw = np.clip((155.0 - luma) / 75.0, 0.0, 1.0)
    rgb += sw[:, :, None] * np.array([shadow_lift * 0.92, shadow_lift * 0.88, shadow_lift * 1.15], dtype=np.float32)[None, None, :]

    # 2. Restore pastel-blue temple hair streak where source shows clear cool-blue chroma
    yy, xx = np.mgrid[0:TARGET_H, 0:TARGET_W].astype(np.float32)
    streak_roi = (xx >= 715) & (xx <= 885) & (yy >= 15) & (yy <= 345) & (a > 170)
    blue_chroma = src_f[:, :, 2] - src_f[:, :, 0]
    blue_mask = streak_roi & (blue_chroma > 18.0) & ((src_f[:, :, 2] - src_f[:, :, 1]) > 8.0)
    blue_w = gaussian_filter(blue_mask.astype(np.float32), sigma=1.1) * (a > 150)
    # Blend crisp luminous pastel-blue color from source
    rgb = rgb * (1.0 - blue_w[:, :, None] * 0.65) + src_f * (blue_w[:, :, None] * 0.65)

    arr[:, :, :3] = np.clip(rgb, 0.0, 255.0)
    return decontaminate_rgb(np.clip(np.round(arr), 0, 255).astype(np.uint8), iterations=8)


def process_side_hair_right(src_rgb: np.ndarray) -> np.ndarray:
    """Apply smooth top-crown fade and match misty rose-lavender luminance to source CG."""
    arr = load_rgba(RAW_DIR / "13_hair_side_right.png").astype(np.float32)
    src_f = src_rgb.astype(np.float32)

    yy = np.arange(TARGET_H, dtype=np.float32)[:, None]
    ramp = smoothstep(115.0, 235.0, yy)
    arr[:, :, 3] *= ramp

    rgb = arr[:, :, :3]
    a = arr[:, :, 3]
    # Measure luminance & color offset against source CG along the opaque right-side hair
    sample_mask = (a > 210) & (yy > 230) & (yy < 760)
    if np.any(sample_mask):
        # Match p25/p50 shadow-midtone luminance toward source's misty rose-lavender
        src_med = np.percentile(src_f[sample_mask], 35, axis=0)
        cur_med = np.percentile(rgb[sample_mask], 35, axis=0)
        shift = np.clip(src_med - cur_med, -10.0, 34.0)
        luma = 0.299 * rgb[:, :, 0] + 0.587 * rgb[:, :, 1] + 0.114 * rgb[:, :, 2]
        shadow_w = np.clip((185.0 - luma) / 110.0, 0.25, 1.0)
        rgb = np.clip(rgb + shift[None, None, :] * shadow_w[:, :, None] * 0.85, 0.0, 255.0)

    arr[:, :, :3] = rgb
    out = decontaminate_rgb(np.clip(np.round(arr), 0, 255).astype(np.uint8), iterations=8)
    save_rgba(out, OUT_DIR / "13_hair_side_right.png")
    return out


def build_chin_keep_mask(h06: np.ndarray) -> np.ndarray:
    """Build smooth [0..1] mask keeping face ON and ABOVE the dark jaw/chin line, removing neck stub."""
    rgb = h06[:, :, :3].astype(np.float32)
    alpha = h06[:, :, 3].astype(np.float32) / 255.0
    luma = 0.299 * rgb[:, :, 0] + 0.587 * rgb[:, :, 1] + 0.114 * rgb[:, :, 2]

    xs_pts, ys_pts = [], []
    for x in range(794, 932):
        y_est = 323.0 + (x - 794) * (409.0 - 323.0) / (925.0 - 794.0)
        y0, y1 = max(310, int(y_est - 10)), min(430, int(y_est + 10))
        col_luma, col_a = luma[y0:y1, x], alpha[y0:y1, x]
        valid = col_a > 0.5
        if np.any(valid):
            masked_luma = np.where(valid, col_luma, 255.0)
            idx = int(np.argmin(masked_luma))
            if masked_luma[idx] < 185.0:
                xs_pts.append(float(x))
                ys_pts.append(float(y0 + idx))

    poly = np.poly1d(np.polyfit(np.array(xs_pts), np.array(ys_pts), deg=2))
    keep = np.ones((TARGET_H, TARGET_W), dtype=np.float32)
    yy = np.arange(TARGET_H, dtype=np.float32)[:, None]

    for x in range(796, 927):
        y_cut = float(poly(x)) + 1.4
        col_mask = np.clip((y_cut + 0.65 - yy[:, 0]) / 1.3, 0.0, 1.0)
        keep[:, x] = np.minimum(keep[:, x], col_mask)

    keep[418:, :940] = 0.0
    return keep


def clean_closed_blink_left_eyelid(arr: np.ndarray) -> np.ndarray:
    """Smooth out faint grey smudge above left closed eyelash in 10_head_blink_closed."""
    out = arr.astype(np.float32)
    rgb = out[:, :, :3]
    # Inspect clean forehead skin color just above left eyebrow/lid (x=835..875, y=224..234)
    skin_ref = np.median(rgb[222:232, 835:875], axis=(0, 1))

    # Left eyelid crease/smudge zone strictly above closed lash (x=796..908, y=236..253)
    # Keep crisp crease stroke around y=229..235 and main lash below y=253 intact!
    roi = rgb[236:253, 796:908]
    luma = 0.299 * roi[:, :, 0] + 0.587 * roi[:, :, 1] + 0.114 * roi[:, :, 2]
    # Any grayish smudge darker than soft eyelid skin (luma < 214) that is NOT the main dark lash (y < 252)
    yy, xx = np.mgrid[236:253, 796:908].astype(np.float32)
    # Fade smoothly near outer corner x=798..815 and right above lash y=248..253
    wy = (1.0 - smoothstep(247.0, 253.0, yy)) * smoothstep(236.0, 240.0, yy)
    wx = smoothstep(797.0, 808.0, xx) * (1.0 - smoothstep(898.0, 908.0, xx))
    smudge = np.clip((218.0 - luma) / 35.0, 0.0, 1.0) * wy * wx * 0.65
    rgb[236:253, 796:908] = roi * (1.0 - smudge[:, :, None]) + skin_ref[None, None, :] * smudge[:, :, None]

    out[:, :, :3] = np.clip(rgb, 0.0, 255.0)
    return np.clip(np.round(out), 0, 255).astype(np.uint8)


def apply_chin_cut_to_heads(keep_mask: np.ndarray) -> dict[str, np.ndarray]:
    head_files = [
        "06_head_open.png",
        "07_head_sclera.png",
        "09_head_blink_half.png",
        "10_head_blink_closed.png",
    ]
    out_heads = {}
    for fn in head_files:
        arr = load_rgba(RAW_DIR / fn)
        new_a = arr[:, :, 3].astype(np.float32) * keep_mask
        arr[:, :, 3] = np.clip(np.round(new_a), 0, 255).astype(np.uint8)
        if fn == "10_head_blink_closed.png":
            arr = clean_closed_blink_left_eyelid(arr)
        arr = decontaminate_rgb(arr, iterations=8)
        save_rgba(arr, OUT_DIR / fn)
        out_heads[fn] = arr
    return out_heads


def build_eye_mask(h06: np.ndarray, h07: np.ndarray) -> np.ndarray:
    """Create pixel-exact, notch-free interior eye opening mask strictly below upper eyelashes."""
    rgb06 = h06[:, :, :3].astype(np.float32)
    rgb07 = h07[:, :, :3].astype(np.float32)
    luma07 = 0.299 * rgb07[:, :, 0] + 0.587 * rgb07[:, :, 1] + 0.114 * rgb07[:, :, 2]
    diff = np.max(np.abs(rgb06 - rgb07), axis=2)
    mask = np.zeros((TARGET_H, TARGET_W), dtype=np.float32)

    rois = [
        ("left", 805, 922, 228, 304, (870, 268)),
        ("right", 988, 1060, 228, 304, (1022, 266)),
    ]

    for _, x0, x1, y0, y1, seed_xy in rois:
        roi_luma = luma07[y0:y1, x0:x1]
        roi_diff = diff[y0:y1, x0:x1]
        roi_alpha = h07[y0:y1, x0:x1, 3]

        bright_sclera = (roi_luma >= 182.0) & (roi_alpha > 180)
        iris_zone = (roi_diff > 12.0) & (roi_luma >= 170.0) & (roi_alpha > 180)
        candidate = (bright_sclera | iris_zone).astype(np.uint8)

        r_ch = rgb07[y0:y1, x0:x1, 0]
        b_ch = rgb07[y0:y1, x0:x1, 2]
        cool_sclera = (b_ch - r_ch) > -14.0
        dy_pts, _ = np.where(roi_diff > 10.0)
        max_iris_y = int(dy_pts.max()) if len(dy_pts) else 65

        h_roi, w_roi = roi_luma.shape
        lower_wall = np.zeros_like(candidate)
        for cx in range(w_roi):
            col_l = roi_luma[:, cx]
            col_cool = cool_sclera[:, cx]
            upper_dark = np.where((np.arange(h_roi) < 42) & (col_l < 176.0))[0]
            top_y = int(upper_dark.max()) + 1 if len(upper_dark) else 25
            bot_candidates = np.where((np.arange(h_roi) > max(top_y + 8, 45)) & ((col_l < 204.0) | (~col_cool)))[0]
            bot_y = int(bot_candidates.min()) if len(bot_candidates) else min(h_roi - 2, max_iris_y + 1)
            bot_y = min(bot_y, max_iris_y + 1)
            if bot_y > top_y + 2:
                lower_wall[top_y:bot_y, cx] = 1

        allowed = ((candidate > 0) & (lower_wall > 0)).astype(np.uint8)
        sx, sy = seed_xy[0] - x0, seed_xy[1] - y0
        _, labels = cv2.connectedComponents(allowed, connectivity=4)
        seed_label = labels[sy, sx]
        if seed_label == 0:
            vals, counts = np.unique(labels[max(0, sy - 6) : sy + 7, max(0, sx - 6) : sx + 7], return_counts=True)
            nonzero = vals > 0
            seed_label = int(vals[nonzero][np.argmax(counts[nonzero])])

        eye_comp = (labels == seed_label).astype(np.uint8)
        eye_comp = cv2.morphologyEx(eye_comp, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (9, 5)))
        shifted_down = np.roll(eye_comp, 1, axis=0)
        shifted_down[0, :] = 0
        eye_comp = eye_comp & shifted_down

        eye_soft = gaussian_filter(eye_comp.astype(np.float32), sigma=0.85)
        dark_lash = np.clip((roi_luma - 154.0) / 28.0, 0.0, 1.0)
        eye_soft = np.clip(eye_soft * dark_lash, 0.0, 1.0)
        mask[y0:y1, x0:x1] = np.maximum(mask[y0:y1, x0:x1], eye_soft)

    mask_u8 = np.clip(np.round(mask * 255.0), 0, 255).astype(np.uint8)
    Image.fromarray(mask_u8, mode="L").save(OUT_DIR / "eye_mask.png", optimize=True)
    return mask


def harmonize_iris(h06: np.ndarray, eye_mask: np.ndarray) -> np.ndarray:
    """Match 08_eyes_iris color tone exactly to 06_head_open."""
    iris = load_rgba(RAW_DIR / "08_eyes_iris.png").astype(np.float32)
    core = (iris[:, :, 3] > 220) & (eye_mask > 0.7)
    if np.any(core):
        mean06 = h06[:, :, :3].astype(np.float32)[core].mean(axis=0)
        mean08 = iris[:, :, :3][core].mean(axis=0)
        delta = mean06 - mean08
        w = np.clip(iris[:, :, 3:4] / 255.0, 0.0, 1.0)
        iris[:, :, :3] = np.clip(iris[:, :, :3] + delta[None, None, :] * w, 0.0, 255.0)
    out = decontaminate_rgb(np.clip(np.round(iris), 0, 255).astype(np.uint8), iterations=8)
    save_rgba(out, OUT_DIR / "08_eyes_iris.png")
    return out


def build_petals_atlases() -> None:
    """Build crisp-soft midground petal atlas + true Gaussian shallow-DoF foreground bokeh atlas."""
    src = Image.open(RAW_DIR / "14_fx_petals_sheet.png").convert("RGBA")
    arr = np.array(src, dtype=np.uint8)
    sh, sw = arr.shape[:2]
    cw, ch = sw // 4, sh // 2

    cell_size = 256
    atlas_mid = np.zeros((cell_size * 2, cell_size * 4, 4), dtype=np.uint8)
    atlas_bokeh = np.zeros((cell_size * 2, cell_size * 4, 4), dtype=np.uint8)

    for r in range(2):
        for c in range(4):
            cell = arr[r * ch : (r + 1) * ch, c * cw : (c + 1) * cw]
            ys, xs = np.where(cell[:, :, 3] > 6)
            if not len(xs):
                continue
            y0, y1 = int(ys.min()), int(ys.max()) + 1
            x0, x1 = int(xs.min()), int(xs.max()) + 1
            crop = Image.fromarray(cell[y0:y1, x0:x1], mode="RGBA")
            bw, bh = crop.size

            # 1. Midground soft-focus petal (176x176 inside 256x256 with >=40px margin, sigma=4.8)
            sc_m = min(176.0 / bw, 176.0 / bh)
            nw_m, nh_m = max(1, int(round(bw * sc_m))), max(1, int(round(bh * sc_m)))
            res_m = np.array(crop.resize((nw_m, nh_m), Image.Resampling.LANCZOS), dtype=np.float32)
            cell_m = np.zeros((cell_size, cell_size, 4), dtype=np.float32)
            ox_m = (cell_size - nw_m) // 2
            oy_m = (cell_size - nh_m) // 2
            am_raw = res_m[:, :, 3] / 255.0
            rgbm_raw = np.array([255.0, 249.0, 255.0], dtype=np.float32)[None, None, :] * 0.78 + res_m[:, :, :3] * 0.22
            cell_m[oy_m : oy_m + nh_m, ox_m : ox_m + nw_m, :3] = rgbm_raw * am_raw[:, :, None]
            cell_m[oy_m : oy_m + nh_m, ox_m : ox_m + nw_m, 3] = am_raw
            blur_m = gaussian_filter(cell_m, sigma=(4.8, 4.8, 0.0))
            am_out = np.clip(blur_m[:, :, 3] * 1.25, 0.0, 1.0)
            rgbm_out = np.where(blur_m[:, :, 3:4] > 1e-4, blur_m[:, :, :3] / np.maximum(blur_m[:, :, 3:4], 1e-4), 253.0)
            am_out[:4, :] = 0.0; am_out[-4:, :] = 0.0; am_out[:, :4] = 0.0; am_out[:, -4:] = 0.0
            out_cm = np.zeros((cell_size, cell_size, 4), dtype=np.uint8)
            out_cm[:, :, :3] = np.clip(np.round(rgbm_out), 0, 255).astype(np.uint8)
            out_cm[:, :, 3] = np.clip(np.round(am_out * 255.0), 0, 255).astype(np.uint8)
            atlas_mid[r * cell_size : (r + 1) * cell_size, c * cell_size : (c + 1) * cell_size] = out_cm

            # 2. Foreground true shallow-DoF creamy Gaussian bokeh petal (126x126 centered with >=65px padding, sigma=14.0)
            sc_b = min(126.0 / bw, 126.0 / bh)
            nw_b, nh_b = max(1, int(round(bw * sc_b))), max(1, int(round(bh * sc_b)))
            res_b = np.array(crop.resize((nw_b, nh_b), Image.Resampling.LANCZOS), dtype=np.float32)
            cell_buf = np.zeros((cell_size, cell_size, 4), dtype=np.float32)
            ox_b = (cell_size - nw_b) // 2
            oy_b = (cell_size - nh_b) // 2
            a_raw = res_b[:, :, 3] / 255.0
            rgb_raw = np.array([255.0, 251.0, 255.0], dtype=np.float32)[None, None, :] * 0.90 + res_b[:, :, :3] * 0.10
            cell_buf[oy_b : oy_b + nh_b, ox_b : ox_b + nw_b, :3] = rgb_raw * a_raw[:, :, None]
            cell_buf[oy_b : oy_b + nh_b, ox_b : ox_b + nw_b, 3] = a_raw

            blurred = gaussian_filter(cell_buf, sigma=(14.0, 14.0, 0.0))
            a_out = np.clip(blurred[:, :, 3] * 1.55, 0.0, 1.0)
            rgb_out = np.where(
                blurred[:, :, 3:4] > 1e-4,
                blurred[:, :, :3] / np.maximum(blurred[:, :, 3:4], 1e-4),
                254.0,
            )
            a_out[:4, :] = 0.0
            a_out[-4:, :] = 0.0
            a_out[:, :4] = 0.0
            a_out[:, -4:] = 0.0

            out_cell = np.zeros((cell_size, cell_size, 4), dtype=np.uint8)
            out_cell[:, :, :3] = np.clip(np.round(rgb_out), 0, 255).astype(np.uint8)
            out_cell[:, :, 3] = np.clip(np.round(a_out * 255.0), 0, 255).astype(np.uint8)
            atlas_bokeh[r * cell_size : (r + 1) * cell_size, c * cell_size : (c + 1) * cell_size] = out_cell

    save_rgba(decontaminate_rgb(atlas_mid, iterations=6), OUT_DIR / "14_fx_petals_atlas.png")
    save_rgba(decontaminate_rgb(atlas_bokeh, iterations=6), OUT_DIR / "14_fx_petals_bokeh_atlas.png")


def build_clean_composite() -> Image.Image:
    bg = Image.open(OUT_DIR / "01_bg_clean.png").convert("RGBA")
    order = [
        "03_hair_back.png",
        "04_body_torso.png",
        "05_ribbon_front.png",
        "06_head_open.png",
        "12_hair_side_left.png",
        "13_hair_side_right.png",
        "11_hair_bangs.png",
    ]
    comp = bg.copy()
    for fn in order:
        comp = Image.alpha_composite(comp, Image.open(OUT_DIR / fn).convert("RGBA"))
    return comp


def generate_v4_verification_preview(src_rgb: np.ndarray, comp_rgba: Image.Image) -> None:
    """Save diagnostic composite verifying right-hair halo, misty bg, and closed eyes."""
    orig = Image.fromarray(src_rgb, mode="RGB")
    comp_rgb = comp_rgba.convert("RGB")

    comp_closed = Image.open(OUT_DIR / "01_bg_clean.png").convert("RGBA")
    for fn in ["03_hair_back.png", "04_body_torso.png", "05_ribbon_front.png", "10_head_blink_closed.png", "12_hair_side_left.png", "13_hair_side_right.png", "11_hair_bangs.png"]:
        comp_closed = Image.alpha_composite(comp_closed, Image.open(OUT_DIR / fn).convert("RGBA"))

    panel = Image.new("RGB", (1672, 941))
    panel.paste(orig.resize((836, 470)), (0, 0))
    panel.paste(comp_rgb.resize((836, 470)), (836, 0))
    panel.paste(comp_rgb.crop((1060, 180, 1440, 620)), (0, 480))
    panel.paste(comp_rgb.crop((320, 40, 860, 480)), (390, 480))
    panel.paste(comp_closed.convert("RGB").crop((780, 195, 1080, 325)).resize((450, 195)), (940, 480))
    panel.save(REVIEW_KF / "prep_v4_verify.png")


def main() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    REVIEW_KF.mkdir(parents=True, exist_ok=True)

    src_rgb = load_rgb(SRC_CG)

    # 1. Cleaned background without right-hair halo
    clean_bg_right_halo(src_rgb)

    # 2. Smoothed depth map
    depth_im = Image.open(RAW_DIR / "02_bg_depth.png").convert("L")
    if depth_im.size != (TARGET_W, TARGET_H):
        depth_im = depth_im.resize((TARGET_W, TARGET_H), Image.Resampling.LANCZOS)
    depth_smooth = gaussian_filter(np.array(depth_im, dtype=np.float32), sigma=12.0)
    Image.fromarray(np.clip(np.round(depth_smooth), 0, 255).astype(np.uint8), mode="L").save(
        OUT_DIR / "02_bg_depth.png", optimize=True
    )

    # 3. Harmonized character & hair layers
    harmonize_back_hair(src_rgb)
    harmonize_torso(src_rgb)
    save_rgba(decontaminate_rgb(load_rgba(RAW_DIR / "05_ribbon_front.png"), iterations=8), OUT_DIR / "05_ribbon_front.png")
    save_rgba(restore_blue_streak_and_lift(load_rgba(RAW_DIR / "11_hair_bangs.png"), src_rgb, shadow_lift=10.0), OUT_DIR / "11_hair_bangs.png")
    save_rgba(restore_blue_streak_and_lift(load_rgba(RAW_DIR / "12_hair_side_left.png"), src_rgb, shadow_lift=11.0), OUT_DIR / "12_hair_side_left.png")
    process_side_hair_right(src_rgb)

    # 4. Head layers with unified chin cut & cleaned closed left eyelid
    h06_raw = load_rgba(RAW_DIR / "06_head_open.png")
    chin_mask = build_chin_keep_mask(h06_raw)
    heads = apply_chin_cut_to_heads(chin_mask)

    # 5. Eye mask & harmonized iris
    eye_mask = build_eye_mask(heads["06_head_open.png"], heads["07_head_sclera.png"])
    harmonize_iris(heads["06_head_open.png"], eye_mask)

    # 6. Midground soft-focus + Foreground Gaussian shallow-DoF bokeh petal atlases
    build_petals_atlases()

    # 7. Remove stale static glitch overlay if present & save v4 verification preview
    stale_glitch = OUT_DIR / "15_fx_glitch_overlay.png"
    if stale_glitch.exists():
        stale_glitch.unlink()
    comp_rgba = build_clean_composite()
    generate_v4_verification_preview(src_rgb, comp_rgba)
    print("Asset preparation v4 complete. Outputs written to:", OUT_DIR)


if __name__ == "__main__":
    main()
