"""Automated release gates: Ren'Py 8.5.3 lint, visual asset check, voice coverage, voice lock."""

from __future__ import annotations

import subprocess
from pathlib import Path
from typing import Any

from ..utils import load_studio_config, local_now_iso, read_json, write_json
from ..voice.voice_lock import verify_voice_lock


def _run_renpy_lint(renpy_game_root: Path, renpy_sdk: Path) -> dict[str, Any]:
    py_exe = renpy_sdk / "lib" / "py3-windows-x86_64" / "python.exe"
    renpy_py = renpy_sdk / "renpy.py"
    if not py_exe.is_file() or not renpy_py.is_file():
        return {"passed": False, "error": f"Ren'Py SDK missing at {renpy_sdk}", "output": ""}

    res = subprocess.run(
        [str(py_exe), str(renpy_py), str(renpy_game_root), "lint"],
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
        timeout=120,
    )
    out = (res.stdout or "") + "\n" + (res.stderr or "")
    lint_file = renpy_game_root / "lint_out.txt"
    lint_file.write_text(out, encoding="utf-8")
    passed = (res.returncode == 0) and ("0 error" in out.lower() or "error" not in out.lower() or "errors:" not in out.lower())
    # Explicitly catch Ren'Py lint lines indicating real errors
    if res.returncode != 0:
        passed = False
    for line in out.splitlines():
        ll = line.strip().lower()
        if ll.startswith(("game/", "error:", "exception:", "traceback")):
            if "warning" not in ll:
                passed = False
    return {"passed": passed, "returncode": res.returncode, "lint_log": str(lint_file), "excerpt": out.strip()[:1200]}


def _check_visual_assets(game_dir: Path, story_dir: dict[str, Any]) -> dict[str, Any]:
    missing: list[str] = []
    checked_bg: set[str] = set()
    checked_cg: set[str] = set()
    checked_char: set[str] = set()

    def exists_any(rel_stem: str) -> bool:
        return any((game_dir / f"{rel_stem}{ext}").is_file() for ext in (".png", ".jpg", ".jpeg", ".webp"))

    for pid, st in story_dir.items():
        bg = st.get("source_bg")
        if bg and bg not in checked_bg:
            checked_bg.add(bg)
            if not exists_any(f"images/bg/{bg}"):
                missing.append(f"bg/{bg} (referenced at {pid})")
        cg = st.get("source_cg")
        if cg and cg not in checked_cg:
            checked_cg.add(cg)
            if not exists_any(f"images/cg/{cg}"):
                missing.append(f"cg/{cg} (referenced at {pid})")
        if not cg:
            for actor in st.get("cast", []):
                emo = (st.get("emotions") or {}).get(actor, "neutral")
                key = f"{actor}_{emo}"
                if key not in checked_char:
                    checked_char.add(key)
                    if not (exists_any(f"images/characters/{actor}/{key}") or exists_any(f"images/characters/npc/{key}")):
                        missing.append(f"characters/{actor}/{key} (referenced at {pid})")

    return {
        "passed": len(missing) == 0,
        "bg_count": len(checked_bg),
        "cg_count": len(checked_cg),
        "sprite_count": len(checked_char),
        "missing": missing,
    }


def _check_voice_coverage(game_dir: Path, story_dir: dict[str, Any]) -> dict[str, Any]:
    missing: list[str] = []
    checked = 0
    for pid, st in story_dir.items():
        actor = st.get("speaker_actor")
        if not actor or actor == "narrator":
            continue
        checked += 1
        if not any((game_dir / f"audio/voice/{pid}{ext}").is_file() for ext in (".ogg", ".wav", ".mp3")):
            missing.append(pid)
    return {
        "passed": len(missing) == 0,
        "checked_dialogue_lines": checked,
        "missing_voice_pids": missing,
    }


def run_all_gates(project_dir: str | Path, config_path: str | Path | None = None) -> dict[str, Any]:
    cfg = load_studio_config(config_path)
    root = Path(project_dir).resolve()
    renpy_root = root / "05_RENPY_GAME"
    game_dir = renpy_root / "game"
    story_dir = read_json(game_dir / "story_direction.json") if (game_dir / "story_direction.json").is_file() else {}
    renpy_sdk = Path(cfg["paths"]["renpy_sdk"])

    lint_res = _run_renpy_lint(renpy_root, renpy_sdk)
    visual_res = _check_visual_assets(game_dir, story_dir)
    voice_cov_res = _check_voice_coverage(game_dir, story_dir)

    lock_path = root / "02_MANIFESTS" / "voice_cast_lock.json"
    voice_lock_res = verify_voice_lock(lock_path) if lock_path.is_file() else {"ok": False, "error": "voice_cast_lock.json missing"}

    all_passed = bool(
        lint_res["passed"]
        and visual_res["passed"]
        and voice_cov_res["passed"]
        and voice_lock_res.get("ok")
    )
    report = {
        "checked_at": local_now_iso(),
        "project": str(root),
        "all_passed": all_passed,
        "gates": {
            "renpy_lint": lint_res,
            "visual_assets": visual_res,
            "voice_coverage": voice_cov_res,
            "voice_lock": voice_lock_res,
        },
    }
    write_json(root / "GATE_REPORT.json", report)
    md = [
        f"# 项目门禁验收报告 (`{root.name}`)",
        "",
        f"- **总结论**: {'PASS ✅' if all_passed else 'FAIL ❌'}",
        f"- **Ren'Py 8.5.3 Lint**: {'PASS' if lint_res['passed'] else 'FAIL'}",
        f"- **视觉资产完整性**: {'PASS' if visual_res['passed'] else 'FAIL'} (BG={visual_res['bg_count']}, CG={visual_res['cg_count']}, Sprite={visual_res['sprite_count']})",
        f"- **对白语音覆盖率**: {'PASS' if voice_cov_res['passed'] else 'FAIL'} ({voice_cov_res['checked_dialogue_lines']} lines checked)",
        f"- **声线黄金锁校验**: {'PASS' if voice_lock_res.get('ok') else 'FAIL'} ({voice_lock_res.get('pass_count', 0)}/{voice_lock_res.get('total_slots', 0)})",
    ]
    (root / "GATE_REPORT.md").write_text("\n".join(md) + "\n", encoding="utf-8")
    return report
