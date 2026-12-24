"""Asset preparation, RGB edge decontamination, water mask feathering, atlases & verification for ch02_11_sunset."""

from pathlib import Path
import sys
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter

PROJECT_DIR = Path(r"<WALLPAPER_WORKSPACE>\projects\ch02_11_sunset")
RAW_DIR = PROJECT_DIR / "raw_layers"
SRC_CG = PROJECT_DIR / "source" / "cg_ch02_11.png"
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
            255.0,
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
            atlas_mid[r * cell_size : (r + 1) * cell_size, c * cell_size : (c + 1) * cell_size] = bake(crop, cell_size * 0.68, 2.8, 1.25)
            atlas_bokeh[r * cell_size : (r + 1) * cell_size, c * cell_size : (c + 1) * cell_size] = bake(crop, cell_size * 0.49, 12.5, 1.50)

    stem = sheet_path.stem.replace("_sheet", "")
    save_rgba(decontaminate_rgb(atlas_mid, iterations=6), out_dir / f"{stem}_atlas.png")
    save_rgba(decontaminate_rgb(atlas_bokeh, iterations=6), out_dir / f"{stem}_bokeh_atlas.png")


def build_verify_sheet(src_rgb: np.ndarray, water_mask: np.ndarray) -> None:
    def comp(c2_h: str, c3_h: str) -> Image.Image:
        c = Image.open(OUT_DIR / "01_bg_clean.png").convert("RGBA")
        order = [
            "c3_01_hair_tail_back.png",
            "c3_02_coat_tails.png",
            "c3_03_body_legs.png",
            "c3_04_ears.png",
            c3_h,
            "c3_07_hair_front.png",
            "c2_01_hair_back.png",
            "c2_02_cloak_billow.png",
            "c2_03_body_skirt_staff.png",
            c2_h,
            "c2_06_hair_front.png",
            "c1_01_hair_ribbon_back.png",
            "c1_02_body_dress.png",
            "c1_03_sheer_sleeves.png",
            "c1_04_hair_front_ahoge.png",
            "04_fg_tree_canopy.png",
            "05_fg_meadow_flowers.png",
        ]
        for fn in order:
            c = Image.alpha_composite(c, Image.open(OUT_DIR / fn).convert("RGBA"))
        return c.convert("RGB")

    orig = Image.fromarray(src_rgb, mode="RGB")
    c_open = comp("c2_04_head_open.png", "c3_05_head_open.png")
    c_closed = comp("c2_05_head_blink_closed.png", "c3_06_head_blink_closed.png")

    bg_rgb = np.array(Image.open(OUT_DIR / "01_bg_clean.png").convert("RGB"), dtype=np.float32)
    wm = water_mask / 255.0
    bg_ov = bg_rgb.copy()
    bg_ov[:, :, 1] = np.clip(bg_ov[:, :, 1] + wm * 75.0, 0, 255)
    bg_ov[:, :, 2] = np.clip(bg_ov[:, :, 2] + wm * 110.0, 0, 255)
    bg_ov_im = Image.fromarray(bg_ov.astype(np.uint8), mode="RGB")

    panel = Image.new("RGB", (1672, 941), (26, 22, 30))
    panel.paste(orig.resize((834, 469), Image.Resampling.LANCZOS), (0, 0))
    panel.paste(c_open.resize((834, 469), Image.Resampling.LANCZOS), (838, 0))

    # Hand clasp, c2 open/closed, c3 open/closed, c1 face
    panel.paste(c_open.crop((730, 230, 960, 420)).resize((260, 215), Image.Resampling.LANCZOS), (0, 476))
    panel.paste(c_open.crop((545, 75, 730, 260)).resize((220, 215), Image.Resampling.LANCZOS), (268, 476))
    panel.paste(c_closed.crop((545, 75, 730, 260)).resize((220, 215), Image.Resampling.LANCZOS), (496, 476))
    panel.paste(c_open.crop((200, 40, 380, 210)).resize((220, 215), Image.Resampling.LANCZOS), (724, 476))
    panel.paste(c_closed.crop((200, 40, 380, 210)).resize((220, 215), Image.Resampling.LANCZOS), (952, 476))
    panel.paste(c_open.crop((910, 50, 1120, 270)).resize((220, 215), Image.Resampling.LANCZOS), (1180, 476))
    panel.paste(Image.open(OUT_DIR / "06_fx_golden_petals_atlas.png").convert("RGB").resize((260, 130), Image.Resampling.LANCZOS), (1408, 476))

    # Bottom row: water mask overlay & clean bg
    panel.paste(bg_ov_im.resize((420, 236), Image.Resampling.LANCZOS), (0, 700))
    panel.paste(Image.open(OUT_DIR / "01_bg_clean.png").convert("RGB").resize((420, 236), Image.Resampling.LANCZOS), (430, 700))
    panel.paste(bg_ov_im.crop((950, 560, 1672, 941)).resize((420, 222), Image.Resampling.LANCZOS), (860, 700))
    panel.paste(Image.open(OUT_DIR / "c1_03_sheer_sleeves.png").convert("RGB").crop((700, 230, 1220, 720)).resize((260, 236), Image.Resampling.LANCZOS), (1290, 700))

    panel.save(SCRIPT_DIR / "prep_verify.png")
    print("[VERIFY] Saved:", SCRIPT_DIR / "prep_verify.png")


