"""Asset preparation, RGB edge decontamination, eye calibration & verification for a01_blessing_reveal."""

from pathlib import Path
import sys
import cv2
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter

PROJECT_DIR = Path(r"<WALLPAPER_WORKSPACE>\projects\a01_blessing_reveal")
RAW_DIR = PROJECT_DIR / "raw_layers"
SRC_CG = PROJECT_DIR / "source" / "v01_cg_a01_blessing_reveal.png"
OUT_DIR = PROJECT_DIR / "wallpaper" / "assets"
SCRIPT_DIR = PROJECT_DIR / "scripts"
TARGET_W, TARGET_H = 1672, 941

sys.path.insert(0, r"<WALLPAPER_WORKSPACE>\.agents\skills\anime-25d-wallpaper\scripts")
from qc_and_bleed import decontaminate_rgb  # noqa: E402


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
            atlas_mid[r * cell_size : (r + 1) * cell_size, c * cell_size : (c + 1) * cell_size] = bake(crop, cell_size * 0.68, 3.6, 1.25)
            atlas_bokeh[r * cell_size : (r + 1) * cell_size, c * cell_size : (c + 1) * cell_size] = bake(crop, cell_size * 0.49, 13.0, 1.55)

    stem = sheet_path.stem.replace("_sheet", "")
    save_rgba(decontaminate_rgb(atlas_mid, iterations=6), out_dir / f"{stem}_atlas.png")
    save_rgba(decontaminate_rgb(atlas_bokeh, iterations=6), out_dir / f"{stem}_bokeh_atlas.png")


