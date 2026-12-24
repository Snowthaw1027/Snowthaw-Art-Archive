"""
Vol 2 (solstice_showcase) V2 Asset Preparation & Hair/Ear Overlap Cleaning.
Reads immutable V1 originals from wallpaper_backup_v1/assets/ and addon files from raw_layers/addon/.
NEVER touches raw_layers/solstice_b*.zip, wallpaper_backup_v1/, or source/雪窗星铃与猫耳少女.png!
"""
import os
import shutil
import zipfile
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage

PROJECT_DIR = r"<WALLPAPER_WORKSPACE>\projects\solstice_showcase"
BACKUP_ASSETS = os.path.join(PROJECT_DIR, "wallpaper_backup_v1", "assets")
ADDON_ZIP = os.path.join(PROJECT_DIR, "raw_layers", "solstice_showcase_addon.zip")
ADDON_DIR = os.path.join(PROJECT_DIR, "raw_layers", "addon")
OUT_ASSETS = os.path.join(PROJECT_DIR, "wallpaper", "assets")
KF_DIR = os.path.join(PROJECT_DIR, "review", "keyframes")


def bleed_rgb_fringes(rgba: np.ndarray, alpha_thresh: int = 10) -> np.ndarray:
    arr = rgba.copy()
    alpha = arr[:, :, 3]
    solid = alpha >= alpha_thresh
    if not solid.any() or solid.all():
        return arr
    _, indices = ndimage.distance_transform_edt(~solid, return_indices=True)
    for c in range(3):
        arr[:, :, c] = np.where(solid, arr[:, :, c], arr[indices[0], indices[1], c])
    return arr


def tight_bbox(rgba: np.ndarray, thresh: int = 10, pad: int = 8):
    h, w = rgba.shape[:2]
    ys, xs = np.where(rgba[:, :, 3] > thresh)
    if len(xs) == 0:
        return [0, 0, w, h]
    return [
        max(0, int(xs.min()) - pad),
        max(0, int(ys.min()) - pad),
        min(w, int(xs.max()) + 1 + pad),
        min(h, int(ys.max()) + 1 + pad),
    ]


def ensure_addon_extracted():
    os.makedirs(ADDON_DIR, exist_ok=True)
    with zipfile.ZipFile(ADDON_ZIP) as zf:
        zf.extractall(ADDON_DIR)


def trim_c1_cat_ears(c1_ears: np.ndarray, c2_ears: np.ndarray) -> np.ndarray:
    """Trim downward extra cheek-hair tufts on C1 cat ears (y=268..371) so C1 matches C2 cleanly."""
    out = c1_ears.copy()
    h, w = out.shape[:2]
    ref_a = c2_ears[:, :, 3] > 20
    dil = ndimage.binary_dilation(ref_a, iterations=14)
    keep_soft = np.clip(ndimage.gaussian_filter(dil.astype(np.float32), sigma=5.0) * 1.4, 0.0, 1.0)
    yy, _ = np.mgrid[0:h, 0:w]
    bot_cap = 1.0 - np.clip((yy - 252.0) / 18.0, 0.0, 1.0)
    mask = keep_soft * bot_cap
    out[:, :, 3] = np.clip(out[:, :, 3].astype(np.float32) * mask, 0, 255).astype(np.uint8)
    return bleed_rgb_fringes(out)


def soften_duplicate_locks_on_back_hair(back_rgba: np.ndarray, side_l: np.ndarray, side_r: np.ndarray) -> np.ndarray:
    """
    Gently suppress high-contrast painted front-lock edges duplicated directly behind c1_14/c1_15
    by softly blending those overlapping interior pixels toward the local back-hair base color
    so zero holes ever appear while parallax stops showing doubled hair outlines!
    """
    out = back_rgba.copy()
    # Only touch strictly interior overlap (eroded side-lock mask) outside the twin buns/crown
    ov = ((side_l[:, :, 3] > 180) | (side_r[:, :, 3] > 180)) & (out[:, :, 3] > 180)
    h, w = out.shape[:2]
    yy, xx = np.mgrid[0:h, 0:w]
    # Keep top crown & twin buns untouched (y < 295)
    zone = ov & (yy > 295)
    zone = ndimage.binary_erosion(zone, iterations=4)
    if not zone.any():
        return out
    weight = ndimage.gaussian_filter(zone.astype(np.float32), sigma=6.0)
    weight = np.clip(weight * 0.72, 0.0, 0.72)
    rgb = out[:, :, :3].astype(np.float32)
    # Soft local blur eliminates duplicate sharp anime lineart under the moving front side locks
    blurred = np.stack([ndimage.gaussian_filter(rgb[:, :, c], sigma=9.0) for c in range(3)], axis=2)
    for c in range(3):
        out[:, :, c] = np.clip(rgb[:, :, c] * (1.0 - weight) + blurred[:, :, c] * weight, 0, 255).astype(np.uint8)
    return out