def main() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    SCRIPT_DIR.mkdir(parents=True, exist_ok=True)
    src_rgb = load_rgb(SRC_CG)

    Image.fromarray(load_rgb(RAW_DIR / "01_bg_clean.png"), mode="RGB").save(OUT_DIR / "01_bg_clean.png", optimize=True)
    depth = np.array(Image.open(RAW_DIR / "02_bg_depth.png").convert("L").resize((TARGET_W, TARGET_H), Image.Resampling.LANCZOS), dtype=np.float32)
    depth_s = gaussian_filter(depth, sigma=12.0)
    Image.fromarray(np.clip(np.round(depth_s), 0, 255).astype(np.uint8), mode="L").save(OUT_DIR / "02_bg_depth.png", optimize=True)

    wm = np.array(Image.open(RAW_DIR / "03_bg_water_mask.png").convert("L").resize((TARGET_W, TARGET_H), Image.Resampling.LANCZOS), dtype=np.float32)
    wm_s = gaussian_filter(wm, sigma=2.0)
    Image.fromarray(np.clip(np.round(wm_s), 0, 255).astype(np.uint8), mode="L").save(OUT_DIR / "03_bg_water_mask.png", optimize=True)
    print(f"[WATER] 03_bg_water_mask.png smoothed (sigma=2.0), active%={(wm_s > 20).mean()*100:.2f}%")

    rgba_files = [
        "04_fg_tree_canopy.png",
        "05_fg_meadow_flowers.png",
        "c1_01_hair_ribbon_back.png",
        "c1_02_body_dress.png",
        "c1_03_sheer_sleeves.png",
        "c1_04_hair_front_ahoge.png",
        "c2_01_hair_back.png",
        "c2_02_cloak_billow.png",
        "c2_03_body_skirt_staff.png",
        "c2_04_head_open.png",
        "c2_05_head_blink_closed.png",
        "c2_06_hair_front.png",
        "c3_01_hair_tail_back.png",
        "c3_02_coat_tails.png",
        "c3_03_body_legs.png",
        "c3_04_ears.png",
        "c3_05_head_open.png",
        "c3_06_head_blink_closed.png",
        "c3_07_hair_front.png",
    ]
    for fn in rgba_files:
        arr = decontaminate_rgb(load_rgba(RAW_DIR / fn), iterations=8)
        save_rgba(arr, OUT_DIR / fn)
        print(f"[RGBA ] {fn}")

    build_atlases(RAW_DIR / "06_fx_golden_petals_sheet.png", OUT_DIR)
    print("[ATLAS] 06_fx_golden_petals_atlas.png & bokeh built")
    build_verify_sheet(src_rgb, wm_s)


if __name__ == "__main__":
    main()
