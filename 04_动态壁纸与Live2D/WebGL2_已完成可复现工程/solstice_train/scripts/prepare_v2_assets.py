"""
Vol 1 (solstice_train) V2 Asset Preparation & Hair Overlap Cleaning.
Reads immutable V1 originals from wallpaper_backup_v1/assets/ and addon files from raw_layers/addon/.
Never touches raw_layers/solstice_b*.zip or wallpaper_backup_v1/.
"""
import os
import shutil
import zipfile
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage

PROJECT_DIR = r"<WALLPAPER_WORKSPACE>\projects\solstice_train"
BACKUP_ASSETS = os.path.join(PROJECT_DIR, "wallpaper_backup_v1", "assets")
ADDON_ZIP = os.path.join(PROJECT_DIR, "raw_layers", "solstice_train_addon.zip")
ADDON_DIR = os.path.join(PROJECT_DIR, "raw_layers", "addon")
OUT_ASSETS = os.path.join(PROJECT_DIR, "wallpaper", "assets")
KF_DIR = os.path.join(PROJECT_DIR, "review", "keyframes")


def bleed_rgb_fringes(rgba: np.ndarray, alpha_thresh: int = 10) -> np.ndarray:
    """Propagate nearest opaque RGB into low-alpha transparent fringes to avoid dark bilinear halos."""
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


def trim_a1_side_hair(v1_side: np.ndarray, a2_ref_side: np.ndarray, is_left: bool) -> np.ndarray:
    """
    Trim stray lower back-hair curls and severed chin strands from A1 side locks
    using A2's cleanly separated slender side-lock silhouette as a soft guide.
    """
    out = v1_side.copy()
    h, w = out.shape[:2]
    ref_a = a2_ref_side[:, :, 3] > 20

    # Dilate A2 reference silhouette tightly so A1 matches A2's clean anime strand contours
    dil = ndimage.binary_dilation(ref_a, iterations=10)

    # Also allow upper crown/temple region slightly wider where A1 bangs/side meet
    yy, xx = np.mgrid[0:h, 0:w]
    if is_left:
        # Remove the severed chin strand on the right edge (x > 840, y > 410)
        # Keep slender lock curving down left cheek to shoulder (y <= 700)
        keep_soft = ndimage.gaussian_filter(dil.astype(np.float32), sigma=4.5)
        keep_soft = np.clip(keep_soft * 1.45, 0.0, 1.0)
        bot_fade = 1.0 - np.clip((yy - 650.0) / 50.0, 0.0, 1.0)
        severed_mask = np.clip((xx - 835.0) / 10.0, 0.0, 1.0) * np.clip((yy - 405.0) / 14.0, 0.0, 1.0)
        mask = keep_soft * bot_fade * (1.0 - severed_mask)
        upper_root = (yy < 365) & (xx >= 700) & (xx <= 905)
        mask = np.where(upper_root, np.maximum(mask, (out[:, :, 3] > 20).astype(np.float32)), mask)
    else:
        # Right side lock: tightly follow A2's slender lock, removing the severed back-hair bridge at x>1105, y>365
        keep_soft = ndimage.gaussian_filter(dil.astype(np.float32), sigma=4.5)
        keep_soft = np.clip(keep_soft * 1.45, 0.0, 1.0)
        right_bridge = np.clip((xx - 1094.0) / 14.0, 0.0, 1.0) * np.clip((yy - 290.0) / 40.0, 0.0, 1.0) * (1.0 - np.clip((yy - 475.0) / 25.0, 0.0, 1.0))
        right_fade = 1.0 - np.clip((xx - 1138.0) / 24.0, 0.0, 1.0)
        bot_fade = 1.0 - np.clip((yy - 725.0) / 45.0, 0.0, 1.0)
        mask = keep_soft * right_fade * bot_fade * (1.0 - right_bridge)
        upper_root = (yy < 290) & (xx >= 900) & (xx <= 1118)
        mask = np.where(upper_root, np.maximum(mask, (out[:, :, 3] > 20).astype(np.float32)), mask)

    out[:, :, 3] = np.clip(out[:, :, 3].astype(np.float32) * mask, 0, 255).astype(np.uint8)
    # Remove any isolated tiny detached islands (< 120 px)
    labeled, ncomp = ndimage.label(out[:, :, 3] > 16)
    if ncomp > 1:
        sizes = ndimage.sum(out[:, :, 3] > 16, labeled, range(1, ncomp + 1))
        for i, sz in enumerate(sizes, start=1):
            if sz < 120:
                out[labeled == i, 3] = 0
    return bleed_rgb_fringes(out)


