"""Audit master_script.json for pacing drag, missing speakers, continuity bugs, and glossary drift."""

from __future__ import annotations

from collections import Counter
from pathlib import Path
from typing import Any

from ..utils import read_json, write_json


def _is_narration(seg: dict[str, Any]) -> bool:
    spk = str(seg.get("speaker") or "").strip()
    actor = str(seg.get("speaker_actor") or "").strip().lower()
    return spk in ("旁白", "narrator", "") or actor == "narrator"


def audit_master_script(
    script_path: str | Path,
    out_dir: str | Path,
    glossary_path: str | Path | None = None,
    constitution_path: str | Path | None = None,
    max_narration_run: int = 5,
) -> dict[str, Any]:
    script = read_json(script_path)
    segments: list[dict[str, Any]] = script.get("segments", [])
    glossary = read_json(glossary_path) if glossary_path and Path(glossary_path).is_file() else {}
    forbidden_terms: dict[str, str] = glossary.get("forbidden_terms", {})

    if constitution_path is None:
        auto_const = Path(script_path).resolve().parent / "adaptation_constitution.json"
        if auto_const.is_file():
            constitution_path = auto_const
    constitution = read_json(constitution_path) if constitution_path and Path(constitution_path).is_file() else {}
    const_mode = str(constitution.get("mode") or "faithful").strip().lower()
    legacy_terms: list[str] = [str(x).strip() for x in (constitution.get("forbidden_legacy_terms") or []) if str(x).strip()]
    swap_orig = str((constitution.get("protagonist_swap") or {}).get("original_name") or "").strip()
    if const_mode == "heavy_rewrite" and swap_orig and swap_orig not in legacy_terms:
        legacy_terms.append(swap_orig)
    banned_meta_words: list[str] = [str(x).strip() for x in (constitution.get("banned_meta_words") or []) if str(x).strip()]

    findings: list[dict[str, Any]] = []
    narration_runs: list[dict[str, Any]] = []

    run_start_idx: int | None = None
    run_segs: list[dict[str, Any]] = []
    prev_location: str | None = None
    prev_time: str | None = None
    prev_chapter: str | None = None

    def flush_run() -> None:
        nonlocal run_start_idx, run_segs
        if len(run_segs) >= max_narration_run:
            pids = [s["pid"] for s in run_segs]
            action = "[TO_DIALOGUE]" if len(run_segs) >= max_narration_run + 3 else "[TO_VISUAL]/[MARK_DELETE]"
            narration_runs.append({
                "start_pid": pids[0],
                "end_pid": pids[-1],
                "length": len(run_segs),
                "chapter_id": run_segs[0].get("chapter_id", ""),
                "suggested_action": action,
            })
            findings.append({
                "severity": "warn",
                "category": "pacing_narration_run",
                "pid": pids[0],
                "detail": f"Consecutive narration/monologue run of {len(run_segs)} lines ({pids[0]}..{pids[-1]}). Suggest {action}.",
            })
        run_start_idx = None
        run_segs = []

    chapter_stats: dict[str, Counter] = {}
    for idx, seg in enumerate(segments):
        pid = seg.get("pid", f"IDX-{idx}")
        ch = seg.get("chapter_id", "UNKNOWN")
        st = chapter_stats.setdefault(ch, Counter())
        st["total"] += 1

        if seg.get("bg_id"):
            st["bg_marked"] += 1
        if seg.get("cg_id"):
            st["cg_marked"] += 1
        if seg.get("sfx_cue"):
            st["sfx_marked"] += 1
        if seg.get("bgm_mood"):
            st["bgm_marked"] += 1
        if seg.get("delete_candidate"):
            st["delete_candidates"] += 1

        spk = str(seg.get("speaker") or "").strip()
        is_narr = _is_narration(seg)
        is_dial = bool(seg.get("is_dialogue")) or (not is_narr)

        # 1. Track narration runs (chapter break resets run)
        if prev_chapter is not None and ch != prev_chapter:
            flush_run()
            prev_location = None
            prev_time = None
        if is_narr or seg.get("is_monologue"):
            if run_start_idx is None:
                run_start_idx = idx
            run_segs.append(seg)
        else:
            flush_run()

        # 2. Missing speaker on dialogue line
        if is_dial and spk in ("", "UNASSIGNED", "UNKNOWN"):
            findings.append({
                "severity": "error",
                "category": "missing_speaker",
                "pid": pid,
                "detail": f"Dialogue line lacks confirmed speaker: {(seg.get('cn_text') or seg.get('jp_text') or '')[:40]}",
            })

        # 3. Continuity: speaker absent from present_cast
        present = seg.get("present_cast") or []
        actor = str(seg.get("speaker_actor") or "").strip()
        if is_dial and present and actor and actor != "narrator":
            if actor not in present and spk not in present:
                findings.append({
                    "severity": "error",
                    "category": "continuity_absent_speaker",
                    "pid": pid,
                    "detail": f"Speaker '{spk}' ({actor}) speaks while absent from present_cast={present}.",
                })

        # 4. Continuity: location/time jump without new bg_id
        loc = str(seg.get("location") or "").strip()
        tod = str(seg.get("time_of_day") or "").strip()
        if prev_location and loc and loc != prev_location and not seg.get("bg_id"):
            findings.append({
                "severity": "warn",
                "category": "continuity_location_jump_no_bg",
                "pid": pid,
                "detail": f"Location changed '{prev_location}' -> '{loc}' without bg_id transition.",
            })
        if prev_time and tod and tod != "unknown" and prev_time != "unknown" and tod != prev_time and not seg.get("bg_id"):
            findings.append({
                "severity": "warn",
                "category": "continuity_time_jump_no_bg",
                "pid": pid,
                "detail": f"Time changed '{prev_time}' -> '{tod}' without bg_id transition.",
            })
        if loc:
            prev_location = loc
        if tod and tod != "unknown":
            prev_time = tod
        prev_chapter = ch

        # 5. Glossary forbidden terms / drift
        combined_txt = f"{seg.get('cn_text', '')}\n{seg.get('jp_text', '')}"
        for bad, canonical in forbidden_terms.items():
            if bad and bad in combined_txt:
                findings.append({
                    "severity": "warn",
                    "category": "glossary_drift",
                    "pid": pid,
                    "detail": f"Found deprecated/forbidden term '{bad}' -> should be '{canonical}'.",
                })

        # 6. Adaptation Constitution checks (heavy_rewrite legacy leak & meta-word leak)
        if const_mode == "heavy_rewrite":
            for legacy in legacy_terms:
                if legacy in combined_txt:
                    findings.append({
                        "severity": "error",
                        "category": "constitution_legacy_leak",
                        "pid": pid,
                        "detail": f"Heavy-rewrite leak: residual original term '{legacy}' still appears in dialogue/narration.",
                    })
        for mw in banned_meta_words:
            if mw in combined_txt:
                findings.append({
                    "severity": "warn",
                    "category": "constitution_meta_word",
                    "pid": pid,
                    "detail": f"Banned editorial/meta word '{mw}' leaked into script text.",
                })

    flush_run()

    errors = sum(1 for f in findings if f["severity"] == "error")
    warnings = sum(1 for f in findings if f["severity"] == "warn")
    cat_counts = Counter(f["category"] for f in findings)

    report = {
        "summary": {
            "total_segments": len(segments),
            "error_count": errors,
            "warning_count": warnings,
            "narration_runs_flagged": len(narration_runs),
            "by_category": dict(cat_counts),
        },
        "narration_runs": narration_runs,
        "chapter_stats": {ch: dict(cnt) for ch, cnt in chapter_stats.items()},
        "findings": findings,
    }

    out = Path(out_dir)
    out.mkdir(parents=True, exist_ok=True)
    write_json(out / "pacing_audit_report.json", report)

    md_lines = [
        "# Stage 1 剧情节奏 / 说话人 / 连续性 / 译名审计报告",
        "",
        f"- **总段落数**: {len(segments)}",
        f"- **Error**: {errors} | **Warning**: {warnings}",
        f"- **连续旁白/心理拖沓段（≥{max_narration_run}句）**: {len(narration_runs)}",
        "",
        "## 分类统计",
    ]
    for cat, cnt in sorted(cat_counts.items()):
        md_lines.append(f"- `{cat}`: {cnt}")
    md_lines.extend(["", "## 具体问题明细"])
    for f in findings[:120]:
        md_lines.append(f"- **[{f['severity'].upper()}]** `{f['pid']}` (`{f['category']}`): {f['detail']}")
    (out / "pacing_audit_report.md").write_text("\n".join(md_lines) + "\n", encoding="utf-8")
    return report
