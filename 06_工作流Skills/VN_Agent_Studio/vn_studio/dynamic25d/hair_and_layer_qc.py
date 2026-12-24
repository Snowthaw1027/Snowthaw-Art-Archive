"""Pure PIL + NumPy + SciPy 2.5D layer cleaning, pinhole repair, and hair-overlap deduplication.

Distills verified breakthroughs from:
- <WALLPAPER_WORKSPACE>/projects/xugou_reverie_dual_form/scripts/prepare_assets.py (deduplicate_hair_layers)
- <WALLPAPER_WORKSPACE>/projects/solstice_showcase/scripts/prepare_assets.py (repair_interior_pinholes)
Requires NO OpenCV (cv2) dependency.
"""

from __future__ import annotations

from pathlib import Path
from typing import Any

import numpy as np
from PIL import Image
from scipy.ndimage import (
    binary_dilation,
    binary_erosion,
    binary_opening,
    gaussian_filter,
    label,
)

from ..utils import read_json, write_json


def _disk_struct(diameter: int) -> np.ndarray:
    r = max(1, diameter // 2)
    yy, xx = np.ogrid[-r : r + 1, -r : r + 1]
    return (xx * xx + yy * yy) <= (r * r)


def decontaminate_rgb(rgba: np.ndarray, iterations: int = 8, alpha_thresh: int = 12) -> np.ndarray:
    """Bleed valid RGB values into transparent pixels to avoid WebGL linear-filter halos."""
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


def repair_interior_pinholes(
    rgba: np.ndarray,
    alpha_low: int = 16,
    boost_min: int = 160,
    erode_iters: int = 2,
) -> tuple[np.ndarray, int]:
    """Boost strictly enclosed interior semi-transparent pixels (not touching border exterior) to 255.

    Prevents pale/white hair, torn paper, and sky shards on light backgrounds from showing background bleed.
    """
    out = rgba.copy()
    alpha = out[:, :, 3]
    low = alpha < alpha_low
    labeled, num = label(low)  # 4-connected by default in scipy.ndimage.label

    border_labels: set[int] = set()
    if num > 0:
        border_labels.update(np.unique(labeled[0, :]).tolist())
        border_labels.update(np.unique(labeled[-1, :]).tolist())
        border_labels.update(np.unique(labeled[:, 0]).tolist())
        border_labels.update(np.unique(labeled[:, -1]).tolist())
        border_labels.discard(0)

    exterior = np.isin(labeled, list(border_labels)) if border_labels else np.zeros_like(low, dtype=bool)
    interior = ~exterior
    interior_core = binary_erosion(interior, iterations=erode_iters) if erode_iters > 0 else interior
    pinholes = interior_core & (alpha >= boost_min) & (alpha < 255)
    fixed_count = int(pinholes.sum())
    if fixed_count > 0:
        out[:, :, 3] = np.where(pinholes, 255, alpha).astype(np.uint8)
    return out, fixed_count


def _build_overlap_heatmap(
    mb: np.ndarray, ml: np.ndarray, mr: np.ndarray, mg: np.ndarray
) -> np.ndarray:
    """Visual RGB diagnostic map showing how many hair layers overlap per pixel."""
    cnt = mb.astype(np.uint8) + ml.astype(np.uint8) + mr.astype(np.uint8) + mg.astype(np.uint8)
    h, w = cnt.shape
    vis = np.zeros((h, w, 3), dtype=np.uint8)
    vis[cnt == 1] = (46, 160, 96)    # green: clean single-layer owner
    vis[cnt == 2] = (235, 196, 66)   # yellow: 2-layer seam overlap
    vis[cnt >= 3] = (225, 68, 72)    # red: severe multi-layer ghosting risk
    return vis


def deduplicate_hair_layers(
    layers: dict[str, np.ndarray],
    back_k: str,
    left_k: str,
    right_k: str,
    bangs_k: str,
    head_k: str,
    extra_cover_keys: tuple[str, ...] = (),
    top_y_ratio: float = 0.45,
    crown_cutoff_ratio: float = 0.17,
    alpha_thresh: int = 30,
    diagnostic_out_path: str | Path | None = None,
) -> dict[str, Any]:
    """Remove duplicate crown/cheek hair pixels baked across back/side hair layers vs bangs & head."""
    h, w = layers[bangs_k].shape[:2]
    top_y = int(round(h * top_y_ratio))
    crown_cutoff_y = int(round(h * crown_cutoff_ratio))
    open_y = int(round(h * 0.40))
    sliver_max_y = int(round(h * 0.36))

    # Scale structuring elements proportionally to canvas height (calibrated to 941px reference)
    sc = max(0.35, min(2.0, h / 941.0))
    k_open = _disk_struct(max(3, int(round(7 * sc))))
    k_bangs_erode = _disk_struct(max(5, int(round(25 * sc))))
    k_side_tuck = _disk_struct(max(7, int(round(53 * sc))))
    k_back_erode = _disk_struct(max(7, int(round(57 * sc))))
    k_back_tuck_dil = _disk_struct(max(7, int(round(49 * sc))))
    k_back_tuck_ero = _disk_struct(max(5, int(round(21 * sc))))
    min_sliver_area = max(40, int(round(450 * sc * sc)))

    def top_overlap(m1: np.ndarray, m2: np.ndarray) -> int:
        return int((m1[:top_y] & m2[:top_y]).sum())

    def crown_overlap(m1: np.ndarray, m2: np.ndarray) -> int:
        return int((m1[:crown_cutoff_y] & m2[:crown_cutoff_y]).sum())

    mb0 = layers[back_k][:, :, 3] > alpha_thresh
    ml0 = layers[left_k][:, :, 3] > alpha_thresh
    mr0 = layers[right_k][:, :, 3] > alpha_thresh
    mg = layers[bangs_k][:, :, 3] > alpha_thresh

    before_metrics = {
        "back_vs_bangs": top_overlap(mb0, mg),
        "left_vs_bangs": top_overlap(ml0, mg),
        "right_vs_bangs": top_overlap(mr0, mg),
    }
    before_crown = {
        "back_vs_bangs": crown_overlap(mb0, mg),
        "left_vs_bangs": crown_overlap(ml0, mg),
        "right_vs_bangs": crown_overlap(mr0, mg),
    }

    # Step 1: deduplicate side locks against bangs, preserving safe seam tuck
    # AND preserving 100% of non-overlapping semi-transparent hair tips (1 <= alpha <= alpha_thresh)
    bangs_interior = binary_erosion(mg, structure=k_bangs_erode)
    for sk in (left_k, right_k):
        arr = layers[sk]
        alpha_f = arr[:, :, 3].astype(np.float32)
        m_side = arr[:, :, 3] > alpha_thresh
        uniq = m_side & (~mg)
        uniq[:open_y] = binary_opening(uniq[:open_y], structure=k_open)

        lbl_map, n_lbl = label(uniq, structure=np.ones((3, 3), dtype=bool))
        for cid in range(1, n_lbl + 1):
            ys_c, _ = np.where(lbl_map == cid)
            if len(ys_c) < min_sliver_area and int(ys_c.max()) < sliver_max_y:
                uniq[lbl_map == cid] = False

        tuck = binary_dilation(uniq, structure=k_side_tuck) & bangs_interior
        keep_soft = np.clip(gaussian_filter((uniq | tuck).astype(np.float32), sigma=1.2), 0.0, 1.0)
        # Preserve non-overlapping delicate hair tips below open_y (where bangs don't cover)
        safe_tips = (~mg) & (arr[:, :, 3] > 0)
        safe_tips[:open_y, :] = False
        keep = np.where(uniq | safe_tips, 1.0, keep_soft)
        arr[:, :, 3] = np.clip(np.round(alpha_f * keep), 0, 255).astype(np.uint8)

    # Step 2: deduplicate back hair against front layers + head + optional horns
    ml1 = layers[left_k][:, :, 3] > alpha_thresh
    mr1 = layers[right_k][:, :, 3] > alpha_thresh
    front_cover = mg | ml1 | mr1 | (layers[head_k][:, :, 3] > alpha_thresh)
    for ek in extra_cover_keys:
        if ek in layers:
            front_cover |= layers[ek][:, :, 3] > alpha_thresh

    arr_b = layers[back_k]
    alpha_bf = arr_b[:, :, 3].astype(np.float32)
    m_back = arr_b[:, :, 3] > alpha_thresh
    uniq_b = m_back & (~front_cover)
    uniq_b[: int(round(h * 0.36))] = binary_opening(uniq_b[: int(round(h * 0.36))], structure=k_open)

    deep_interior = binary_erosion(front_cover, structure=k_back_erode)
    deep_interior[:crown_cutoff_y, :] = False
    junction_tuck = binary_dilation(uniq_b, structure=k_back_tuck_dil) & binary_erosion(front_cover, structure=k_back_tuck_ero)
    keep_back_soft = np.clip(gaussian_filter((uniq_b | deep_interior | junction_tuck).astype(np.float32), sigma=1.2), 0.0, 1.0)
    # Preserve non-overlapping outer back-hair wisps below crown cleanup zone
    safe_back_tips = (~front_cover) & (arr_b[:, :, 3] > 0)
    safe_back_tips[: int(round(h * 0.36)), :] = False
    keep_back = np.where(uniq_b | safe_back_tips, 1.0, keep_back_soft)
    arr_b[:, :, 3] = np.clip(np.round(alpha_bf * keep_back), 0, 255).astype(np.uint8)

    mb1 = arr_b[:, :, 3] > alpha_thresh
    after_metrics = {
        "back_vs_bangs": top_overlap(mb1, mg),
        "left_vs_bangs": top_overlap(ml1, mg),
        "right_vs_bangs": top_overlap(mr1, mg),
    }
    after_crown = {
        "back_vs_bangs": crown_overlap(mb1, mg),
        "left_vs_bangs": crown_overlap(ml1, mg),
        "right_vs_bangs": crown_overlap(mr1, mg),
    }

    if diagnostic_out_path:
        before_vis = _build_overlap_heatmap(mb0, ml0, mr0, mg)
        after_vis = _build_overlap_heatmap(mb1, ml1, mr1, mg)
        combined = np.concatenate([before_vis, after_vis], axis=1)
        out_p = Path(diagnostic_out_path)
        out_p.parent.mkdir(parents=True, exist_ok=True)
        Image.fromarray(combined, mode="RGB").save(out_p, optimize=True)

    return {
        "before_top_overlap_px": before_metrics,
        "after_top_overlap_px": after_metrics,
        "before_crown_overlap_px": before_crown,
        "after_crown_overlap_px": after_crown,
        "diagnostic_png": str(diagnostic_out_path) if diagnostic_out_path else None,
    }


def audit_layer_directory(
    layer_dir: str | Path,
    hair_spec_path: str | Path | None = None,
    out_dir: str | Path | None = None,
) -> dict[str, Any]:
    ldir = Path(layer_dir)
    pngs = sorted(ldir.glob("*.png"))
    if not pngs:
        raise FileNotFoundError(f"No PNG files found in {ldir}")

    rows: list[dict[str, Any]] = []
    loaded_rgba: dict[str, np.ndarray] = {}
    for p in pngs:
        with Image.open(p) as im:
            w, h = im.size
            mode = im.mode
            arr = np.array(im.convert("RGBA"), dtype=np.uint8)
        loaded_rgba[p.name] = arr
        a = arr[:, :, 3]
        ys, xs = np.where(a > 10)
        rows.append({
            "name": p.name,
            "size": f"{w}x{h}",
            "mode": mode,
            "alpha_zero_pct": round(float((a == 0).mean() * 100.0), 2),
            "corners": [int(a[0, 0]), int(a[0, -1]), int(a[-1, 0]), int(a[-1, -1])],
            "bbox": [int(xs.min()), int(ys.min()), int(xs.max()), int(ys.max())] if len(xs) else None,
        })

    hair_report = None
    pinhole_report: dict[str, int] = {}
    if hair_spec_path and Path(hair_spec_path).is_file():
        spec = read_json(hair_spec_path)
        odir = Path(out_dir) if out_dir else (ldir / "cleaned")
        odir.mkdir(parents=True, exist_ok=True)

        for fname in spec.get("pinhole_layers", []):
            if fname in loaded_rgba:
                fixed_arr, cnt = repair_interior_pinholes(loaded_rgba[fname])
                loaded_rgba[fname] = fixed_arr
                pinhole_report[fname] = cnt

        diag_png = odir / "hair_overlap_before_after.png"
        hair_report = deduplicate_hair_layers(
            loaded_rgba,
            back_k=spec["hair_back"],
            left_k=spec["hair_side_left"],
            right_k=spec["hair_side_right"],
            bangs_k=spec["hair_bangs"],
            head_k=spec["head_open"],
            extra_cover_keys=tuple(spec.get("extra_cover_keys", [])),
            top_y_ratio=float(spec.get("top_y_ratio", 0.45)),
            crown_cutoff_ratio=float(spec.get("crown_cutoff_ratio", 0.17)),
            diagnostic_out_path=diag_png,
        )

        for name, arr in loaded_rgba.items():
            cleaned = decontaminate_rgb(arr) if name.endswith(".png") else arr
            Image.fromarray(cleaned, mode="RGBA").save(odir / name, optimize=True)

        write_json(odir / "qc_25d_report.json", {
            "layers": rows,
            "pinhole_fixes": pinhole_report,
            "hair_dedup": hair_report,
        })

    return {
        "layer_count": len(rows),
        "layers": rows,
        "pinhole_fixes": pinhole_report,
        "hair_dedup": hair_report,
    }
