#!/usr/bin/env python3
"""Generate crisp Chinese-titled gallery contact sheets (全览图) for GitHub showcase & quick visual review."""

from __future__ import annotations

import argparse
import json
import math
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

REPO = Path(__file__).resolve().parent.parent
OUT_DIR = REPO / "00_全览图与索引"
HAIR_TEST_SUMMARY: Path | None = None

IMG_EXTS = {".png", ".jpg", ".jpeg", ".webp", ".gif"}

BG_COLOR = (20, 22, 28)
CARD_BG = (30, 33, 42)
BORDER_COLOR = (52, 58, 72)
TITLE_COLOR = (242, 244, 248)
SUB_COLOR = (165, 174, 192)
ACCENT_COLOR = (120, 185, 255)
CHECK_A = (44, 48, 58)
CHECK_B = (62, 67, 80)


def load_font(size: int, bold: bool = False) -> ImageFont.FreeTypeFont:
    candidates = [
        r"C:\Windows\Fonts\msyhbd.ttc" if bold else r"C:\Windows\Fonts\msyh.ttc",
        r"C:\Windows\Fonts\simhei.ttf",
        r"C:\Windows\Fonts\Dengb.ttf" if bold else r"C:\Windows\Fonts\Deng.ttf",
        r"C:\Windows\Fonts\simsun.ttc",
    ]
    for p in candidates:
        if Path(p).exists():
            return ImageFont.truetype(p, size)
    raise RuntimeError("No Chinese TrueType font found under C:\\Windows\\Fonts")


