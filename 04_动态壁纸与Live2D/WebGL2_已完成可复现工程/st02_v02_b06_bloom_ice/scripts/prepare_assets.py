#!/usr/bin/env python3
"""Phase 2 asset preparation for st02_v02_b06_bloom_ice (Rozelica — Bloom Inside Ice)."""

import json
import sys
from pathlib import Path
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, binary_dilation, binary_fill_holes

SKILL_SCRIPTS = Path(r"<WALLPAPER_WORKSPACE>\.agents\skills\anime-25d-wallpaper\scripts")
sys.path.insert(0, str(SKILL_SCRIPTS))
import qc_and_bleed as qb

PROJ = Path(r"<WALLPAPER_WORKSPACE>\projects\02_终焉魔女的幸福\st02_v02_b06_bloom_ice")
RAW = PROJ / "raw_layers"
SRC = PROJ / "source" / "v02_cg_b06_bloom_inside_ice.png"
OUT = PROJ / "wallpaper" / "assets"
DBG = PROJ / "review" / "prep_debug"
OUT.mkdir(parents=True, exist_ok=True)
DBG.mkdir(parents=True, exist_ok=True)


def main():
    src_rgb = np.array(Image.open(SRC).convert("RGB"))
    h, w = src_rgb.shape[:2]
    print(f"Source CG: {w}x{h}")

    names = [
        "01b_bg_far_clean.png",
        "02_bg_depth.png",
        "02b_mid_ice_crystals_roses.png",
        "02c_sky_ice_ribbons.png",
        "03_fg_rose_vines.png",
        "04_char_hair_back.png",
        "05_char_body_torso.png",
        "06_char_skirt_petticoat.png",
        "07_char_rose_staff.png",
        "07b_staff_rose_bloom_glow.png",
        "08_char_head_open.png",
        "09_char_head_blink_closed.png",
        "10_char_head_smile.png",
        "10b_char_head_fearless_smile.png",
        "11_char_hair_front.png",
    ]
    imgs = {}
    for fn in names:
        im = Image.open(RAW / fn)
        if fn == "01b_bg_far_clean.png":
            imgs[fn] = np.array(im.convert("RGB"))
        elif fn == "02_bg_depth.png":
            imgs[fn] = np.array(im.convert("L"))
        else:
            imgs[fn] = np.array(im.convert("RGBA"))

    # 1. Unified contour lock across all 4 head variants
    heads = ["08_char_head_open.png", "09_char_head_blink_closed.png", "10_char_head_smile.png", "10b_char_head_fearless_smile.png"]
    ha = imgs["08_char_head_open.png"][:, :, 3]
    for fn in heads[1:]:
        imgs[fn][:, :, 3] = np.minimum(imgs[fn][:, :, 3], ha)

    # 2. Extract 07c_left_hand_grip.png from 05_char_body_torso.png ONLY where her left hand/fingers grip the staff
    # Compare source vs body vs staff inside grip ROI x=[800,860], y=[375,440]
    body = imgs["05_char_body_torso.png"]
    staff = imgs["07_char_rose_staff.png"]
    grip = np.zeros_like(body)
    gx0, gy0, gx1, gy1 = 805, 382, 855, 434
    sub_b = body[gy0:gy1, gx0:gx1]
    sub_s = staff[gy0:gy1, gx0:gx1]
    sub_src = src_rgb[gy0:gy1, gx0:gx1].astype(np.float32)
    # Pixels in the grip ROI that are bright skin (much brighter/warmer than dark thorny staff shaft)
    # AND actually lie on top of or adjacent to the staff shaft!
    bf = sub_b[:, :, :3].astype(np.float32)
    sf = sub_s[:, :, :3].astype(np.float32)
    b_lum = 0.299 * bf[:, :, 0] + 0.587 * bf[:, :, 1] + 0.114 * bf[:, :, 2]
    src_lum = 0.299 * sub_src[:, :, 0] + 0.587 * sub_src[:, :, 1] + 0.114 * sub_src[:, :, 2]
    near_staff = binary_dilation(sub_s[:, :, 3] > 30, iterations=5)
    # Exclude the white cuff sleeve far left; keep only fingers gripping across the shaft
    yy, xx = np.mgrid[gy0:gy1, gx0:gx1]
    # Staff diagonal line runs roughly from (822,430) up-right to (850,390)
    skin_finger = (sub_b[:, :, 3] > 100) & (b_lum > 140) & (bf[:, :, 0] - bf[:, :, 2] > 10) & near_staff
    # Keep fingers crossing shaft tightly (compare closeness to source skin vs staff)
    hand_mask = np.zeros((gy1 - gy0, gx1 - gx0), dtype=np.float32)
    hand_mask[skin_finger & (src_lum > 125)] = 1.0
    # Slight smooth feathering
    hand_mask = gaussian_filter(hand_mask, sigma=0.7)
    hand_mask = np.clip(hand_mask * 1.15, 0.0, 1.0)
    grip[gy0:gy1, gx0:gx1, :3] = sub_b[:, :, :3]
    grip[gy0:gy1, gx0:gx1, 3] = np.clip(np.round(sub_b[:, :, 3].astype(np.float32) * hand_mask), 0, 255).astype(np.uint8)
    print("Grip layer pixels (A>60):", int(np.count_nonzero(grip[:, :, 3] > 60)))

    # 3. Extract 02b_mid_roses_mask.png from 02b_mid_ice_crystals_roses.png (crimson rose blossoms for chain-bloom glow!)
    mid = imgs["02b_mid_ice_crystals_roses.png"]
    mf = mid[:, :, :3].astype(np.float32)
    red_chroma = mf[:, :, 0] - np.maximum(mf[:, :, 1], mf[:, :, 2])
    rose_bin = (mid[:, :, 3] > 100) & (red_chroma > 28.0) & (mf[:, :, 0] > 95.0)
    rose_mask = np.clip(gaussian_filter(rose_bin.astype(np.float32), sigma=3.2) * 1.8, 0.0, 1.0)
    # Also boost soft falloff directly over crimson centers
    rose_mask_u8 = np.clip(np.round(rose_mask * 255.0), 0, 255).astype(np.uint8)
    print("Midground rose glow mask pixels (>30):", int(np.count_nonzero(rose_mask_u8 > 30)))

    # 4. Measure boots contact baseline & staff rose tip coordinates
    bys, bxs = np.where(body[:, :, 3] > 128)
    print(f"Body foot baseline y_max={bys.max()}, x range=[{bxs.min()}, {bxs.max()}]")
    st_diff = np.linalg.norm(
        imgs["07b_staff_rose_bloom_glow.png"][:, :, :3].astype(np.float32)
        - imgs["07_char_rose_staff.png"][:, :, :3].astype(np.float32), axis=2
    )
    rys, rxs = np.where((st_diff > 25) & (imgs["07b_staff_rose_bloom_glow.png"][:, :, 3] > 60))
    if len(rxs):
        print(f"Staff rose bloom centroid: ({rxs.mean():.1f}, {rys.mean():.1f})")

    # 5. Smooth depth map & save all cleaned assets
    imgs["02_bg_depth.png"] = np.clip(np.round(gaussian_filter(imgs["02_bg_depth.png"].astype(np.float32), sigma=12.0)), 0, 255).astype(np.uint8)
    for fn, arr in imgs.items():
        if fn == "01b_bg_far_clean.png":
            Image.fromarray(arr, mode="RGB").save(OUT / fn, optimize=True)
        elif fn == "02_bg_depth.png":
            Image.fromarray(arr, mode="L").save(OUT / fn, optimize=True)
        else:
            Image.fromarray(qb.decontaminate_rgb(arr, iterations=8), mode="RGBA").save(OUT / fn, optimize=True)
    Image.fromarray(qb.decontaminate_rgb(grip, iterations=6), mode="RGBA").save(OUT / "07c_left_hand_grip.png", optimize=True)
    Image.fromarray(rose_mask_u8, mode="L").save(OUT / "02b_mid_roses_mask.png", optimize=True)

    # 6. Dual-DoF rose petal & gold spark atlases
    qb.cmd_build_atlases(RAW / "12_fx_rose_petals_sheet.png", OUT, cols=4, rows=2, cell_size=256)

    # 7. Debug composite check (staff BEHIND body/skirt, grip IN FRONT)
    comp = Image.fromarray(imgs["01b_bg_far_clean.png"], mode="RGB").convert("RGBA")
    for ly in [
        imgs["02c_sky_ice_ribbons.png"],
        imgs["02b_mid_ice_crystals_roses.png"],
        imgs["04_char_hair_back.png"],
        imgs["07_char_rose_staff.png"],
        imgs["05_char_body_torso.png"],
        imgs["06_char_skirt_petticoat.png"],
        grip,
        imgs["08_char_head_open.png"],
        imgs["11_char_hair_front.png"],
        imgs["03_fg_rose_vines.png"],
    ]:
        comp = Image.alpha_composite(comp, Image.fromarray(ly, mode="RGBA"))
    # Side-by-side grip check
    x0, y0, x1, y1 = 700, 320, 920, 500
    chk = Image.new("RGB", (2 * (x1 - x0), y1 - y0))
    chk.paste(Image.fromarray(src_rgb[y0:y1, x0:x1]), (0, 0))
    chk.paste(comp.convert("RGB").crop((x0, y0, x1, y1)), (x1 - x0, 0))
    chk.resize((880, 360), Image.LANCZOS).save(DBG / "grip_zorder_check.png")

    # Head expressions strip: open | blink_closed | smile | fearless_smile
    hx0, hy0, hx1, hy1 = 695, 165, 805, 280
    hstrip = Image.new("RGB", (4 * (hx1 - hx0), hy1 - hy0), (245, 245, 245))
    for i, fn in enumerate(heads):
        a_arr = imgs[fn][hy0:hy1, hx0:hx1]
        a = a_arr[:, :, 3:4].astype(np.float32) / 255.0
        p = np.clip(a_arr[:, :, :3].astype(np.float32) * a + 245 * (1 - a), 0, 255).astype(np.uint8)
        hstrip.paste(Image.fromarray(p), (i * (hx1 - hx0), 0))
    hstrip.resize((1320, 345), Image.LANCZOS).save(DBG / "expressions_strip.png")
    Image.fromarray(rose_mask_u8).save(DBG / "mid_roses_mask_preview.png")
    print("Prepared bloom_ice assets successfully.")


if __name__ == "__main__":
    main()
