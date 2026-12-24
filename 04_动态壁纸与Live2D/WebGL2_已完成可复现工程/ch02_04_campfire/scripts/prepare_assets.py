"""Asset preparation, RGB edge decontamination, dual atlases & verification for ch02_04_campfire."""

from pathlib import Path
import sys
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter

PROJECT_DIR = Path(r"<WALLPAPER_WORKSPACE>\projects\ch02_04_campfire")
RAW_DIR = PROJECT_DIR / "raw_layers"
SRC_CG = PROJECT_DIR / "source" / "cg_ch02_04.png"
OUT_DIR = PROJECT_DIR / "wallpaper" / "assets"
SCRIPT_DIR = PROJECT_DIR / "scripts"
TARGET_W, TARGET_H = 1536, 864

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


def build_atlases(sheet_path: Path, out_dir: Path, cols: int = 4, rows: int = 2, cell_size: int = 256, sigma_mid: float = 2.8) -> None:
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
            atlas_mid[r * cell_size : (r + 1) * cell_size, c * cell_size : (c + 1) * cell_size] = bake(crop, cell_size * 0.68, sigma_mid, 1.2)
            atlas_bokeh[r * cell_size : (r + 1) * cell_size, c * cell_size : (c + 1) * cell_size] = bake(crop, cell_size * 0.49, 12.0, 1.45)

    stem = sheet_path.stem.replace("_sheet", "")
    save_rgba(decontaminate_rgb(atlas_mid, iterations=6), out_dir / f"{stem}_atlas.png")
    save_rgba(decontaminate_rgb(atlas_bokeh, iterations=6), out_dir / f"{stem}_bokeh_atlas.png")


def build_verify_sheet(src_rgb: np.ndarray) -> None:
    def comp(c1_h: str, c2_h: str, slime: str) -> Image.Image:
        c = Image.open(OUT_DIR / "01_bg_clean.png").convert("RGBA")
        order = [
            "03_bg_lantern.png",
            "c1_01_hair_back_cloak.png",
            "c1_02_body_staff.png",
            c1_h,
            "c1_05_hair_front.png",
            "08_c2_tail.png",
            "c2_01_hair_back.png",
            "c2_02_body_hands.png",
            "c2_03_ears.png",
            c2_h,
            "c2_06_hair_front.png",
            slime,
            "04_fg_campfire.png",
            "05_fg_right_props.png",
        ]
        for fn in order:
            c = Image.alpha_composite(c, Image.open(OUT_DIR / fn).convert("RGBA"))
        return c.convert("RGB")

    orig = Image.fromarray(src_rgb, mode="RGB")
    c_open = comp("c1_03_head_open.png", "c2_04_head_open.png", "06_c3_slime_open.png")
    c_closed = comp("c1_04_head_blink_closed.png", "c2_05_head_blink_closed.png", "07_c3_slime_blink.png")

    panel = Image.new("RGB", (1536, 900), (16, 16, 26))
    panel.paste(orig.resize((766, 431), Image.Resampling.LANCZOS), (0, 0))
    panel.paste(c_open.resize((766, 431), Image.Resampling.LANCZOS), (770, 0))

    c1_box = (870, 75, 1110, 275)
    c2_box = (460, 155, 690, 365)
    slime_box = (130, 445, 470, 720)
    panel.paste(c_open.crop(c1_box).resize((245, 205), Image.Resampling.LANCZOS), (0, 440))
    panel.paste(c_closed.crop(c1_box).resize((245, 205), Image.Resampling.LANCZOS), (252, 440))
    panel.paste(c_open.crop(c2_box).resize((230, 205), Image.Resampling.LANCZOS), (506, 440))
    panel.paste(c_closed.crop(c2_box).resize((230, 205), Image.Resampling.LANCZOS), (744, 440))
    panel.paste(c_open.crop(slime_box).resize((265, 205), Image.Resampling.LANCZOS), (984, 440))
    panel.paste(c_closed.crop(slime_box).resize((265, 205), Image.Resampling.LANCZOS), (1258, 440))

    panel.paste(Image.open(OUT_DIR / "01_bg_clean.png").convert("RGB").resize((380, 214), Image.Resampling.LANCZOS), (0, 660))
    panel.paste(Image.open(OUT_DIR / "09_fx_fire_embers_atlas.png").convert("RGB").resize((420, 210), Image.Resampling.LANCZOS), (390, 660))
    panel.paste(Image.open(OUT_DIR / "10_fx_magic_stars_atlas.png").convert("RGB").resize((420, 210), Image.Resampling.LANCZOS), (820, 660))
    panel.paste(c_open.crop((0, 520, 420, 864)).resize((275, 214), Image.Resampling.LANCZOS), (1250, 660))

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

    rgba_files = [
        "03_bg_lantern.png",
        "04_fg_campfire.png",
        "05_fg_right_props.png",
        "06_c3_slime_open.png",
        "07_c3_slime_blink.png",
        "08_c2_tail.png",
        "c1_01_hair_back_cloak.png",
        "c1_02_body_staff.png",
        "c1_03_head_open.png",
        "c1_04_head_blink_closed.png",
        "c1_05_hair_front.png",
        "c2_01_hair_back.png",
        "c2_02_body_hands.png",
        "c2_03_ears.png",
        "c2_04_head_open.png",
        "c2_05_head_blink_closed.png",
        "c2_06_hair_front.png",
    ]
    for fn in rgba_files:
        arr = decontaminate_rgb(load_rgba(RAW_DIR / fn), iterations=8)
        save_rgba(arr, OUT_DIR / fn)
        print(f"[RGBA ] {fn}")

    build_atlases(RAW_DIR / "09_fx_fire_embers_sheet.png", OUT_DIR, sigma_mid=2.2)
    build_atlases(RAW_DIR / "10_fx_magic_stars_sheet.png", OUT_DIR, sigma_mid=2.4)
    print("[ATLAS] 09_fx_fire_embers & 10_fx_magic_stars built")
    build_verify_sheet(src_rgb)


if __name__ == "__main__":
    main()
