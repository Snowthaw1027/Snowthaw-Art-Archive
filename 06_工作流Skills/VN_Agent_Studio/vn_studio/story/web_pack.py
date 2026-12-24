"""Export chunked Gemini Web task packs and non-destructively import bilingual JSON patches."""

from __future__ import annotations

import copy
import re
from pathlib import Path
from typing import Any

from ..utils import local_now_iso, read_json, write_json

PURE_PUNCT_RE = re.compile(r"[\s。、！？!?…⋯・「」『』（）()—―\-.,;:：；]+")


def _normalized_for_voice_diff(text: str) -> str:
    return PURE_PUNCT_RE.sub("", text or "")


def export_web_pack(
    script_path: str | Path,
    out_dir: str | Path,
    bible_path: str | Path | None = None,
    glossary_path: str | Path | None = None,
    constitution_path: str | Path | None = None,
    batch_size: int = 200,
) -> dict[str, Any]:
    script = read_json(script_path)
    segments = script.get("segments", [])
    out = Path(out_dir)
    out.mkdir(parents=True, exist_ok=True)

    bible_text = Path(bible_path).read_text(encoding="utf-8") if bible_path and Path(bible_path).is_file() else ""
    glossary = read_json(glossary_path) if glossary_path and Path(glossary_path).is_file() else {}
    if constitution_path is None:
        auto_const = Path(script_path).resolve().parent / "adaptation_constitution.json"
        if auto_const.is_file():
            constitution_path = auto_const
    constitution = read_json(constitution_path) if constitution_path and Path(constitution_path).is_file() else {}

    batch_files: list[str] = []
    for start in range(0, len(segments), batch_size):
        chunk = segments[start : start + batch_size]
        idx = (start // batch_size) + 1
        fname = f"web_batch_{idx:03d}_{chunk[0]['pid']}_to_{chunk[-1]['pid']}.json"
        pack = {
            "batch_id": f"BATCH_{idx:03d}",
            "instruction": (
                "请逐条完成：1) 严格遵守 adaptation_constitution（忠实搬运或大幅度改编宪法，禁止泄露原主角残余词与元台词）；"
                "2) 核对说话人 speaker & speaker_actor；3) 中日双语同步翻译与润色；"
                "4) 给出粗粒度 emotion_slot（优先 4~6 个克制核心槽位）与细粒度 sprite_variant；"
                "5) 标出 present_cast、location、time_of_day、bg_id/cg_id/bgm_mood/sfx_cue 候选；"
                "6) 对已有画面冗余的景物旁白或过长心理描写标 delete_candidate=true 或 pacing_flag。"
                "严禁修改 pid，严禁遗漏条目，请严格返回 JSON: {\"patches\": [ ... ]}。"
            ),
            "adaptation_constitution": constitution,
            "glossary_canonical": glossary.get("canonical_terms", {}),
            "glossary_forbidden": glossary.get("forbidden_terms", {}),
            "bible_excerpt": bible_text[:4000],
            "segments": chunk,
        }
        write_json(out / fname, pack)
        batch_files.append(fname)

    readme = out / "README_WEB_ROUNDTRIP.md"
    readme.write_text(
        "# Gemini 网页端精读任务包（省额度备选方案）\n\n"
        "> 说明：默认推荐在本地 Agent / Antigravity 内闭环完成长文精读；仅在需要节省本地模型额度时使用本批次包。\n\n"
        f"- 导出时间：{local_now_iso()}\n"
        f"- 总段落数：{len(segments)} | 批次数：{len(batch_files)}（每批 ≤ {batch_size} 句）\n"
        "- 使用方式：逐批上传给 Gemini 网页端，收回 JSON 后执行：\n"
        "  `python -X utf8 -m vn_studio import-web-patch --script <原台本.json> --patch <回收补丁.json> --out <新版本台本.json>`\n"
        "- 红线：永远输出带新版本号的台本，绝不覆盖原始底稿。\n",
        encoding="utf-8",
    )
    return {"out_dir": str(out), "batch_count": len(batch_files), "batch_files": batch_files}


def import_web_patch(
    script_path: str | Path,
    patch_path: str | Path,
    out_path: str | Path,
) -> dict[str, Any]:
    src = Path(script_path).resolve()
    dst = Path(out_path).resolve()
    if src == dst:
        raise ValueError("Refusing to overwrite original baseline script in place (Redline #5: append-only versions).")

    script = copy.deepcopy(read_json(src))
    patch_data = read_json(patch_path)
    patches = patch_data.get("patches", patch_data if isinstance(patch_data, list) else [])
    if not isinstance(patches, list):
        raise ValueError("Patch JSON must contain a 'patches' array.")

    by_pid = {seg["pid"]: seg for seg in script.get("segments", [])}
    applied = 0
    revoice_flagged = 0
    cn_only_edits = 0
    unknown_pids: list[str] = []

    allowed_fields = {
        "speaker", "speaker_actor", "cn_text", "jp_text", "is_dialogue", "is_monologue",
        "emotion_slot", "sprite_variant", "present_cast", "location", "time_of_day",
        "bg_id", "cg_id", "bgm_mood", "ambient", "sfx_cue", "motion",
        "pacing_flag", "delete_candidate", "notes",
    }

    for item in patches:
        pid = item.get("pid")
        if pid not in by_pid:
            unknown_pids.append(str(pid))
            continue
        seg = by_pid[pid]
        old_jp_norm = _normalized_for_voice_diff(seg.get("jp_text", ""))
        old_cn = seg.get("cn_text", "")
        jp_changed_substantively = False
        cn_changed = False

        for k, v in item.items():
            if k in allowed_fields:
                if k == "jp_text" and _normalized_for_voice_diff(str(v)) != old_jp_norm:
                    jp_changed_substantively = True
                if k == "cn_text" and str(v) != old_cn:
                    cn_changed = True
                seg[k] = v

        # Redline #3: pure CN text/punctuation edits do NOT trigger revoice; substantive JP changes DO.
        if jp_changed_substantively:
            seg["needs_revoice"] = True
            revoice_flagged += 1
        elif cn_changed:
            seg["needs_revoice"] = False
            cn_only_edits += 1
        applied += 1

    script["revision"] = f"{script.get('revision', 'v1')}+patched"
    script["patched_at"] = local_now_iso()
    script["patched_from"] = Path(patch_path).name
    write_json(dst, script)
    return {
        "out": str(dst),
        "applied_count": applied,
        "revoice_flagged": revoice_flagged,
        "cn_only_no_revoice": cn_only_edits,
        "unknown_pids": unknown_pids,
    }