def make_checker(w: int, h: int, tile: int = 12) -> Image.Image:
    base = Image.new("RGB", (w, h), CHECK_A)
    d = ImageDraw.Draw(base)
    for y in range(0, h, tile):
        for x in range(0, w, tile):
            if ((x // tile) + (y // tile)) % 2 == 1:
                d.rectangle([x, y, min(w - 1, x + tile - 1), min(h - 1, y + tile - 1)], fill=CHECK_B)
    return base


def fit_thumbnail(path: Path, box_w: int, box_h: int, checkerboard: bool = True) -> Image.Image:
    with Image.open(path) as raw:
        has_alpha = raw.mode in ("RGBA", "LA") or ("transparency" in raw.info)
        if getattr(raw, "is_animated", False):
            raw.seek(0)
        im = raw.convert("RGBA") if has_alpha else raw.convert("RGB")
        iw, ih = im.size
        scale = min(box_w / max(1, iw), box_h / max(1, ih))
        nw, nh = max(1, int(round(iw * scale))), max(1, int(round(ih * scale)))
        resized = im.resize((nw, nh), Image.Resampling.LANCZOS)

    canvas = make_checker(box_w, box_h, tile=10) if (checkerboard and has_alpha) else Image.new("RGB", (box_w, box_h), (24, 26, 33))
    ox = (box_w - nw) // 2
    oy = (box_h - nh) // 2
    if has_alpha:
        canvas.paste(resized, (ox, oy), resized)
    else:
        canvas.paste(resized, (ox, oy))
    return canvas


def truncate_text(draw: ImageDraw.ImageDraw, text: str, font: ImageFont.FreeTypeFont, max_w: int) -> str:
    if draw.textlength(text, font=font) <= max_w:
        return text
    t = text
    while len(t) > 4 and draw.textlength(t + "…", font=font) > max_w:
        t = t[:-1]
    return t + "…"


def render_sheet(
    out_path: Path,
    title: str,
    subtitle: str,
    items: list[tuple[Path, str]],  # (path, label)
    *,
    cols: int = 8,
    thumb_w: int = 310,
    thumb_h: int = 310,
    checkerboard: bool = True,
    max_width: int = 2800,
) -> None:
    if not items:
        print(f"[SKIP] No items for {out_path.name}")
        return
    pad = 22
    gap = 14
    label_h = 34
    header_h = 104
    card_w = thumb_w + 12
    card_h = thumb_h + label_h + 10
    rows = math.ceil(len(items) / cols)
    total_w = pad * 2 + cols * card_w + (cols - 1) * gap
    total_h = header_h + pad + rows * card_h + (rows - 1) * gap + pad

    img = Image.new("RGB", (total_w, total_h), BG_COLOR)
    d = ImageDraw.Draw(img)
    f_title = load_font(38, bold=True)
    f_sub = load_font(20, bold=False)
    f_lbl = load_font(15, bold=False)

    d.rectangle([0, 0, total_w, header_h], fill=(26, 29, 38))
    d.rectangle([0, header_h - 3, total_w, header_h], fill=ACCENT_COLOR)
    d.text((pad, 20), title, font=f_title, fill=TITLE_COLOR)
    d.text((pad, 69), subtitle, font=f_sub, fill=SUB_COLOR)

    for idx, (path, lbl) in enumerate(items):
        r = idx // cols
        c = idx % cols
        x = pad + c * (card_w + gap)
        y = header_h + pad + r * (card_h + gap)
        d.rounded_rectangle([x, y, x + card_w, y + card_h], radius=8, fill=CARD_BG, outline=BORDER_COLOR, width=1)
        try:
            th = fit_thumbnail(path, thumb_w, thumb_h, checkerboard=checkerboard)
            img.paste(th, (x + 6, y + 6))
        except Exception as e:
            d.text((x + 12, y + thumb_h // 2), f"ERR: {e}"[:24], font=f_lbl, fill=(255, 110, 110))
        short_lbl = truncate_text(d, lbl, f_lbl, thumb_w - 4)
        d.text((x + 8, y + thumb_h + 12), short_lbl, font=f_lbl, fill=(215, 222, 234))

    if img.width > max_width:
        nh = int(round(img.height * (max_width / img.width)))
        img = img.resize((max_width, nh), Image.Resampling.LANCZOS)

    out_path.parent.mkdir(parents=True, exist_ok=True)
    img.save(out_path, "JPEG", quality=88, optimize=True)
    print(f"[SHEET] {out_path.name} ({img.width}x{img.height}, {len(items)} items, {out_path.stat().st_size//1024} KB)")


def list_imgs(d: Path, *, recursive: bool = True) -> list[Path]:
    if not d.exists():
        return []
    it = d.rglob("*") if recursive else d.glob("*")
    return sorted(p for p in it if p.is_file() and p.suffix.lower() in IMG_EXTS)


def label_rel(p: Path, base: Path) -> str:
    rel = p.relative_to(base)
    if len(rel.parts) == 1:
        return p.stem
    return f"{rel.parts[0]} / {p.stem}"


def build_all_sheets() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)

    # 1. 01_总览_角色立绘_魔物使之女.jpg (formal sprites + cleaned NPCs, excluding tiny rig pieces)
    m_base = REPO / "01_角色立绘与差分" / "魔物使之女_MamonoV01"
    m_items = [(p, label_rel(p, m_base / "正式立绘")) for p in list_imgs(m_base / "正式立绘") if p.parent.name != "avatars"]
    m_npc = [(p, f"NPC/{p.stem}") for p in list_imgs(m_base / "清洗后NPC与魔物立绘")]
    all_m = m_items + m_npc
    # Sample evenly only if huge? 139 + 49 = ~188? Let's keep up to 120 or show all if <= 200
    render_sheet(
        OUT_DIR / "01_总览_角色立绘_魔物使之女.jpg",
        "角色立绘全览 · 魔物使之女 (Mamono V01)",
        f"共收录正式立绘 {len(m_items)} 张 + 清洗后 NPC/魔物 {len(m_npc)} 张（棋盘格表示原生 RGBA 透明）",
        all_m,
        cols=10,
        thumb_w=240,
        thumb_h=300,
        checkerboard=True,
    )

    # 2. 02_总览_角色立绘_终焉魔女与短篇视觉小说.jpg
    s2_root = REPO / "01_角色立绘与差分" / "终焉魔女的幸福_Snowthaw02"
    s14_root = REPO / "01_角色立绘与差分" / "廉洁微电影_Snowthaw1439"
    gl_root = REPO / "01_角色立绘与差分" / "噪点审查官_GlitchInspector" / "立绘"
    items_02 = (
        [(p, f"终焉/{p.stem}") for p in list_imgs(s2_root)]
        + [(p, f"1439/{p.stem}") for p in list_imgs(s14_root)]
        + [(p, f"噪点/{p.stem}") for p in list_imgs(gl_root)]
    )
    render_sheet(
        OUT_DIR / "02_总览_角色立绘_终焉魔女与短篇视觉小说.jpg",
        "角色立绘全览 · 终焉魔女 / 廉洁微电影 / 噪点审查官",
        f"汇总 Snowthaw 系列多项目代表立绘与 NPC，共展示 {len(items_02)} 张",
        items_02,
        cols=10,
        thumb_w=240,
        thumb_h=300,
        checkerboard=True,
    )

    # 3. 03_总览_角色立绘_猫和老鼠16位AI模型娘Q版.jpg (1 rep sprite per fighter + Gemini 5 sheet poses)
    tj_root = REPO / "01_角色立绘与差分" / "猫和老鼠_AI模型娘Q版"
    tj_items = []
    f16_dir = tj_root / "16位AI选手移动帧"
    if f16_dir.exists():
        for ch in sorted(d for d in f16_dir.iterdir() if d.is_dir()):
            for sub in ("right", "left"):
                p = ch / sub / "move_0.png"
                if p.exists():
                    tj_items.append((p, f"{ch.name} ({sub})"))
    g5_dir = tj_root / "Gemini五选手全动作与头像"
    for ch in sorted(d for d in g5_dir.iterdir() if d.is_dir()):
        for fn in ("avatar.png", "right/idle.png", "right/action_cat.png", "left/action_mouse.png", "right/stunned.png"):
            p = ch / fn
            if p.exists():
                tj_items.append((p, f"G5·{ch.name}/{Path(fn).stem}"))
    render_sheet(
        OUT_DIR / "03_总览_角色立绘_猫和老鼠16位AI模型娘Q版.jpg",
        "Q版角色精灵全览 · 猫和老鼠 × 16位 AI 模型娘选手",
        f"16 位选手双朝向代表帧 + Gemini/GPT 五选手全动作与头像抽样，共展示 {len(tj_items)} 张",
        tj_items,
        cols=8,
        thumb_w=300,
        thumb_h=300,
        checkerboard=True,
    )

    # 4. 04_总览_角色立绘_Gemini与AI拟人企划.jpg
    ai_root = REPO / "01_角色立绘与差分" / "Gemini与AI拟人企划"
    ai_items = (
        [(p, f"幻觉PV/{p.parent.name}/{p.stem}") for p in list_imgs(ai_root / "用户出现幻觉PV立绘") if p.name != "总览.jpg"]
        + [(p, f"五姐妹/{p.stem}") for p in list_imgs(ai_root / "模型娘头像与Q版" / "Gemini五姐妹")]
        + [(p, f"其他AI/{p.stem}") for p in list_imgs(ai_root / "模型娘头像与Q版" / "其他AI")]
        + [(p, f"Q版/{p.stem}") for p in list_imgs(ai_root / "模型娘头像与Q版" / "其他AI_Q版小人")]
        + [(p, f"告别曲/{p.stem}") for p in list_imgs(ai_root / "告别曲立绘与客串" / "告别曲主立绘")]
        + [(p, f"客串/{p.stem}") for p in list_imgs(ai_root / "告别曲立绘与客串" / "客串角色")]
    )
    render_sheet(
        OUT_DIR / "04_总览_角色立绘_Gemini与AI拟人企划.jpg",
        "角色立绘全览 · Gemini 与 AI 拟人企划（幻觉 PV / 模型娘 / 告别曲）",
        f"包含《Gemini认为你出现了幻觉》高清立绘、模型娘头像与 Q 版、告别曲主立绘与客串，共 {len(ai_items)} 张",
        ai_items,
        cols=9,
        thumb_w=270,
        thumb_h=270,
        checkerboard=True,
    )

    # 5. 05_总览_游戏BG_魔物使之女.jpg
    bg_mv = REPO / "02_游戏BG" / "魔物使之女_MamonoV01"
    bg_mv_items = [(p, p.stem) for p in list_imgs(bg_mv)]
    render_sheet(
        OUT_DIR / "05_总览_游戏BG_魔物使之女.jpg",
        "游戏背景 BG 全览 · 魔物使之女 (Mamono V01)",
        f"共收录正式背景与地图 {len(bg_mv_items)} 张",
        bg_mv_items,
        cols=7,
        thumb_w=360,
        thumb_h=203,
        checkerboard=False,
    )

    # 6. 06_总览_游戏BG_终焉魔女的幸福_上.jpg & _下.jpg
    bg_s2 = REPO / "02_游戏BG" / "终焉魔女的幸福_Snowthaw02"
    bg_s2_all = [(p, p.stem) for p in list_imgs(bg_s2)]
    mid = math.ceil(len(bg_s2_all) / 2)
    render_sheet(
        OUT_DIR / "06_总览_游戏BG_终焉魔女的幸福_上.jpg",
        "游戏背景 BG 全览 · 终焉魔女的幸福（上）",
        f"前 {mid} 张 / 共 {len(bg_s2_all)} 张",
        bg_s2_all[:mid],
        cols=6,
        thumb_w=420,
        thumb_h=236,
        checkerboard=False,
    )
    render_sheet(
        OUT_DIR / "06_总览_游戏BG_终焉魔女的幸福_下.jpg",
        "游戏背景 BG 全览 · 终焉魔女的幸福（下）",
        f"后 {len(bg_s2_all) - mid} 张 / 共 {len(bg_s2_all)} 张",
        bg_s2_all[mid:],
        cols=6,
        thumb_w=420,
        thumb_h=236,
        checkerboard=False,
    )

    # 7. 07_总览_游戏BG_短篇项目与告别曲场景.jpg
    bg_other = []
    for folder, tag in [
        ("廉洁微电影_Snowthaw1439", "1439"),
        ("噪点审查官_GlitchInspector", "噪点"),
        ("Gemini告别曲_场景与道具", "告别曲"),
    ]:
        d = REPO / "02_游戏BG" / folder
        bg_other.extend([(p, f"{tag}/{p.stem}") for p in list_imgs(d)])
    render_sheet(
        OUT_DIR / "07_总览_游戏BG_短篇项目与告别曲场景.jpg",
        "游戏背景 BG 与道具全览 · 廉洁微电影 / 噪点审查官 / 告别曲",
        f"廉洁微电影 / 噪点审查官 / 告别曲场景与道具，共 {len(bg_other)} 张",
        bg_other,
        cols=7,
        thumb_w=360,
        thumb_h=220,
        checkerboard=True,
    )

    # 8. 08_总览_游戏CG_魔物使之女.jpg
    cg_mv = REPO / "03_游戏CG与插画" / "魔物使之女_MamonoV01"
    cg_mv_items = [(p, label_rel(p, cg_mv)) for p in list_imgs(cg_mv)]
    render_sheet(
        OUT_DIR / "08_总览_游戏CG_魔物使之女.jpg",
        "游戏 CG 与插画全览 · 魔物使之女 (Mamono V01)",
        f"包含正式剧情 CG 与过场图，共 {len(cg_mv_items)} 张",
        cg_mv_items,
        cols=6,
        thumb_w=420,
        thumb_h=236,
        checkerboard=False,
    )

    # 9. 09_总览_游戏CG_终焉魔女与短篇与告别曲精选.jpg
    cg_items_09 = []
    for folder, tag in [
        ("终焉魔女的幸福_Snowthaw02", "终焉"),
        ("廉洁微电影_Snowthaw1439", "1439"),
        ("噪点审查官_GlitchInspector", "噪点"),
        ("动态壁纸母版插画", "壁纸母版"),
    ]:
        cg_items_09.extend([(p, f"{tag}/{p.stem}") for p in list_imgs(REPO / "03_游戏CG与插画" / folder)])
    fw_sel = REPO / "03_游戏CG与插画" / "Gemini38Flash告别曲_主视觉与精选插画" / "封面与精选CG"
    cg_items_09.extend([(p, f"告别曲精选/{p.stem}") for p in list_imgs(fw_sel)])
    fw_ka = REPO / "03_游戏CG与插画" / "Gemini38Flash告别曲_主视觉与精选插画" / "关键帧主视觉_KeyArt"
    for sub in ("v42_key_art", "v43_key_art", "v50_nb3"):
        cg_items_09.extend([(p, f"告别曲/{sub}/{p.stem}") for p in list_imgs(fw_ka / sub)][:10])
    render_sheet(
        OUT_DIR / "09_总览_游戏CG_终焉魔女与短篇与告别曲精选.jpg",
        "游戏 CG 与主视觉全览 · 终焉魔女 / 短篇项目 / 动态壁纸母版 / 告别曲精选",
        f"汇总多项目核心剧情 CG、壁纸原画母版与告别曲主视觉，共展示 {len(cg_items_09)} 张",
        cg_items_09,
        cols=7,
        thumb_w=360,
        thumb_h=203,
        checkerboard=False,
    )

    # 10. 10_总览_动态壁纸成品合集.jpg (14 completed WebGL2 wallpapers + Live2D summary note)
    wp_done = REPO / "04_动态壁纸与Live2D" / "WebGL2_已完成可复现工程"
    wp_items = []
    if wp_done.exists():
        for proj in sorted(d for d in wp_done.iterdir() if d.is_dir()):
            cand = None
            for rel in ("wallpaper/preview.jpg", "review/keyframes/strip_idle_motion.png"):
                if (proj / rel).exists():
                    cand = proj / rel
                    break
            if cand is None:
                sdir = proj / "source"
                if sdir.exists():
                    s_imgs = list_imgs(sdir)
                    if s_imgs:
                        cand = s_imgs[0]
            if cand:
                has_vid = (proj / "review" / "demo_preview.mp4").exists()
                tag = "含60fps录像" if has_vid else "WebGL2工程"
                wp_items.append((cand, f"{proj.name}  [{tag}]"))
    render_sheet(
        OUT_DIR / "10_总览_动态壁纸成品合集.jpg",
        "动态壁纸成品合集 · 14 套可复现 WebGL2 2.5D 交互工程",
        "全部含 source / raw_layers / scripts / wallpaper(Steam WE 可直导) / review 录像；另附《终焉魔女的幸福》Live2D Cubism 模型工程 1 套",
        wp_items,
        cols=4,
        thumb_w=640,
        thumb_h=360,
        checkerboard=False,
    )

    # 11. 11_诊断对比_动态壁纸多层头发叠层案例.jpg (only regenerate if --hair-summary provided)
    if HAIR_TEST_SUMMARY is not None:
        build_diagnosis_sheet(OUT_DIR / "11_诊断对比_动态壁纸多层头发叠层案例.jpg")


def build_diagnosis_sheet(out_path: Path) -> None:
    if HAIR_TEST_SUMMARY is None or not HAIR_TEST_SUMMARY.exists():
        print("[SKIP] Hair test summary not provided/found.")
        return
    data = json.loads(HAIR_TEST_SUMMARY.read_text(encoding="utf-8"))
    if not data:
        return

    pad = 26
    header_h = 118
    row_h = 370
    col_cg_w = 520
    col_map_w = 1040  # before + after side-by-side
    total_w = pad * 2 + col_cg_w + 20 + col_map_w + 20 + 620
    total_h = header_h + pad + len(data) * (row_h + 22) + pad

    img = Image.new("RGB", (total_w, total_h), BG_COLOR)
    d = ImageDraw.Draw(img)
    f_title = load_font(38, bold=True)
    f_sub = load_font(20, bold=False)
    f_case = load_font(24, bold=True)
    f_stat = load_font(19, bold=False)
    f_tag = load_font(16, bold=True)

    d.rectangle([0, 0, total_w, header_h], fill=(26, 29, 38))
    d.rectangle([0, header_h - 3, total_w, header_h], fill=(225, 92, 92))
    d.text((pad, 18), "动态壁纸 Skill 诊断对比 · 多层头发叠层/重影根治验证 (v2.1 改进版)", font=f_title, fill=TITLE_COLOR)
    d.text(
        (pad, 68),
        "热力图图例：绿色 = 1层独享（健康）   黄色 = 2层衔接   红色 = 3层及以上叠层（重影高危区）  |  左列：原始拆层   右列：BBox自适应去重后",
        font=f_sub,
        fill=SUB_COLOR,
    )

    for idx, row in enumerate(data):
        y = header_h + pad + idx * (row_h + 22)
        d.rounded_rectangle([pad, y, total_w - pad, y + row_h], radius=10, fill=CARD_BG, outline=BORDER_COLOR, width=1)

        # Col 1: Source CG
        x1 = pad + 14
        if row.get("source_cg") and Path(row["source_cg"]).exists():
            th = fit_thumbnail(Path(row["source_cg"]), col_cg_w - 20, row_h - 52, checkerboard=False)
            img.paste(th, (x1, y + 40))
        d.text((x1, y + 12), f"案例 {idx+1}: {row['id']}  (母版原图)", font=f_tag, fill=ACCENT_COLOR)

        # Col 2: Before / After overlap heatmap
        x2 = pad + col_cg_w + 20
        ba_p = Path(row["before_after_png"])
        if ba_p.exists():
            th2 = fit_thumbnail(ba_p, col_map_w - 16, row_h - 52, checkerboard=False)
            img.paste(th2, (x2, y + 40))
        d.text((x2, y + 12), "原始拆层叠层热力图 (Before)                                                     →  v2.1 BBox自适应去重后 (After)", font=f_tag, fill=(245, 208, 96))

        # Col 3: Metrics banner
        x3 = pad + col_cg_w + 20 + col_map_w + 20
        b = row["before"]
        a = row["after"]
        g = row["bbox_info"]
        drop_pct = (1.0 - a["stack_3plus_px"] / max(1, b["stack_3plus_px"])) * 100.0 if b["stack_3plus_px"] > 0 else 0.0
        d.text((x3, y + 20), f"量化指标变化", font=f_case, fill=TITLE_COLOR)
        lines = [
            f"3层+叠层: {b['stack_3plus_px']:,} → {a['stack_3plus_px']:,} px (-{drop_pct:.1f}%)",
            f"左鬓∩刘海: {b['left_bangs_pct']:.1f}% → {a['left_bangs_pct']:.1f}%",
            f"右鬓∩刘海: {b['right_bangs_pct']:.1f}% → {a['right_bangs_pct']:.1f}%",
            f"后发∩刘海: {b['back_bangs_pct']:.1f}% → {a['back_bangs_pct']:.1f}%",
            f"耳朵∩刘海: {b['ears_bangs_px']:,} → {a['ears_bangs_px']:,} px",
            f"动态发冠切线: y={g['crown_cutoff_y']}px (刘海Y=[{g['bangs_y0']},{g['bangs_y1']}])",
        ]
        if row.get("composite_diff_mae") is not None:
            lines.append(f"合成一致性 MAE (vs原拆层): {row['composite_diff_mae']:.3f}")
        ph = sum(row.get("pinhole_fixes", {}).values())
        if ph > 0:
            lines.append(f"内部针孔修补: {ph:,} px → alpha=255")
        cy = y + 66
        for i_l, line in enumerate(lines):
            col = (110, 232, 150) if i_l == 0 else (220, 226, 238)
            d.text((x3, cy), line, font=f_stat, fill=col)
            cy += 38

    out_path.parent.mkdir(parents=True, exist_ok=True)
    img.save(out_path, "JPEG", quality=89, optimize=True)
    print(f"[SHEET] {out_path.name} ({img.width}x{img.height}, {out_path.stat().st_size//1024} KB)")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Build gallery contact sheets for Snowthaw-Art-Archive")
    parser.add_argument("--hair-summary", type=Path, default=None, help="Optional test_summary.json path to rebuild sheet 11")
    args = parser.parse_args()
    HAIR_TEST_SUMMARY = args.hair_summary
    build_all_sheets()