def main():
    os.makedirs(OUT_ASSETS, exist_ok=True)
    os.makedirs(KF_DIR, exist_ok=True)
    ensure_addon_extracted()

    # 1. Process addon assets
    vuln = np.array(Image.open(os.path.join(ADDON_DIR, "c2_head_vulnerable_dissoc.png")).convert("RGBA"))
    vuln = bleed_rgb_fringes(vuln)
    Image.fromarray(vuln).save(os.path.join(OUT_ASSETS, "c2_head_vulnerable_dissoc.png"))

    label = np.array(Image.open(os.path.join(ADDON_DIR, "c_prop_archive_label.png")).convert("RGBA"))
    label = bleed_rgb_fringes(label)
    Image.fromarray(label).save(os.path.join(OUT_ASSETS, "c_prop_archive_label.png"))

    shutil.copy2(
        os.path.join(ADDON_DIR, "c_prop_cloche_cracks.png"),
        os.path.join(OUT_ASSETS, "c_prop_cloche_cracks.png"),
    )
    shutil.copy2(
        os.path.join(ADDON_DIR, "c_prop_draft_annotations.png"),
        os.path.join(OUT_ASSETS, "c_prop_draft_annotations.png"),
    )

    # 2. Trim c1_08_cat_ears.png to match C2 silhouette cleanly
    c1_ears_v1 = np.array(Image.open(os.path.join(BACKUP_ASSETS, "c1_08_cat_ears.png")).convert("RGBA"))
    c2_ears = np.array(Image.open(os.path.join(BACKUP_ASSETS, "c2_10_cat_ears.png")).convert("RGBA"))
    c1_ears_clean = trim_c1_cat_ears(c1_ears_v1, c2_ears)
    Image.fromarray(c1_ears_clean).save(os.path.join(OUT_ASSETS, "c1_08_cat_ears.png"))
    bb_ears = tight_bbox(c1_ears_clean, thresh=8, pad=8)
    print(f"Trimmed c1_08_cat_ears bbox: {bb_ears} (kept {(c1_ears_clean[:,:,3]>16).sum()} vs V1 {(c1_ears_v1[:,:,3]>16).sum()} px)")

    # 3. Soften duplicate side-lock lineart under c1_14/c1_15 on c1_06_hair_back.png
    c1_back_v1 = np.array(Image.open(os.path.join(BACKUP_ASSETS, "c1_06_hair_back.png")).convert("RGBA"))
    c1_sl = np.array(Image.open(os.path.join(BACKUP_ASSETS, "c1_14_hair_side_left.png")).convert("RGBA"))
    c1_sr = np.array(Image.open(os.path.join(BACKUP_ASSETS, "c1_15_hair_side_right.png")).convert("RGBA"))
    c1_back_clean = soften_duplicate_locks_on_back_hair(c1_back_v1, c1_sl, c1_sr)
    Image.fromarray(c1_back_clean).save(os.path.join(OUT_ASSETS, "c1_06_hair_back.png"))

    # Also verify/clean c2_08_hair_back.png gently behind c2_16/c2_17
    c2_back_v1 = np.array(Image.open(os.path.join(BACKUP_ASSETS, "c2_08_hair_back.png")).convert("RGBA"))
    c2_sl = np.array(Image.open(os.path.join(BACKUP_ASSETS, "c2_16_hair_side_left.png")).convert("RGBA"))
    c2_sr = np.array(Image.open(os.path.join(BACKUP_ASSETS, "c2_17_hair_side_right.png")).convert("RGBA"))
    c2_back_clean = soften_duplicate_locks_on_back_hair(c2_back_v1, c2_sl, c2_sr)
    Image.fromarray(c2_back_clean).save(os.path.join(OUT_ASSETS, "c2_08_hair_back.png"))
    print("Softened duplicate interior side-lock lineart on c1_06_hair_back & c2_08_hair_back.")

    # 4. Build visual verification sheet
    def alpha_over(dst, src):
        sa = src[:, :, 3:4].astype(np.float32) / 255.0
        out = dst.copy().astype(np.float32)
        out[:, :, :3] = out[:, :, :3] * (1.0 - sa) + src[:, :, :3].astype(np.float32) * sa
        out[:, :, 3] = 255.0
        return np.clip(out, 0, 255).astype(np.uint8)

    def on_white(rgba):
        bg = np.full((rgba.shape[0], rgba.shape[1], 4), 245, dtype=np.uint8)
        bg[:, :, 3] = 255
        return alpha_over(bg, rgba)[:, :, :3]

    p1 = Image.fromarray(on_white(c1_ears_v1)[20:400, 600:1260]).resize((640, 360))
    p2 = Image.fromarray(on_white(c1_ears_clean)[20:400, 600:1260]).resize((640, 360))
    p3 = Image.fromarray(on_white(c1_back_clean)[40:900, 440:1640]).resize((640, 360))
    p4 = Image.fromarray(on_white(vuln)[105:440, 830:1145]).resize((640, 360))

    sheet = Image.new("RGB", (1280, 720), (24, 24, 30))
    sheet.paste(p1, (0, 0))
    sheet.paste(p2, (640, 0))
    sheet.paste(p3, (0, 360))
    sheet.paste(p4, (640, 360))
    dr = ImageDraw.Draw(sheet)
    dr.text((12, 10), "V1 c1_08_cat_ears (downward tufts)", fill=(180, 30, 60))
    dr.text((652, 10), "V2 c1_08_cat_ears (trimmed to C2)", fill=(40, 120, 60))
    dr.text((12, 370), "V2 c1_06_hair_back (softened interior)", fill=(180, 30, 60))
    dr.text((652, 370), "Addon c2_head_vulnerable_dissoc (zoom)", fill=(180, 30, 60))
    out_sheet = os.path.join(KF_DIR, "prep_v2_vol2_check.png")
    sheet.save(out_sheet)
    print("Saved verification sheet:", out_sheet)


if __name__ == "__main__":
    main()
