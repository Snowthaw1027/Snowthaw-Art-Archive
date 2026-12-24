#!/usr/bin/env python3
"""Reusable asset QC, RGB edge decontamination, eye calibration,
pale-subject interior pinhole repair, bbox-adaptive hair-overlap audit/dedup,
and dual-DoF atlas builder.

Pure PIL + NumPy + SciPy (zero OpenCV / cv2 and zero external package dependency).
"""

import argparse
import json
from pathlib import Path
import numpy as np
from PIL import Image
from scipy.ndimage import (
    binary_erosion,
    binary_opening,
    distance_transform_edt,
    gaussian_filter,
    label,
)


def _disk_struct(diameter: int) -> np.ndarray:
    r = max(1, diameter // 2)
    yy, xx = np.ogrid[-r : r + 1, -r : r + 1]
    return (xx * xx + yy * yy) <= (r * r)


def _fast_disk_erode(mask: np.ndarray, diameter: int) -> np.ndarray:
    """Exact circular-disk erosion using O(N) Euclidean distance transform (fast for large radii)."""
    r = max(1, diameter) * 0.5
    if not np.any(mask):
        return np.zeros_like(mask, dtype=bool)
    return distance_transform_edt(mask) > r


def _fast_disk_dilate(mask: np.ndarray, diameter: int) -> np.ndarray:
    """Exact circular-disk dilation using O(N) Euclidean distance transform (fast for large radii)."""
    r = max(1, diameter) * 0.5
    if not np.any(mask):
        return np.zeros_like(mask, dtype=bool)
    return distance_transform_edt(~mask) <= r


def repair_interior_pinholes(
    rgba: np.ndarray,
    alpha_low: int = 16,
    boost_min: int = 160,
    erode_iters: int = 2,
) -> tuple[np.ndarray, int]:
    """Boost strictly enclosed interior semi-transparent pixels (not connected to border exterior) to 255.

    Fixes pale/white hair, torn paper, and bright garments on light backgrounds showing background bleed.
    """
    out = rgba.copy()
    alpha = out[:, :, 3]
    low = alpha < alpha_low
    labeled, num = label(low)  # 4-connected by default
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


def _build_overlap_heatmap(masks: list[np.ndarray]) -> np.ndarray:
    """RGB overlap heatmap: green=1 layer, yellow=2 layers, red=3+ stacked layers."""
    cnt = sum(m.astype(np.uint8) for m in masks if m is not None)
    h, w = cnt.shape
    vis = np.full((h, w, 3), (20, 22, 28), dtype=np.uint8)
    vis[cnt == 1] = (46, 160, 96)
    vis[cnt == 2] = (235, 196, 66)
    vis[cnt >= 3] = (225, 68, 72)
    return vis


def _find_layer_by_keywords(pngs: list[Path], keywords: list[str]) -> Path | None:
    for kw in keywords:
        for p in pngs:
            if kw in p.name.lower():
                return p
    return None


def _discover_hair_groups(layer_dir: Path) -> list[dict[str, str | None]]:
    """Auto-discover character/form hair layer groups by prefix (c1_, c2_, d_, h_, or unprefixed)."""
    pngs = sorted(layer_dir.glob("*.png"))
    prefixes: set[str] = set()
    for p in pngs:
        low = p.name.lower()
        for pre in ("c1_", "c2_", "c3_", "d_", "h_"):
            if low.startswith(pre):
                prefixes.add(pre)
    if not prefixes:
        prefixes = {""}

    groups = []
    for pre in sorted(prefixes):
        sub = [p for p in pngs if (p.name.lower().startswith(pre) if pre else True)]
        p_back = _find_layer_by_keywords(sub, ["hair_back", "back_hair"])
        p_bangs = _find_layer_by_keywords(sub, ["hair_bangs", "bangs"])
        if not (p_back and p_bangs):
            continue
        p_left = _find_layer_by_keywords(sub, ["hair_side_left", "side_left", "hair_left"])
        p_right = _find_layer_by_keywords(sub, ["hair_side_right", "side_right", "hair_right"])
        p_head = _find_layer_by_keywords(sub, ["head_open"])
        p_ears = _find_layer_by_keywords(sub, ["cat_ears", "demon_ears", "ears"])
        p_horns = _find_layer_by_keywords(sub, ["horns", "hairpins"])
        groups.append({
            "prefix": pre or "main",
            "hair_back": p_back.name,
            "hair_bangs": p_bangs.name,
            "hair_side_left": p_left.name if p_left else None,
            "hair_side_right": p_right.name if p_right else None,
            "head_open": p_head.name if p_head else None,
            "ears": p_ears.name if p_ears else None,
            "horns": p_horns.name if p_horns else None,
        })
    return groups


def _compute_hair_metrics(
    mb: np.ndarray | None,
    ml: np.ndarray | None,
    mr: np.ndarray | None,
    mg: np.ndarray | None,
    me: np.ndarray | None,
    crown_cutoff_y: int,
) -> dict[str, object]:
    bangs_area = max(1, int(mg.sum())) if mg is not None else 1
    masks = [m for m in (mb, ml, mr, mg) if m is not None]
    cnt = sum(m.astype(np.uint8) for m in masks)
    return {
        "back_bangs_px": int((mb & mg).sum()) if (mb is not None and mg is not None) else 0,
        "back_bangs_pct": round(float((mb & mg).sum() / bangs_area * 100.0), 2) if (mb is not None and mg is not None) else 0.0,
        "left_bangs_px": int((ml & mg).sum()) if (ml is not None and mg is not None) else 0,
        "left_bangs_pct": round(float((ml & mg).sum() / bangs_area * 100.0), 2) if (ml is not None and mg is not None) else 0.0,
        "right_bangs_px": int((mr & mg).sum()) if (mr is not None and mg is not None) else 0,
        "right_bangs_pct": round(float((mr & mg).sum() / bangs_area * 100.0), 2) if (mr is not None and mg is not None) else 0.0,
        "left_right_px": int((ml & mr).sum()) if (ml is not None and mr is not None) else 0,
        "ears_bangs_px": int((me & mg).sum()) if (me is not None and mg is not None) else 0,
        "crown_back_bangs_px": int((mb[:crown_cutoff_y] & mg[:crown_cutoff_y]).sum()) if (mb is not None and mg is not None) else 0,
        "stack_2_px": int((cnt == 2).sum()),
        "stack_3plus_px": int((cnt >= 3).sum()),
    }


def _compute_bbox_geometry(mg: np.ndarray, mh: np.ndarray | None) -> dict[str, int | float]:
    """Derive anatomical cutoffs from actual layer alpha bboxes (never fixed fractions of canvas height)."""
    h, w = mg.shape
    ys_b, xs_b = np.where(mg)
    if len(ys_b):
        by0, by1 = int(ys_b.min()), int(ys_b.max())
        bx0, bx1 = int(xs_b.min()), int(xs_b.max())
    else:
        by0, by1, bx0, bx1 = 0, h - 1, 0, w - 1
    bangs_h = max(32, by1 - by0 + 1)

    if mh is not None and np.any(mh):
        ys_h, xs_h = np.where(mh)
        hy0, hy1 = int(ys_h.min()), int(ys_h.max())
        head_h = max(64, hy1 - hy0 + 1)
        head_cx = int(round(float(xs_h.mean())))
    else:
        hy0, hy1 = by0, min(h - 1, by1 + int(round(bangs_h * 0.25)))
        head_h = max(64, hy1 - hy0 + 1)
        head_cx = int(round((bx0 + bx1) * 0.5))

    crown_cutoff_y = min(h - 1, by0 + int(round(0.38 * bangs_h)))
    open_y = min(h, by1 + int(round(0.12 * head_h)))
    sliver_max_y = min(h, by0 + int(round(0.85 * bangs_h)))
    ears_tuft_cutoff_y = min(h, by0 + int(round(0.55 * bangs_h)))
    # Scale morphological kernels to head height (calibrated to 320px head)
    sc = max(0.35, min(2.0, head_h / 320.0))
    return {
        "bangs_y0": by0,
        "bangs_y1": by1,
        "bangs_h": bangs_h,
        "head_y0": hy0,
        "head_y1": hy1,
        "head_h": head_h,
        "head_cx": head_cx,
        "crown_cutoff_y": crown_cutoff_y,
        "open_y": open_y,
        "sliver_max_y": sliver_max_y,
        "ears_tuft_cutoff_y": ears_tuft_cutoff_y,
        "scale": round(sc, 3),
    }


def deduplicate_hair_layers(
    layers: dict[str, np.ndarray],
    back_k: str,
    bangs_k: str,
    left_k: str | None = None,
    right_k: str | None = None,
    head_k: str | None = None,
    ears_k: str | None = None,
    extra_cover_keys: tuple[str, ...] = (),
    alpha_thresh: int = 30,
    diagnostic_out_path: Path | None = None,
) -> dict[str, object]:
    """BBox-adaptive exclusive hair deduplication (fixes overlapping crown/cheek/ear ghosting)."""
    h, w = layers[bangs_k].shape[:2]
    mg = layers[bangs_k][:, :, 3] > alpha_thresh
    mh = (layers[head_k][:, :, 3] > alpha_thresh) if (head_k and head_k in layers) else None
    geom = _compute_bbox_geometry(mg, mh)

    sc = float(geom["scale"])
    crown_cutoff_y = int(geom["crown_cutoff_y"])
    open_y = int(geom["open_y"])
    sliver_max_y = int(geom["sliver_max_y"])
    head_cx = int(geom["head_cx"])
    ears_tuft_cutoff_y = int(geom["ears_tuft_cutoff_y"])

    k_open = _disk_struct(max(3, int(round(7 * sc))))
    d_bangs_erode = max(5, int(round(25 * sc)))
    d_side_tuck = max(7, int(round(49 * sc)))
    d_back_erode = max(7, int(round(53 * sc)))
    d_back_tuck_dil = max(7, int(round(45 * sc)))
    d_back_tuck_ero = max(5, int(round(19 * sc)))
    min_sliver_area = max(40, int(round(450 * sc * sc)))

    mb0 = layers[back_k][:, :, 3] > alpha_thresh
    ml0 = (layers[left_k][:, :, 3] > alpha_thresh) if (left_k and left_k in layers) else None
    mr0 = (layers[right_k][:, :, 3] > alpha_thresh) if (right_k and right_k in layers) else None
    me0 = (layers[ears_k][:, :, 3] > alpha_thresh) if (ears_k and ears_k in layers) else None
    before = _compute_hair_metrics(mb0, ml0, mr0, mg, me0, crown_cutoff_y)

    # Step 1: Side hair locks vs bangs (preserve safe interior tuck + non-overlapping lower wisps)
    bangs_interior = _fast_disk_erode(mg, d_bangs_erode)
    side_keys = [sk for sk in (left_k, right_k) if sk and sk in layers]
    for sk in side_keys:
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
        tuck = _fast_disk_dilate(uniq, d_side_tuck) & bangs_interior
        keep_soft = np.clip(gaussian_filter((uniq | tuck).astype(np.float32), sigma=1.2), 0.0, 1.0)
        safe_tips = (~mg) & (arr[:, :, 3] > 0)
        safe_tips[:open_y, :] = False
        keep = np.where(uniq | safe_tips, 1.0, keep_soft)
        arr[:, :, 3] = np.clip(np.round(alpha_f * keep), 0, 255).astype(np.uint8)

    # Step 1b: Resolve mutual left/right side-hair overlap cleanly at head center X
    if left_k and right_k and left_k in layers and right_k in layers:
        ml_cur = layers[left_k][:, :, 3] > alpha_thresh
        mr_cur = layers[right_k][:, :, 3] > alpha_thresh
        both_lr = ml_cur & mr_cur
        if np.any(both_lr):
            xx = np.arange(w)[None, :]
            # Keep left layer on left side (x <= head_cx), right layer on right side (x > head_cx)
            drop_left = both_lr & (xx > head_cx)
            drop_right = both_lr & (xx <= head_cx)
            keep_l = np.clip(gaussian_filter((~drop_left).astype(np.float32), sigma=1.0), 0.0, 1.0)
            keep_r = np.clip(gaussian_filter((~drop_right).astype(np.float32), sigma=1.0), 0.0, 1.0)
            layers[left_k][:, :, 3] = np.clip(np.round(layers[left_k][:, :, 3].astype(np.float32) * keep_l), 0, 255).astype(np.uint8)
            layers[right_k][:, :, 3] = np.clip(np.round(layers[right_k][:, :, 3].astype(np.float32) * keep_r), 0, 255).astype(np.uint8)

    # Step 2: Trim stray lower hair tufts baked onto cat/demon ears overlapping bangs
    if ears_k and ears_k in layers:
        arr_e = layers[ears_k]
        me_cur = arr_e[:, :, 3] > alpha_thresh
        tuft_overlap = me_cur & mg
        tuft_overlap[:ears_tuft_cutoff_y, :] = False
        if np.any(tuft_overlap):
            keep_e = np.clip(gaussian_filter((~tuft_overlap).astype(np.float32), sigma=1.1), 0.0, 1.0)
            arr_e[:, :, 3] = np.clip(np.round(arr_e[:, :, 3].astype(np.float32) * keep_e), 0, 255).astype(np.uint8)

    # Step 3: Back hair deduplicated against bangs + side locks + head + optional horns
    ml1 = (layers[left_k][:, :, 3] > alpha_thresh) if (left_k and left_k in layers) else None
    mr1 = (layers[right_k][:, :, 3] > alpha_thresh) if (right_k and right_k in layers) else None
    front_cover = mg.copy()
    if ml1 is not None:
        front_cover |= ml1
    if mr1 is not None:
        front_cover |= mr1
    if mh is not None:
        front_cover |= mh
    for ek in extra_cover_keys:
        if ek in layers:
            front_cover |= layers[ek][:, :, 3] > alpha_thresh

    arr_b = layers[back_k]
    alpha_bf = arr_b[:, :, 3].astype(np.float32)
    m_back = arr_b[:, :, 3] > alpha_thresh
    uniq_b = m_back & (~front_cover)
    uniq_b[:sliver_max_y] = binary_opening(uniq_b[:sliver_max_y], structure=k_open)

    deep_interior = _fast_disk_erode(front_cover, d_back_erode)
    deep_interior[:crown_cutoff_y, :] = False
    junction_tuck = _fast_disk_dilate(uniq_b, d_back_tuck_dil) & _fast_disk_erode(front_cover, d_back_tuck_ero)
    keep_back_soft = np.clip(gaussian_filter((uniq_b | deep_interior | junction_tuck).astype(np.float32), sigma=1.2), 0.0, 1.0)
    safe_back_tips = (~front_cover) & (arr_b[:, :, 3] > 0)
    safe_back_tips[:sliver_max_y, :] = False
    keep_back = np.where(uniq_b | safe_back_tips, 1.0, keep_back_soft)
    arr_b[:, :, 3] = np.clip(np.round(alpha_bf * keep_back), 0, 255).astype(np.uint8)

    mb1 = arr_b[:, :, 3] > alpha_thresh
    me1 = (layers[ears_k][:, :, 3] > alpha_thresh) if (ears_k and ears_k in layers) else None
    after = _compute_hair_metrics(mb1, ml1, mr1, mg, me1, crown_cutoff_y)

    if diagnostic_out_path is not None:
        before_vis = _build_overlap_heatmap([mb0, ml0, mr0, mg])
        after_vis = _build_overlap_heatmap([mb1, ml1, mr1, mg])
        combined = np.concatenate([before_vis, after_vis], axis=1)
        diagnostic_out_path.parent.mkdir(parents=True, exist_ok=True)
        Image.fromarray(combined, mode="RGB").save(diagnostic_out_path)

    return {
        "bbox_info": geom,
        "before": before,
        "after": after,
        "diagnostic_png": str(diagnostic_out_path) if diagnostic_out_path else None,
    }


def cmd_hair_audit(target_dir: Path, heatmap_out: Path | None, strict: bool, alpha_thresh: int) -> None:
    groups = _discover_hair_groups(target_dir)
    if not groups:
        print(f"No hair layer groups (hair_back + hair_bangs) found in {target_dir}")
        return

    failed = False
    for g in groups:
        mb = np.array(Image.open(target_dir / g["hair_back"]).convert("RGBA"))[:, :, 3] > alpha_thresh
        mg = np.array(Image.open(target_dir / g["hair_bangs"]).convert("RGBA"))[:, :, 3] > alpha_thresh
        ml = np.array(Image.open(target_dir / g["hair_side_left"]).convert("RGBA"))[:, :, 3] > alpha_thresh if g["hair_side_left"] else None
        mr = np.array(Image.open(target_dir / g["hair_side_right"]).convert("RGBA"))[:, :, 3] > alpha_thresh if g["hair_side_right"] else None
        mh = np.array(Image.open(target_dir / g["head_open"]).convert("RGBA"))[:, :, 3] > alpha_thresh if g["head_open"] else None
        me = np.array(Image.open(target_dir / g["ears"]).convert("RGBA"))[:, :, 3] > alpha_thresh if g["ears"] else None
        geom = _compute_bbox_geometry(mg, mh)
        m = _compute_hair_metrics(mb, ml, mr, mg, me, int(geom["crown_cutoff_y"]))
        print(
            f"[HAIR-AUDIT:{g['prefix']}] back∩bangs={m['back_bangs_pct']:5.1f}% "
            f"L∩bangs={m['left_bangs_pct']:5.1f}% R∩bangs={m['right_bangs_pct']:5.1f}% "
            f"L∩R={m['left_right_px']}px ears∩bangs={m['ears_bangs_px']}px "
            f"2-stack={m['stack_2_px']}px 3+-stack={m['stack_3plus_px']}px "
            f"(bangsY=[{geom['bangs_y0']},{geom['bangs_y1']}], crownCut={geom['crown_cutoff_y']})"
        )
        if heatmap_out is not None:
            vis = _build_overlap_heatmap([mb, ml, mr, mg])
            out_p = heatmap_out if len(groups) == 1 else heatmap_out.with_stem(f"{heatmap_out.stem}_{g['prefix'].rstrip('_')}")
            out_p.parent.mkdir(parents=True, exist_ok=True)
            Image.fromarray(vis, mode="RGB").save(out_p, optimize=True)
            print(f"  heatmap saved: {out_p}")
        if strict and (int(m["stack_3plus_px"]) >= 2500 or float(m["left_bangs_pct"]) >= 15.0 or float(m["right_bangs_pct"]) >= 15.0):
            failed = True

    if failed:
        raise SystemExit("STRICT HAIR AUDIT FAILED: multi-layer hair overlap exceeds threshold. Run --hair-dedup.")


def cmd_hair_dedup(
    src_dir: Path,
    out_dir: Path,
    hair_spec_path: Path | None,
    pinhole_layers_csv: str,
    iterations: int,
    alpha_thresh: int,
) -> None:
    out_dir.mkdir(parents=True, exist_ok=True)
    pngs = sorted(src_dir.glob("*.png"))
    if not pngs:
        raise SystemExit(f"No PNG files found in {src_dir}")

    loaded: dict[str, np.ndarray] = {}
    orig_modes: dict[str, str] = {}
    for p in pngs:
        with Image.open(p) as im:
            orig_modes[p.name] = im.mode
            loaded[p.name] = np.array(im.convert("RGBA"), dtype=np.uint8)

    pinhole_list = [x.strip() for x in pinhole_layers_csv.split(",") if x.strip()]
    if hair_spec_path and hair_spec_path.is_file():
        spec = json.loads(hair_spec_path.read_text(encoding="utf-8"))
        pinhole_list = list(dict.fromkeys(pinhole_list + list(spec.get("pinhole_layers", []))))
        groups = [spec] if "hair_back" in spec else list(spec.get("groups", []))
    else:
        groups = _discover_hair_groups(src_dir)

    pinhole_fixes: dict[str, int] = {}
    for fname in pinhole_list:
        if fname in loaded:
            fixed, cnt = repair_interior_pinholes(loaded[fname])
            loaded[fname] = fixed
            pinhole_fixes[fname] = cnt
            print(f"[PINHOLE] {fname}: boosted {cnt} enclosed interior px to alpha=255")

    report_groups = []
    for g in groups:
        pre = str(g.get("prefix", "main")).rstrip("_") or "main"
        extra = tuple(k for k in (g.get("extra_cover_keys") or []) if k)
        if not extra and g.get("horns"):
            extra = (g["horns"],)
        diag_path = out_dir / f"hair_overlap_before_after_{pre}.png"
        res = deduplicate_hair_layers(
            loaded,
            back_k=g["hair_back"],
            bangs_k=g["hair_bangs"],
            left_k=g.get("hair_side_left"),
            right_k=g.get("hair_side_right"),
            head_k=g.get("head_open"),
            ears_k=g.get("ears"),
            extra_cover_keys=extra,
            alpha_thresh=alpha_thresh,
            diagnostic_out_path=diag_path,
        )
        res["prefix"] = g.get("prefix", "main")
        report_groups.append(res)
        b, a = res["before"], res["after"]
        print(
            f"[HAIR-DEDUP:{pre}] 3+-stack: {b['stack_3plus_px']} -> {a['stack_3plus_px']} px | "
            f"L∩bangs: {b['left_bangs_pct']}% -> {a['left_bangs_pct']}% | "
            f"R∩bangs: {b['right_bangs_pct']}% -> {a['right_bangs_pct']}% | "
            f"back∩bangs: {b['back_bangs_pct']}% -> {a['back_bangs_pct']}% | "
            f"ears∩bangs: {b['ears_bangs_px']} -> {a['ears_bangs_px']} px"
        )

    for name, arr in loaded.items():
        if orig_modes.get(name) in ("RGB", "L"):
            Image.open(src_dir / name).save(out_dir / name, compress_level=3)
        else:
            cleaned = decontaminate_rgb(arr, iterations=iterations)
            Image.fromarray(cleaned, mode="RGBA").save(out_dir / name, compress_level=3)

    rep_path = out_dir / "hair_dedup_report.json"
    rep_path.write_text(
        json.dumps({"pinhole_fixes": pinhole_fixes, "groups": report_groups}, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )
    print(f"[REPORT] Saved {rep_path}")


def cmd_repair_pinholes(src_dir: Path, out_dir: Path, layers_csv: str) -> None:
    out_dir.mkdir(parents=True, exist_ok=True)
    targets = {x.strip() for x in layers_csv.split(",") if x.strip()}
    for p in sorted(src_dir.glob("*.png")):
        im = Image.open(p)
        if not targets or p.name in targets:
            if im.mode == "RGBA" or "transparency" in im.info:
                arr = np.array(im.convert("RGBA"), dtype=np.uint8)
                fixed, cnt = repair_interior_pinholes(arr)
                Image.fromarray(fixed, mode="RGBA").save(out_dir / p.name, optimize=True)
                print(f"[PINHOLE] {p.name}: fixed {cnt} px")
                continue
        im.save(out_dir / p.name, optimize=True)


def decontaminate_rgb(rgba: np.ndarray, iterations: int = 8, alpha_thresh: int = 12) -> np.ndarray:
    """Bleed valid RGB values into transparent pixels to prevent WebGL linear-filter halos."""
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


def cmd_inspect(target_dir: Path) -> None:
    pngs = sorted(target_dir.glob("*.png"))
    if not pngs:
        raise SystemExit(f"No PNG files found in {target_dir}")

    print(f"{'Filename':32s} {'Size':11s} {'Mode':5s} {'A=0%':7s} {'Semi%':7s} {'Corners(TL,TR,BL,BR)':22s} {'Tight BBox'}")
    print("-" * 112)
    for p in pngs:
        im = Image.open(p)
        w, h = im.size
        mode = im.mode
        arr = np.array(im)
        if mode == "RGBA":
            a = arr[:, :, 3]
            a0 = (a == 0).mean() * 100.0
            semi = ((a > 0) & (a < 255)).mean() * 100.0
            corners = [int(a[0, 0]), int(a[0, -1]), int(a[-1, 0]), int(a[-1, -1])]
            ys, xs = np.where(a > 10)
            bbox = f"[{int(xs.min())}, {int(ys.min())}, {int(xs.max())}, {int(ys.max())}]" if len(xs) else "EMPTY"
            print(f"{p.name:32s} {f'{w}x{h}':11s} {mode:5s} {a0:6.2f}% {semi:6.2f}% {str(corners):22s} {bbox}")
        else:
            print(f"{p.name:32s} {f'{w}x{h}':11s} {mode:5s} {'N/A':>7s} {'N/A':>7s} {'OPAQUE':22s} full")


def cmd_bleed(src_dir: Path, out_dir: Path, smooth_depth: str | None, sigma: float, iterations: int) -> None:
    out_dir.mkdir(parents=True, exist_ok=True)
    pngs = sorted(src_dir.glob("*.png"))
    if not pngs:
        raise SystemExit(f"No PNG files found in {src_dir}")

    for p in pngs:
        im = Image.open(p)
        if smooth_depth and p.name == smooth_depth:
            arr = np.array(im.convert("L"), dtype=np.float32)
            smoothed = gaussian_filter(arr, sigma=sigma)
            Image.fromarray(np.clip(np.round(smoothed), 0, 255).astype(np.uint8), mode="L").save(
                out_dir / p.name, optimize=True
            )
            print(f"[DEPTH] {p.name} smoothed (sigma={sigma})")
        elif im.mode == "RGBA" or "transparency" in im.info:
            rgba = np.array(im.convert("RGBA"), dtype=np.uint8)
            cleaned = decontaminate_rgb(rgba, iterations=iterations)
            Image.fromarray(cleaned, mode="RGBA").save(out_dir / p.name, optimize=True)
            print(f"[RGBA ] {p.name} decontaminated ({iterations} iters)")
        else:
            im.save(out_dir / p.name, optimize=True)
            print(f"[COPY ] {p.name} ({im.mode})")


def cmd_build_atlases(sheet_path: Path, out_dir: Path, cols: int, rows: int, cell_size: int) -> None:
    out_dir.mkdir(parents=True, exist_ok=True)
    arr = np.array(Image.open(sheet_path).convert("RGBA"), dtype=np.uint8)
    sh, sw = arr.shape[:2]
    cw, ch = sw // cols, sh // rows

    atlas_mid = np.zeros((cell_size * rows, cell_size * cols, 4), dtype=np.uint8)
    atlas_bokeh = np.zeros((cell_size * rows, cell_size * cols, 4), dtype=np.uint8)

    def bake_cell(crop_im: Image.Image, target_span: float, sigma: float, alpha_gain: float) -> np.ndarray:
        bw, bh = crop_im.size
        sc = min(target_span / bw, target_span / bh)
        nw, nh = max(1, int(round(bw * sc))), max(1, int(round(bh * sc)))
        res = np.array(crop_im.resize((nw, nh), Image.Resampling.LANCZOS), dtype=np.float32)

        buf = np.zeros((cell_size, cell_size, 4), dtype=np.float32)
        ox = (cell_size - nw) // 2
        oy = (cell_size - nh) // 2
        a_raw = res[:, :, 3] / 255.0
        buf[oy : oy + nh, ox : ox + nw, :3] = res[:, :, :3] * a_raw[:, :, None]
        buf[oy : oy + nh, ox : ox + nw, 3] = a_raw

        blurred = gaussian_filter(buf, sigma=(sigma, sigma, 0.0))
        a_out = np.clip(blurred[:, :, 3] * alpha_gain, 0.0, 1.0)
        rgb_out = np.where(
            blurred[:, :, 3:4] > 1e-4,
            blurred[:, :, :3] / np.maximum(blurred[:, :, 3:4], 1e-4),
            252.0,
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
            atlas_mid[r * cell_size : (r + 1) * cell_size, c * cell_size : (c + 1) * cell_size] = bake_cell(
                crop, cell_size * 0.68, 4.8, 1.25
            )
            atlas_bokeh[r * cell_size : (r + 1) * cell_size, c * cell_size : (c + 1) * cell_size] = bake_cell(
                crop, cell_size * 0.49, 14.0, 1.55
            )

    stem = sheet_path.stem.replace("_sheet", "")
    mid_path = out_dir / f"{stem}_atlas.png"
    bokeh_path = out_dir / f"{stem}_bokeh_atlas.png"
    Image.fromarray(decontaminate_rgb(atlas_mid, iterations=6), mode="RGBA").save(mid_path, optimize=True)
    Image.fromarray(decontaminate_rgb(atlas_bokeh, iterations=6), mode="RGBA").save(bokeh_path, optimize=True)
    print("Built dual-DoF atlases:", mid_path, bokeh_path)


def _lash_y_centroid(rgb: np.ndarray, ref_diff: np.ndarray, alpha_ok: np.ndarray, ly0: int, eye_h: int) -> float:
    """Locate upper-eyelash vertical centroid using brightness-invariant local contrast + inter-frame change."""
    sigma_y = max(2.0, eye_h * 0.14)
    local_bg = gaussian_filter(rgb, sigma=(sigma_y, 1.0, 0.0))
    local_contrast = np.linalg.norm(rgb - local_bg, axis=2)

    if np.any(alpha_ok) and float(ref_diff[alpha_ok].max()) > 3.0:
        ref_scale = max(float(np.percentile(ref_diff[alpha_ok], 98)), 1e-5)
        motion_w = np.clip((ref_diff / ref_scale - 0.08) / 0.45, 0.0, 1.0)
        score = np.where(alpha_ok, local_contrast * motion_w, 0.0)
    else:
        score = np.where(alpha_ok, local_contrast, 0.0)

    prof = gaussian_filter(score.mean(axis=1), sigma=1.0)
    pmax = float(prof.max())
    if pmax <= 1e-5:
        return float(ly0 + len(prof) * 0.5)
    ys_top = np.where(prof >= pmax * 0.55)[0]
    return float(ly0 + np.sum(ys_top * prof[ys_top]) / np.maximum(np.sum(prof[ys_top]), 1e-5))


def cmd_eye_measure(paths: list[Path]) -> None:
    open_im, sclera_im, iris_im, half_im, closed_im = [
        np.array(Image.open(p).convert("RGBA")) for p in paths[:5]
    ]
    mask_im = np.array(Image.open(paths[5]).convert("L"))
    h_img, w_img = mask_im.shape[:2]

    # Detect individual eye regions via connected components (supports single-eye profiles & dual eyes)
    labeled, num_feat = label(mask_im > 128)
    if num_feat == 0:
        raise SystemExit("eye_mask contains no white eye pixels.")

    raw_comps = []
    for cid in range(1, num_feat + 1):
        ys, xs = np.where(labeled == cid)
        if len(xs):
            raw_comps.append((len(xs), float(xs.mean()), int(xs.min()), int(ys.min()), int(xs.max()), int(ys.max())))
    max_area = max(c[0] for c in raw_comps)
    comps = [c for c in raw_comps if c[0] >= max(16, int(max_area * 0.05))]
    comps.sort(key=lambda c: c[1])

    all_x0 = min(c[2] for c in comps)
    all_y0 = min(c[3] for c in comps)
    all_x1 = max(c[4] for c in comps)
    all_y1 = max(c[5] for c in comps)
    avg_h = max(12.0, float(np.mean([c[5] - c[3] + 1 for c in comps])))
    roi_x0 = max(0, all_x0 - int(round(avg_h * 0.9)))
    roi_x1 = min(w_img, all_x1 + int(round(avg_h * 0.9)) + 1)
    roi_y0 = max(0, all_y0 - int(round(avg_h * 0.6)))
    roi_y1 = min(h_img, all_y1 + int(round(avg_h * 0.4)) + 1)

    diff_all = np.linalg.norm(
        open_im[roi_y0:roi_y1, roi_x0:roi_x1, :3].astype(np.float32)
        - closed_im[roi_y0:roi_y1, roi_x0:roi_x1, :3].astype(np.float32),
        axis=2,
    )
    valid_roi = open_im[roi_y0:roi_y1, roi_x0:roi_x1, 3] > 128
    diff_thr = max(6.0, float(np.percentile(diff_all[valid_roi], 98)) * 0.12) if np.any(valid_roi) else 10.0
    dy, dx = np.where((diff_all > diff_thr) & valid_roi)
    if len(dx):
        print(
            f"Eye Change ROI: x=[{roi_x0+int(dx.min())}, {roi_x0+int(dx.max())}], "
            f"y=[{roi_y0+int(dy.min())}, {roi_y0+int(dy.max())}] (detected eyes={len(comps)})"
        )

    if len(comps) == 1:
        names = ["Eye-Single"]
    elif len(comps) == 2:
        names = ["Eye-Left", "Eye-Right"]
    else:
        names = [f"Eye-{i + 1}" for i in range(len(comps))]

    for idx, (name, (_, _, mx0, my0, mx1, my1)) in enumerate(zip(names, comps)):
        mw = mx1 - mx0 + 1
        mh = my1 - my0 + 1
        pad_x = max(8, int(round(mw * 0.25)))
        sx0 = max(0, mx0 - pad_x)
        sx1 = min(w_img, mx1 + pad_x + 1)
        if idx > 0:
            sx0 = max(sx0, (comps[idx - 1][4] + mx0) // 2)
        if idx + 1 < len(comps):
            sx1 = min(sx1, (mx1 + comps[idx + 1][2]) // 2)

        ly0 = max(0, my0 - max(10, int(round(mh * 0.45))))
        ly1 = min(h_img, my1 + max(4, int(round(mh * 0.10))) + 1)

        ia = iris_im[ly0:ly1, sx0:sx1, 3] > 30
        print(f"{name} mask: x=[{mx0}, {mx1}], y=[{my0}, {my1}]")
        if np.any(ia):
            iy, ix = np.where(ia)
            print(f"{name} iris: x=[{sx0+int(ix.min())}, {sx0+int(ix.max())}], y=[{ly0+int(iy.min())}, {ly0+int(iy.max())}]")
        else:
            print(f"{name} iris: NONE")

        open_sub = open_im[ly0:ly1, sx0:sx1, :3].astype(np.float32)
        sclera_sub = sclera_im[ly0:ly1, sx0:sx1, :3].astype(np.float32)
        half_sub = half_im[ly0:ly1, sx0:sx1, :3].astype(np.float32)
        closed_sub = closed_im[ly0:ly1, sx0:sx1, :3].astype(np.float32)
        alpha_ok = (
            (open_im[ly0:ly1, sx0:sx1, 3] > 180)
            & (half_im[ly0:ly1, sx0:sx1, 3] > 180)
            & (closed_im[ly0:ly1, sx0:sx1, 3] > 180)
        )

        # Use sclera for open-state lash (no iris interference) and inter-frame diffs to isolate moving lid
        diff_open = np.linalg.norm(sclera_sub - closed_sub, axis=2)
        diff_half = np.linalg.norm(half_sub - open_sub, axis=2)
        diff_closed = np.linalg.norm(closed_sub - open_sub, axis=2)

        y_open = _lash_y_centroid(sclera_sub, diff_open, alpha_ok, ly0, mh)
        y_half = _lash_y_centroid(half_sub, diff_half, alpha_ok, ly0, mh)
        y_closed = _lash_y_centroid(closed_sub, diff_closed, alpha_ok, ly0, mh)
        d1 = y_half - y_open
        d2 = y_closed - y_half
        print(f"  Lash y-centroids: open={y_open:.1f}, half={y_half:.1f}, closed={y_closed:.1f} -> Δ1={d1:.1f}px, Δ2={d2:.1f}px")


def main() -> None:
    parser = argparse.ArgumentParser(description="Anime 2.5D Wallpaper asset QC & cleaning helper")
    parser.add_argument("--inspect", type=Path, help="Inspect all PNGs in directory (sizes, alpha, bboxes)")
    parser.add_argument("--bleed", nargs=2, type=Path, metavar=("SRC_DIR", "OUT_DIR"), help="Decontaminate RGBA fringes")
    parser.add_argument("--smooth-depth", type=str, default=None, help="Depth map filename to Gaussian-smooth during --bleed")
    parser.add_argument("--sigma", type=float, default=12.0, help="Gaussian sigma for depth smoothing")
    parser.add_argument("--iterations", type=int, default=8, help="RGB bleed dilation iterations")
    parser.add_argument("--build-atlases", nargs=2, type=Path, metavar=("SHEET_PNG", "OUT_DIR"), help="Build mid + bokeh atlases")
    parser.add_argument("--cols", type=int, default=4)
    parser.add_argument("--rows", type=int, default=2)
    parser.add_argument("--cell", type=int, default=256)
    parser.add_argument(
        "--eye-measure",
        nargs=6,
        type=Path,
        metavar=("OPEN", "SCLERA", "IRIS", "HALF", "CLOSED", "MASK"),
        help="Measure iris clearance and upper-eyelash blink travel Δ1/Δ2",
    )
    parser.add_argument("--hair-audit", type=Path, help="Audit multi-layer hair overlap & stack counts in directory")
    parser.add_argument("--heatmap-out", type=Path, default=None, help="Output PNG path for --hair-audit overlap heatmap")
    parser.add_argument("--strict", action="store_true", help="Exit non-zero on --hair-audit if severe overlap detected")
    parser.add_argument(
        "--hair-dedup",
        nargs=2,
        type=Path,
        metavar=("SRC_DIR", "OUT_DIR"),
        help="Run bbox-adaptive exclusive hair deduplication (+ optional pinhole repair) and RGB bleed",
    )
    parser.add_argument("--hair-spec", type=Path, default=None, help="Optional JSON spec overriding auto-discovered hair groups")
    parser.add_argument(
        "--repair-pinholes-layers",
        type=str,
        default="",
        help="Comma-separated filenames to repair enclosed interior semi-transparent pinholes during --hair-dedup",
    )
    parser.add_argument(
        "--repair-pinholes",
        nargs=2,
        type=Path,
        metavar=("SRC_DIR", "OUT_DIR"),
        help="Standalone pale-subject interior pinhole repair",
    )
    parser.add_argument("--layers", type=str, default="", help="Comma-separated filenames for --repair-pinholes (empty = all RGBA)")
    parser.add_argument("--alpha-thresh", type=int, default=30, help="Alpha threshold for hair overlap masks")
    args = parser.parse_args()

    if args.inspect:
        cmd_inspect(args.inspect)
    if args.bleed:
        cmd_bleed(args.bleed[0], args.bleed[1], args.smooth_depth, args.sigma, args.iterations)
    if args.build_atlases:
        cmd_build_atlases(args.build_atlases[0], args.build_atlases[1], args.cols, args.rows, args.cell)
    if args.eye_measure:
        cmd_eye_measure(args.eye_measure)
    if args.hair_audit:
        cmd_hair_audit(args.hair_audit, args.heatmap_out, args.strict, args.alpha_thresh)
    if args.hair_dedup:
        cmd_hair_dedup(args.hair_dedup[0], args.hair_dedup[1], args.hair_spec, args.repair_pinholes_layers, args.iterations, args.alpha_thresh)
    if args.repair_pinholes:
        cmd_repair_pinholes(args.repair_pinholes[0], args.repair_pinholes[1], args.layers)


if __name__ == "__main__":
    main()