def build_eye_mask(h06: np.ndarray, h07: np.ndarray, iris: np.ndarray) -> np.ndarray:
    """Build pixel-exact, notch-free interior eye opening mask strictly below upper eyelashes."""
    rgb06 = h06[:, :, :3].astype(np.float32)
    rgb07 = h07[:, :, :3].astype(np.float32)
    luma07 = 0.299 * rgb07[:, :, 0] + 0.587 * rgb07[:, :, 1] + 0.114 * rgb07[:, :, 2]
    diff = np.max(np.abs(rgb06 - rgb07), axis=2)

    # Auto-locate left and right eye components from 08_eyes_iris alpha
    ia = iris[:, :, 3] > 30
    ys, xs = np.where(ia)
    if len(xs) == 0:
        raise RuntimeError("08_eyes_iris.png has no visible iris pixels!")
    x_mid = int(round((int(xs.min()) + int(xs.max())) * 0.5))

    mask = np.zeros((TARGET_H, TARGET_W), dtype=np.float32)
    eye_boxes = []
    for side, x_lo, x_hi in [("left", int(xs.min()) - 28, x_mid - 2), ("right", x_mid + 2, int(xs.max()) + 28)]:
        sub_ia = ia[:, max(0, x_lo) : min(TARGET_W, x_hi)]
        sy, sx = np.where(sub_ia)
        if not len(sx):
            continue
        ix0 = max(0, x_lo) + int(sx.min())
        ix1 = max(0, x_lo) + int(sx.max())
        iy0 = int(sy.min())
        iy1 = int(sy.max())
        rx0 = max(0, ix0 - 24)
        rx1 = min(TARGET_W, ix1 + 24)
        ry0 = max(0, iy0 - 18)
        ry1 = min(TARGET_H, iy1 + 16)
        seed_xy = (int((ix0 + ix1) * 0.5), int((iy0 + iy1) * 0.5))
        eye_boxes.append((side, rx0, rx1, ry0, ry1, seed_xy, (ix0, iy0, ix1, iy1)))

    for side, x0, x1, y0, y1, seed_xy, (ix0, iy0, ix1, iy1) in eye_boxes:
        roi_luma = luma07[y0:y1, x0:x1]
        roi_diff = diff[y0:y1, x0:x1]
        roi_alpha = h07[y0:y1, x0:x1, 3]
        h_roi, w_roi = roi_luma.shape

        # Compute upper-eyelash dark ridge threshold adaptively from bright sclera percentiles
        valid_sclera = roi_alpha > 180
        sclera_hi = float(np.percentile(roi_luma[valid_sclera], 88)) if np.any(valid_sclera) else 240.0
        # For high-key pastel pink CG, upper eyelashes are significantly darker than sclera & skin
        lash_thr = sclera_hi * 0.72
        bright_thr = sclera_hi * 0.78

        bright_sclera = (roi_luma >= bright_thr) & valid_sclera
        iris_zone = (roi_diff > 10.0) & (roi_luma >= lash_thr) & valid_sclera
        candidate = (bright_sclera | iris_zone).astype(np.uint8)

        # Column-wise top & bottom lid walls so upper eyelashes stay strictly untouched above mask
        rel_iy0 = iy0 - y0
        rel_iy1 = iy1 - y0
        mid_iris_y = int(round((rel_iy0 + rel_iy1) * 0.5))
        lower_wall = np.zeros_like(candidate)
        for cx in range(w_roi):
            col_l = roi_luma[:, cx]
            upper_dark = np.where((np.arange(h_roi) < max(mid_iris_y, rel_iy0 + 12)) & (col_l < lash_thr))[0]
            if len(upper_dark):
                top_y = int(upper_dark.max()) + 1
            else:
                # If no dark lash in this outer column, check if it's near iris/diff
                diff_col = np.where(roi_diff[:, cx] > 10.0)[0]
                top_y = int(diff_col.min()) if len(diff_col) else h_roi
            bot_candidates = np.where((np.arange(h_roi) > max(top_y + 6, mid_iris_y + 8)) & (col_l < sclera_hi * 0.86))[0]
            bot_y = int(bot_candidates.min()) if len(bot_candidates) else min(h_roi - 1, rel_iy1 + 3)
            # Also cap at iris bottom + small margin
            bot_y = min(bot_y, rel_iy1 + 4)
            if bot_y > top_y + 2:
                lower_wall[top_y:bot_y, cx] = 1

        allowed = ((candidate > 0) & (lower_wall > 0)).astype(np.uint8)
        sx, sy = seed_xy[0] - x0, seed_xy[1] - y0
        _, labels = cv2.connectedComponents(allowed, connectivity=4)
        seed_label = int(labels[sy, sx])
        if seed_label == 0:
            patch = labels[max(0, sy - 8) : sy + 9, max(0, sx - 8) : sx + 9]
            vals, counts = np.unique(patch, return_counts=True)
            nz = vals > 0
            if np.any(nz):
                seed_label = int(vals[nz][np.argmax(counts[nz])])

        if seed_label > 0:
            eye_comp = (labels == seed_label).astype(np.uint8)
        else:
            eye_comp = ((roi_diff > 14.0) & valid_sclera).astype(np.uint8)

        eye_comp = cv2.morphologyEx(eye_comp, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (7, 5)))
        # Keep 1px buffer below upper eyelash ridge
        shifted_down = np.roll(eye_comp, 1, axis=0)
        shifted_down[0, :] = 0
        eye_comp = eye_comp & shifted_down

        eye_soft = gaussian_filter(eye_comp.astype(np.float32), sigma=0.8)
        dark_lash_gate = np.clip((roi_luma - lash_thr * 0.88) / max(lash_thr * 0.16, 12.0), 0.0, 1.0)
        eye_soft = np.clip(eye_soft * dark_lash_gate, 0.0, 1.0)
        mask[y0:y1, x0:x1] = np.maximum(mask[y0:y1, x0:x1], eye_soft)
        print(f"[EYE_MASK] {side}: roi=[{x0},{y0},{x1},{y1}] iris=[{ix0},{iy0},{ix1},{iy1}] px={(eye_comp > 0).sum()} lash_thr={lash_thr:.1f}")

    mask_u8 = np.clip(np.round(mask * 255.0), 0, 255).astype(np.uint8)
    Image.fromarray(mask_u8, mode="L").save(OUT_DIR / "eye_mask.png", optimize=True)
    return mask


