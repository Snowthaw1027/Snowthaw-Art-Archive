"""Asset preparation, RGB edge decontamination, atlases & verification for ch01_02_bedroom."""

from pathlib import Path
import sys
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter

PROJECT_DIR = Path(r"<WALLPAPER_WORKSPACE>\projects\ch01_02_bedroom")
RAW_DIR = PROJECT_DIR / "raw_layers"
SRC_CG = PROJECT_DIR / "source" / "cg_ch01_02.png"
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
            atlas_mid[r * cell_size : (r + 1) * cell_size, c * cell_size : (c + 1) * cell_size] = bake(crop, cell_size * 0.68, 3.8, 1.2)
            atlas_bokeh[r * cell_size : (r + 1) * cell_size, c * cell_size : (c + 1) * cell_size] = bake(crop, cell_size * 0.49, 13.5, 1.5)

    stem = sheet_path.stem.replace("_sheet", "")
    save_rgba(decontaminate_rgb(atlas_mid, iterations=6), out_dir / f"{stem}_atlas.png")
    save_rgba(decontaminate_rgb(atlas_bokeh, iterations=6), out_dir / f"{stem}_bokeh_atlas.png")


def build_verify_sheet(src_rgb: np.ndarray) -> None:
    def comp(c1_head: str, c2_head: str) -> Image.Image:
        c = Image.open(OUT_DIR / "01_bg_clean.png").convert("RGBA")
        order = [
            "03_bg_curtains.png",
            "04_bg_hanging_plants.png",
            "c2_01_tail.png",
            "c2_02_hair_back.png",
            "c2_03_body_legs.png",
            "c2_04_ears_ahoge.png",
            c2_head,
            "c2_07_hair_front.png",
            "c2_08_temple_arm.png",
            "c1_01_hair_back.png",
            "c1_02_body_book.png",
            "c1_03_pointing_arm.png",
            c1_head,
            "c1_06_hair_front.png",
        ]
        for fn in order:
            c = Image.alpha_composite(c, Image.open(OUT_DIR / fn).convert("RGBA"))
        return c.convert("RGB")

    orig = Image.fromarray(src_rgb, mode="RGB")
    c_base = comp("c1_04_head_base.png", "c2_05_head_base.png")
    c_peek = comp("c1_05_head_open_peek.png", "c2_06_head_peek_half.png")

    panel = Image.new("RGB", (1536, 900), (26, 22, 20))
    panel.paste(orig.resize((766, 431), Image.Resampling.LANCZOS), (0, 0))
    panel.paste(c_base.resize((766, 431), Image.Resampling.LANCZOS), (770, 0))

    # Row 2: c1 base/peek face, c2 base/peek face, bg clean
    c1_box = (375, 70, 625, 290)
    c2_box = (935, 205, 1215, 445)
    panel.paste(c_base.crop(c1_box).resize((260, 228), Image.Resampling.LANCZOS), (0, 440))
    panel.paste(c_peek.crop(c1_box).resize((260, 228), Image.Resampling.LANCZOS), (266, 440))
    panel.paste(c_base.crop(c2_box).resize((266, 228), Image.Resampling.LANCZOS), (536, 440))
    panel.paste(c_peek.crop(c2_box).resize((266, 228), Image.Resampling.LANCZOS), (808, 440))
    panel.paste(Image.open(OUT_DIR / "01_bg_clean.png").convert("RGB").resize((400, 225), Image.Resampling.LANCZOS), (1084, 440))

    # Row 3: arm/temple/tail/atlas checks
    panel.paste(c_base.crop((540, 175, 735, 580)).resize((190, 210), Image.Resampling.LANCZOS), (0, 678))
    panel.paste(c_base.crop((860, 270, 1080, 640)).resize((190, 210), Image.Resampling.LANCZOS), (200, 678))
    panel.paste(c_base.crop((1230, 310, 1480, 710)).resize((190, 210), Image.Resampling.LANCZOS), (400, 678))
    panel.paste(Image.open(OUT_DIR / "05_fx_morning_atlas.png").convert("RGB").resize((420, 210), Image.Resampling.LANCZOS), (600, 678))
    # Diff preview between base & peek
    diff_c1 = np.clip(np.abs(np.array(c_base.crop(c1_box), dtype=np.int16) - np.array(c_peek.crop(c1_box), dtype=np.int16)).astype(np.float32) * 3.0, 0, 255).astype(np.uint8)
    diff_c2 = np.clip(np.abs(np.array(c_base.crop(c2_box), dtype=np.int16) - np.array(c_peek.crop(c2_box), dtype=np.int16)).astype(np.float32) * 3.0, 0, 255).astype(np.uint8)
    panel.paste(Image.fromarray(diff_c1).resize((230, 200), Image.Resampling.LANCZOS), (1030, 678))
    panel.paste(Image.fromarray(diff_c2).resize((230, 200), Image.Resampling.LANCZOS), (1270, 678))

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
        "03_bg_curtains.png",
        "04_bg_hanging_plants.png",
        "c1_01_hair_back.png",
        "c1_02_body_book.png",
        "c1_03_pointing_arm.png",
        "c1_04_head_base.png",
        "c1_05_head_open_peek.png",
        "c1_06_hair_front.png",
        "c2_01_tail.png",
        "c2_02_hair_back.png",
        "c2_03_body_legs.png",
        "c2_04_ears_ahoge.png",
        "c2_05_head_base.png",
        "c2_06_head_peek_half.png",
        "c2_07_hair_front.png",
        "c2_08_temple_arm.png",
    ]
    for fn in rgba_files:
        arr = decontaminate_rgb(load_rgba(RAW_DIR / fn), iterations=8)
        save_rgba(arr, OUT_DIR / fn)
        print(f"[RGBA ] {fn}")

    build_atlases(RAW_DIR / "05_fx_morning_sheet.png", OUT_DIR)
    print("[ATLAS] 05_fx_morning_atlas.png & bokeh built")
    build_verify_sheet(src_rgb)


if __name__ == "__main__":
    main()