def clean_a2_vulnerable(v1_vuln: np.ndarray) -> np.ndarray:
    """Zero faint stray alpha<=3 noise speckles outside the head bbox."""
    out = v1_vuln.copy()
    h, w = out.shape[:2]
    yy, xx = np.mgrid[0:h, 0:w]
    outside = (xx < 790) | (xx > 1105) | (yy < 80) | (yy > 430)
    noise = outside & (out[:, :, 3] <= 3)
    removed = int(noise.sum())
    out[noise, 3] = 0
    # Also zero any stray pixel > 3 far outside head if any
    far = (xx < 760) | (xx > 1130) | (yy < 50) | (yy > 460)
    far_nz = int((far & (out[:, :, 3] > 0)).sum())
    out[far, 3] = 0
    print(f"a2_18_head_vulnerable: removed {removed} faint speckles + {far_nz} far pixels")
    return bleed_rgb_fringes(out)


def main():
    os.makedirs(OUT_ASSETS, exist_ok=True)
    os.makedirs(KF_DIR, exist_ok=True)
    ensure_addon_extracted()

    # 1. Process addon assets
    shutil.copy2(
        os.path.join(ADDON_DIR, "a_prop_tickets_orthographic.png"),
        os.path.join(OUT_ASSETS, "a_prop_tickets_orthographic.png"),
    )
    shutil.copy2(
        os.path.join(ADDON_DIR, "a_prop_mist_calligraphy.png"),
        os.path.join(OUT_ASSETS, "a_prop_mist_calligraphy.png"),
    )

    smile = np.array(Image.open(os.path.join(ADDON_DIR, "a1_head_gentle_smile.png")).convert("RGBA"))
    smile = bleed_rgb_fringes(smile)
    Image.fromarray(smile).save(os.path.join(OUT_ASSETS, "a1_head_gentle_smile.png"))

    plaque = np.array(Image.open(os.path.join(ADDON_DIR, "a_prop_clock_plaque.png")).convert("RGBA"))
    plaque = bleed_rgb_fringes(plaque)
    Image.fromarray(plaque).save(os.path.join(OUT_ASSETS, "a_prop_clock_plaque.png"))

    # 2. Trim A1 side hair locks using A2 reference silhouettes
    a1_back = np.array(Image.open(os.path.join(BACKUP_ASSETS, "a1_07_hair_back.png")).convert("RGBA"))
    a1_sl_v1 = np.array(Image.open(os.path.join(BACKUP_ASSETS, "a1_17_hair_side_left.png")).convert("RGBA"))
    a1_sr_v1 = np.array(Image.open(os.path.join(BACKUP_ASSETS, "a1_18_hair_side_right.png")).convert("RGBA"))
    a2_sl = np.array(Image.open(os.path.join(BACKUP_ASSETS, "a2_19_hair_side_left.png")).convert("RGBA"))
    a2_sr = np.array(Image.open(os.path.join(BACKUP_ASSETS, "a2_20_hair_side_right.png")).convert("RGBA"))

    a1_sl_clean = trim_a1_side_hair(a1_sl_v1, a2_sl, is_left=True)
    a1_sr_clean = trim_a1_side_hair(a1_sr_v1, a2_sr, is_left=False)

    Image.fromarray(a1_sl_clean).save(os.path.join(OUT_ASSETS, "a1_17_hair_side_left.png"))
    Image.fromarray(a1_sr_clean).save(os.path.join(OUT_ASSETS, "a1_18_hair_side_right.png"))

    bb_sl = tight_bbox(a1_sl_clean, thresh=8, pad=8)
    bb_sr = tight_bbox(a1_sr_clean, thresh=8, pad=8)
    print(f"Trimmed a1_17_hair_side_left bbox:  {bb_sl} (kept {(a1_sl_clean[:,:,3]>16).sum()} vs V1 {(a1_sl_v1[:,:,3]>16).sum()} px)")
    print(f"Trimmed a1_18_hair_side_right bbox: {bb_sr} (kept {(a1_sr_clean[:,:,3]>16).sum()} vs V1 {(a1_sr_v1[:,:,3]>16).sum()} px)")

    # 3. Clean a2_18_head_vulnerable.png noise
    a2_vuln_v1 = np.array(Image.open(os.path.join(BACKUP_ASSETS, "a2_18_head_vulnerable.png")).convert("RGBA"))
    a2_vuln_clean = clean_a2_vulnerable(a2_vuln_v1)
    Image.fromarray(a2_vuln_clean).save(os.path.join(OUT_ASSETS, "a2_18_head_vulnerable.png"))

    # 4. Build visual check PNG (2x2: trimmed sideL on white, trimmed sideR on white, A1 composite before, A1 composite after)
    def alpha_over(dst, src):
        sa = src[:, :, 3:4].astype(np.float32) / 255.0
        out = dst.copy().astype(np.float32)
        out[:, :, :3] = out[:, :, :3] * (1.0 - sa) + src[:, :, :3].astype(np.float32) * sa
        out[:, :, 3] = 255.0
        return np.clip(out, 0, 255).astype(np.uint8)

    def on_checker(rgba):
        h, w = rgba.shape[:2]
        bg = np.full((h, w, 4), 245, dtype=np.uint8)
        bg[:, :, 3] = 255
        return alpha_over(bg, rgba)[:, :, :3]

    # Full A1 layer stack composite check
    bg_out = Image.open(os.path.join(BACKUP_ASSETS, "a1_01_bg_outside.png")).convert("RGBA")
    comp = np.array(bg_out)
    for fn in [
        "a1_03_bg_cabin.png", "a1_04_handstraps.png", "a1_05_sill_lily_umbrella.png",
        "a1_06_tail_back.png", "a1_07_hair_back.png", "a1_08_body_torso.png",
        "a1_11_cat_ears_ahoge.png", "a1_12_head_open.png", "a1_09_arm_hand_chin.png",
    ]:
        comp = alpha_over(comp, np.array(Image.open(os.path.join(BACKUP_ASSETS, fn)).convert("RGBA")))
    comp_after = alpha_over(comp, a1_sl_clean)
    comp_after = alpha_over(comp_after, a1_sr_clean)
    comp_after = alpha_over(comp_after, np.array(Image.open(os.path.join(BACKUP_ASSETS, "a1_19_hair_bangs.png")).convert("RGBA")))
    comp_after = alpha_over(comp_after, np.array(Image.open(os.path.join(BACKUP_ASSETS, "a1_20_hairpin_star.png")).convert("RGBA")))

    # Crop around character for crisp inspection
    p1 = Image.fromarray(on_checker(a1_sl_clean)[40:820, 500:1180]).resize((640, 480))
    p2 = Image.fromarray(on_checker(a1_sr_clean)[40:820, 820:1500]).resize((640, 480))
    p3 = Image.fromarray(comp_after[:, :, :3]).resize((640, 360))
    p4 = Image.fromarray(alpha_over(
        np.full((941, 1672, 4), 240, dtype=np.uint8),
        smile
    )[95:430, 795:1105, :3]).resize((640, 360))

    # Overlay gentle smile vs open comparison? Just show smile zoomed + composite!
    sheet = Image.new("RGB", (1280, 840), (20, 16, 26))
    sheet.paste(p1, (0, 0))
    sheet.paste(p2, (640, 0))
    sheet.paste(p3, (0, 480))
    sheet.paste(p4, (640, 480))
    dr = ImageDraw.Draw(sheet)
    dr.text((12, 10), "Trimmed a1_17_hair_side_left", fill=(180, 30, 60))
    dr.text((652, 10), "Trimmed a1_18_hair_side_right", fill=(180, 30, 60))
    dr.text((12, 490), "A1 Composite with Trimmed Side Locks", fill=(255, 240, 220))
    dr.text((652, 490), "Addon a1_head_gentle_smile (zoom)", fill=(180, 30, 60))
    out_sheet = os.path.join(KF_DIR, "prep_v2_vol1_check.png")
    sheet.save(out_sheet)
    print("Saved verification sheet:", out_sheet)


if __name__ == "__main__":
    main()