def check_and_save_heads() -> dict[str, np.ndarray]:
    head_files = [
        "06_head_open.png",
        "07_head_sclera.png",
        "09_head_blink_half.png",
        "10_head_blink_closed.png",
    ]
    # Intersection of bottom coverage across heads ensures identical jaw silhouettes
    raw_heads = {fn: load_rgba(RAW_DIR / fn) for fn in head_files}
    # Check lower edge y of each head to detect any stray neck stub difference
    for fn, arr in raw_heads.items():
        ys, xs = np.where(arr[:, :, 3] > 20)
        print(f"[HEAD ] {fn}: bbox=[{int(xs.min())},{int(ys.min())},{int(xs.max())},{int(ys.max())}]")

    # Apply shared alpha intersection mask only below y=260 to kill any stray neck sliver mismatch
    shared_a = np.minimum.reduce([arr[:, :, 3] for arr in raw_heads.values()])
    out = {}
    for fn, arr in raw_heads.items():
        a_out = arr[:, :, 3].copy()
        a_out[260:, :] = np.minimum(a_out[260:, :], shared_a[260:, :])
        arr[:, :, 3] = a_out
        arr = decontaminate_rgb(arr, iterations=8)
        save_rgba(arr, OUT_DIR / fn)
        out[fn] = arr
    return out


def harmonize_iris(h06: np.ndarray, eye_mask: np.ndarray) -> np.ndarray:
    iris = load_rgba(RAW_DIR / "08_eyes_iris.png").astype(np.float32)
    core = (iris[:, :, 3] > 220) & (eye_mask > 0.7)
    if np.any(core):
        mean06 = h06[:, :, :3].astype(np.float32)[core].mean(axis=0)
        mean08 = iris[:, :, :3][core].mean(axis=0)
        delta = np.clip(mean06 - mean08, -18.0, 18.0)
        w = np.clip(iris[:, :, 3:4] / 255.0, 0.0, 1.0)
        iris[:, :, :3] = np.clip(iris[:, :, :3] + delta[None, None, :] * w, 0.0, 255.0)
        print(f"[IRIS ] harmonized RGB delta={delta.round(1).tolist()}")
    out = decontaminate_rgb(np.clip(np.round(iris), 0, 255).astype(np.uint8), iterations=8)
    save_rgba(out, OUT_DIR / "08_eyes_iris.png")
    return out


