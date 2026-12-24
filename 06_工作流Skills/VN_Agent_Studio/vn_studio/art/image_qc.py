"""Deterministic local image QC + multimodal QC prompt export + 2-round stop-loss router."""

from __future__ import annotations

import shutil
from pathlib import Path
from typing import Any

import numpy as np
from PIL import Image

from ..utils import read_json, write_json


def _inspect_single_image(path: Path, kind: str, expected_size: str | None = None) -> tuple[bool, list[str], dict[str, Any]]:
    issues: list[str] = []
    if not path.is_file():
        return False, ["missing_file"], {}
    try:
        with Image.open(path) as im:
            im.load()
            w, h = im.size
            mode = im.mode
            has_alpha = "A" in im.getbands() or "transparency" in im.info
            arr = np.array(im.convert("RGBA"), dtype=np.uint8)
    except Exception as exc:
        return False, [f"decode_error: {exc}"], {}

    meta: dict[str, Any] = {"width": w, "height": h, "mode": mode, "has_alpha": has_alpha}

    if expected_size and "x" in expected_size.lower() and expected_size.lower() != "auto":
        ew, eh = (int(x) for x in expected_size.lower().split("x", 1))
        exp_ratio = ew / eh
        act_ratio = w / max(h, 1)
        if abs(act_ratio - exp_ratio) > 0.08:
            issues.append(f"aspect_ratio_mismatch: got {w}x{h}, expected ratio near {ew}x{eh}")

    # Blank / single-color corruption check
    rgb_std = float(arr[:, :, :3].std())
    meta["rgb_std"] = round(rgb_std, 2)
    if rgb_std < 1.5:
        issues.append(f"blank_or_solid_image: rgb_std={rgb_std:.2f}")

    if kind == "sprite":
        a = arr[:, :, 3]
        a0_ratio = float((a == 0).mean())
        corners = [int(a[0, 0]), int(a[0, -1]), int(a[-1, 0]), int(a[-1, -1])]
        meta["alpha_zero_ratio"] = round(a0_ratio, 4)
        meta["corner_alpha"] = corners
        if not has_alpha or a0_ratio < 0.05:
            issues.append(f"sprite_not_transparent: has_alpha={has_alpha}, alpha_zero_ratio={a0_ratio:.3f}")
        if any(c > 20 for c in corners):
            issues.append(f"sprite_corner_not_transparent: corners={corners}")
        ys, xs = np.where(a > 10)
        if len(xs) == 0:
            issues.append("sprite_empty_canvas")
        else:
            meta["bbox"] = [int(xs.min()), int(ys.min()), int(xs.max()), int(ys.max())]
            # Check white-fringe ratio on semi-transparent border pixels
            edge = (a > 10) & (a < 230)
            if np.any(edge):
                near_white = ((arr[:, :, 0] > 240) & (arr[:, :, 1] > 240) & (arr[:, :, 2] > 240) & edge).sum()
                fringe_ratio = float(near_white) / float(edge.sum())
                meta["white_fringe_ratio"] = round(fringe_ratio, 4)
                if fringe_ratio > 0.45:
                    issues.append(f"sprite_possible_white_fringe: {fringe_ratio:.2%}")
    else:
        a = arr[:, :, 3]
        semi_ratio = float((a < 250).mean())
        meta["transparent_ratio"] = round(semi_ratio, 4)
        if semi_ratio > 0.02:
            issues.append(f"{kind}_should_be_opaque: transparent_ratio={semi_ratio:.2%}")

    return len(issues) == 0, issues, meta


def run_image_qc(
    jobs_path: str | Path,
    out_path: str | Path,
    manual_queue_dir: str | Path,
    state_file: str | Path | None = None,
    max_retries: int = 2,
) -> dict[str, Any]:
    manifest = read_json(jobs_path)
    jobs = manifest.get("jobs", [])
    manual_dir = Path(manual_queue_dir)
    manual_dir.mkdir(parents=True, exist_ok=True)

    retry_state_path = Path(state_file) if state_file else Path(out_path).parent / "qc_retry_state.json"
    retry_counts: dict[str, int] = read_json(retry_state_path) if retry_state_path.is_file() else {}

    rows: list[dict[str, Any]] = []
    auto_retry_list: list[dict[str, Any]] = []
    manual_fix_list: list[dict[str, Any]] = []
    multimodal_tasks: list[dict[str, Any]] = []

    for job in jobs:
        jid = job["job_id"]
        img_path = Path(job["output_path"])
        ok, issues, meta = _inspect_single_image(img_path, job["kind"], job.get("size"))
        action = "pass"
        if not ok:
            prev_retries = int(retry_counts.get(jid, 0))
            if prev_retries >= max_retries:
                action = "routed_to_manual_fix"
                dest_meta = manual_dir / f"{jid}_issue.json"
                write_json(dest_meta, {
                    "job_id": jid,
                    "kind": job["kind"],
                    "slot": job["slot"],
                    "image_path": str(img_path),
                    "issues": issues,
                    "retry_count": prev_retries,
                    "prompt": job.get("scene_prompt", ""),
                })
                if img_path.is_file():
                    shutil.copy2(img_path, manual_dir / img_path.name)
                manual_fix_list.append({"job_id": jid, "issues": issues, "manual_meta": str(dest_meta)})
            else:
                retry_counts[jid] = prev_retries + 1
                action = "auto_retry"
                auto_retry_list.append({"job_id": jid, "issues": issues, "retry_attempt": retry_counts[jid]})
        else:
            retry_counts[jid] = 0
            multimodal_tasks.append({
                "job_id": jid,
                "kind": job["kind"],
                "slot": job["slot"],
                "image_path": str(img_path),
                "check_items": [
                    "手指/肢体数量是否正常（无多手断肢）",
                    "角色发型/瞳色/服装与母图是否一致（无串台）",
                    "是否有文字/水印/漫符气泡/简体招牌",
                    "背景透视与时段氛围是否符合剧情场景",
                ],
            })

        rows.append({
            "job_id": jid,
            "kind": job["kind"],
            "slot": job["slot"],
            "output_path": str(img_path),
            "passed_local_qc": ok,
            "issues": issues,
            "action": action,
            "meta": meta,
        })

    write_json(retry_state_path, retry_counts)
    report = {
        "summary": {
            "total": len(rows),
            "passed": sum(1 for r in rows if r["passed_local_qc"]),
            "auto_retry": len(auto_retry_list),
            "manual_fix": len(manual_fix_list),
        },
        "results": rows,
        "auto_retry_queue": auto_retry_list,
        "manual_fix_queue": manual_fix_list,
        "multimodal_qc_tasks": multimodal_tasks,
    }
    write_json(out_path, report)
    return report