def build_verify_sheet(src_rgb: np.ndarray, eye_mask: np.ndarray) -> None:
    def comp(head_name: str) -> Image.Image:
        c = Image.open(OUT_DIR / "01_bg_clean.png").convert("RGBA")
        order = [
            "03_hair_back.png",
            "04_body_torso.png",
            "05_ribbon_front.png",
            head_name,
            "11_hair_side_left.png",
            "12_hair_side_right.png",
            "13_hair_bangs.png",
            "14_fg_silver_hair.png",
        ]
        for fn in order:
            c = Image.alpha_composite(c, Image.open(OUT_DIR / fn).convert("RGBA"))
        return c.convert("RGB")

    orig = Image.fromarray(src_rgb, mode="RGB")
    c_open = comp("06_head_open.png")
    c_half = comp("09_head_blink_half.png")
    c_closed = comp("10_head_blink_closed.png")

    # Mask overlay on 06_head_open
    h06 = np.array(Image.open(OUT_DIR / "06_head_open.png").convert("RGBA"), dtype=np.float32)
    h06_vis = h06[:, :, :3].copy()
    h06_vis[:, :, 1] = np.clip(h06_vis[:, :, 1] + eye_mask * 90.0, 0, 255)
    h06_vis[:, :, 0] = np.clip(h06_vis[:, :, 0] * (1.0 - eye_mask * 0.3), 0, 255)
    mask_ov = Image.fromarray(h06_vis.astype(np.uint8), mode="RGB")

    panel = Image.new("RGB", (1672, 941), (28, 24, 34))
    panel.paste(orig.resize((834, 469), Image.Resampling.LANCZOS), (0, 0))
    panel.paste(c_open.resize((834, 469), Image.Resampling.LANCZOS), (838, 0))

    crop_box = (945, 95, 1275, 290)
    panel.paste(c_open.crop(crop_box).resize((410, 242), Image.Resampling.LANCZOS), (0, 476))
    panel.paste(c_half.crop(crop_box).resize((410, 242), Image.Resampling.LANCZOS), (418, 476))
    panel.paste(c_closed.crop(crop_box).resize((410, 242), Image.Resampling.LANCZOS), (836, 476))
    panel.paste(mask_ov.crop(crop_box).resize((410, 242), Image.Resampling.LANCZOS), (1254, 476))

    # Bottom bar: ribbon & chin seam, fg silver hair left edge, sclera check
    panel.paste(c_open.crop((920, 265, 1250, 560)).resize((280, 210), Image.Resampling.LANCZOS), (0, 726))
    panel.paste(Image.open(OUT_DIR / "07_head_sclera.png").convert("RGB").crop(crop_box).resize((355, 210), Image.Resampling.LANCZOS), (290, 726))
    panel.paste(Image.open(OUT_DIR / "04_body_torso.png").convert("RGB").crop((920, 250, 1260, 560)).resize((280, 210), Image.Resampling.LANCZOS), (655, 726))
    panel.paste(Image.open(OUT_DIR / "08_eyes_iris.png").convert("RGB").crop((990, 130, 1220, 230)).resize((360, 156), Image.Resampling.LANCZOS), (945, 726))
    panel.paste(Image.open(OUT_DIR / "01_bg_clean.png").convert("RGB").resize((350, 197), Image.Resampling.LANCZOS), (1315, 726))

    panel.save(SCRIPT_DIR / "prep_verify.png")
    print("[VERIFY] Saved:", SCRIPT_DIR / "prep_verify.png")


def main() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    SCRIPT_DIR.mkdir(parents=True, exist_ok=True)
    src_rgb = load_rgb(SRC_CG)

    # 1. Background clean & smoothed depth
    Image.fromarray(load_rgb(RAW_DIR / "01_bg_clean.png"), mode="RGB").save(OUT_DIR / "01_bg_clean.png", optimize=True)
    depth = np.array(Image.open(RAW_DIR / "02_bg_depth.png").convert("L").resize((TARGET_W, TARGET_H), Image.Resampling.LANCZOS), dtype=np.float32)
    depth_s = gaussian_filter(depth, sigma=12.0)
    Image.fromarray(np.clip(np.round(depth_s), 0, 255).astype(np.uint8), mode="L").save(OUT_DIR / "02_bg_depth.png", optimize=True)

    # 2. Standard RGBA layers
    for fn in [
        "03_hair_back.png",
        "04_body_torso.png",
        "05_ribbon_front.png",
        "11_hair_side_left.png",
        "12_hair_side_right.png",
        "13_hair_bangs.png",
        "14_fg_silver_hair.png",
    ]:
        arr = decontaminate_rgb(load_rgba(RAW_DIR / fn), iterations=8)
        save_rgba(arr, OUT_DIR / fn)
        print(f"[RGBA ] {fn}")

    # 3. Head chain + eye mask + iris harmonization
    heads = check_and_save_heads()
    iris_raw = load_rgba(RAW_DIR / "08_eyes_iris.png")
    eye_mask = build_eye_mask(heads["06_head_open.png"], heads["07_head_sclera.png"], iris_raw)
    harmonize_iris(heads["06_head_open.png"], eye_mask)

    # 4. Dual-DoF crystal FX atlases
    build_atlases(RAW_DIR / "15_fx_crystal_sheet.png", OUT_DIR)
    print("[ATLAS] 15_fx_crystal_atlas.png & bokeh built")

    # 5. Verify sheet
    build_verify_sheet(src_rgb, eye_mask)


if __name__ == "__main__":
    main()
