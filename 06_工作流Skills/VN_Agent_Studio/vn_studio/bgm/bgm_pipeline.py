"""BGM brief planner, Lyria 4 browser-subagent task pack exporter, and FFmpeg -16 LUFS post-processor."""

from __future__ import annotations

import json
import subprocess
from collections import Counter
from pathlib import Path
from typing import Any

from ..utils import read_json, write_json

MOOD_PROMPT_TEMPLATES: dict[str, dict[str, str]] = {
    "title": {"zh": "标题主题曲", "prompt": "Anime visual novel main theme, gentle piano and warm strings, hopeful celestial fantasy, seamless loop, instrumental only, no vocals"},
    "forest": {"zh": "森林漫步", "prompt": "Soft acoustic guitar, flute and harp in sunlit fantasy forest, calm nostalgic anime OST, seamless loop, no vocals"},
    "camp": {"zh": "篝火夜谈", "prompt": "Warm intimate campfire evening, solo acoustic guitar and soft cello, cozy reflective anime VN background music, seamless loop, no vocals"},
    "village": {"zh": "宁静村镇", "prompt": "Bright pastoral medieval village daytime, plucked lute, light woodwinds and pizzicato strings, cheerful relaxed OST, seamless loop, no vocals"},
    "tavern": {"zh": "旅店酒馆", "prompt": "Cozy rustic tavern interior, warm accordion and gentle mandolin, light bouncy tempo, anime fantasy OST, seamless loop, no vocals"},
    "comedy": {"zh": "轻松日常喜剧", "prompt": "Playful cheeky anime slice-of-life cue, staccato pizzicato, xylophone and clarinet, light humorous rhythm, seamless loop, no vocals"},
    "mystery": {"zh": "悬疑调查", "prompt": "Quiet mysterious chamber music, sparse piano harmonics, subtle low strings and clockwork texture, investigative mood, seamless loop, no vocals"},
    "tension": {"zh": "危机战斗", "prompt": "Tense fantasy skirmish, driving orchestral ostinato, brass accents and crisp percussion, dramatic anime VN battle theme, seamless loop, no vocals"},
    "elegy": {"zh": "悲伤挽歌", "prompt": "Bittersweet emotional piano and solo violin elegy, restrained melancholic anime visual novel soundtrack, gentle dynamics, seamless loop, no vocals"},
    "epilogue": {"zh": "温情尾声", "prompt": "Golden dawn epilogue, airy harp arpeggios, warm strings and delicate music box, peaceful resolution, seamless loop, no vocals"},
}


def plan_bgm_from_script(
    script_path: str | Path,
    out_dir: str | Path,
    variants_per_mood: int = 3,
    lyria_model: str = "lyria-4",
) -> dict[str, Any]:
    script = read_json(script_path)
    counts: Counter[str] = Counter()
    for seg in script.get("segments", []):
        mood = str(seg.get("bgm_mood") or "").strip().lower()
        if mood:
            counts[mood] += 1

    moods = list(counts.keys()) or ["title", "forest", "village", "tension", "elegy"]
    if "title" not in moods:
        moods.insert(0, "title")

    tracks: list[dict[str, Any]] = []
    for mood in moods:
        tmpl = MOOD_PROMPT_TEMPLATES.get(mood, {
            "zh": mood,
            "prompt": f"Anime visual novel soundtrack evoking '{mood}' atmosphere, cohesive acoustic/orchestral palette, seamless loop, instrumental only, no vocals",
        })
        variants = []
        style_twists = [
            "clean studio acoustics, intimate arrangement",
            "slightly wider orchestral warmth, delicate melody lead",
            "minimalist ambient variation, leaves generous headroom for voice acting",
        ]
        for vi in range(variants_per_mood):
            twist = style_twists[vi % len(style_twists)]
            variants.append({
                "variant_id": f"vn_{mood}_v{vi + 1}",
                "prompt": f"{tmpl['prompt']}, {twist}.",
                "target_filename": f"vn_{mood}_v{vi + 1}.wav",
            })
        tracks.append({
            "mood": mood,
            "label_zh": tmpl["zh"],
            "script_occurrences": counts.get(mood, 0),
            "model": lyria_model,
            "variants": variants,
        })

    out = Path(out_dir)
    out.mkdir(parents=True, exist_ok=True)
    brief = {"schema_version": "1.0.0", "model": lyria_model, "tracks": tracks}
    write_json(out / "bgm_briefs.json", brief)

    # Export ready-to-delegate Browser Subagent Task Pack for Google AI Studio / Lyria 4
    md = [
        f"# Lyria 4 BGM 浏览器子代理任务包（供轻量模型执行）",
        "",
        "请逐条打开 Google AI Studio 的音乐生成工具（Lyria），按以下提示词生成纯音乐伴奏（无 vocals），",
        "下载保存到本项目的 `raw_bgm/` 目录并保持对应文件名；完成后交回本地运行 `post-bgm` 统一响度到 `-16 LUFS` 并转 `.ogg`。",
        "",
    ]
    for t in tracks:
        md.append(f"## 曲目情绪：`{t['mood']}`（{t['label_zh']}）")
        for v in t["variants"]:
            md.append(f"- **`{v['target_filename']}`**: `{v['prompt']}`")
        md.append("")
    (out / "lyria_browser_tasks.md").write_text("\n".join(md), encoding="utf-8")

    return {"summary": {"mood_count": len(tracks), "total_variants": len(tracks) * variants_per_mood, "out_dir": str(out)}, "brief": brief}


def postprocess_bgm_directory(
    in_dir: str | Path,
    out_dir: str | Path,
    target_lufs: float = -16.0,
    target_tp: float = -1.5,
    ffmpeg_bin: str = "ffmpeg",
) -> dict[str, Any]:
    src = Path(in_dir)
    dst = Path(out_dir)
    dst.mkdir(parents=True, exist_ok=True)
    processed: list[str] = []
    audio_files = [p for p in sorted(src.iterdir()) if p.is_file() and p.suffix.lower() in (".wav", ".mp3", ".flac", ".ogg", ".m4a")]

    for p in audio_files:
        out_ogg = dst / f"{p.stem}.ogg"
        cmd = [
            ffmpeg_bin, "-y", "-loglevel", "error",
            "-i", str(p),
            "-af", f"loudnorm=I={target_lufs}:TP={target_tp}:LRA=11",
            "-c:a", "libvorbis", "-q:a", "5",
            str(out_ogg),
        ]
        subprocess.run(cmd, check=True)
        processed.append(out_ogg.name)

    return {"processed_count": len(processed), "files": processed, "out_dir": str(dst)}


def _infer_mood_from_stem(stem: str) -> str:
    s = stem.lower()
    if s.startswith("vn_"):
        s = s[3:]
    parts = s.rsplit("_v", 1)
    if len(parts) == 2 and parts[1].isdigit():
        return parts[0]
    return s


def build_bgm_audition_html(bgm_dir: str | Path, out_html_path: str | Path) -> Path:
    d = Path(bgm_dir).resolve()
    out = Path(out_html_path).resolve()
    groups: dict[str, list[dict[str, str]]] = {}
    for p in sorted(d.glob("*.ogg")):
        try:
            rel = p.relative_to(out.parent).as_posix()
        except ValueError:
            rel = p.name
        mood = _infer_mood_from_stem(p.stem)
        zh = MOOD_PROMPT_TEMPLATES.get(mood, {}).get("zh", mood)
        groups.setdefault(mood, []).append({
            "id": p.stem,
            "mood": mood,
            "mood_zh": zh,
            "filename": p.name,
            "path": rel,
        })

    data_json = json.dumps(groups, ensure_ascii=False)
    html = f"""<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<title>VN Agent Studio · BGM 盲测选曲台（-16 LUFS）</title>
<style>
  body {{ font-family: "Microsoft YaHei", system-ui, sans-serif; margin: 0; background: #131822; color: #e8edf5; }}
  header {{ position: sticky; top: 0; z-index: 10; background: #1d2432; padding: 14px 20px; border-bottom: 1px solid #303b52; display: flex; gap: 14px; align-items: center; flex-wrap: wrap; }}
  h1 {{ font-size: 18px; margin: 0; }}
  button {{ background: #2f7d57; color: #eef2fa; border: 1px solid #3f9c6f; border-radius: 6px; padding: 7px 14px; cursor: pointer; font-size: 13px; }}
  label {{ font-size: 13px; color: #b8c4d9; display: flex; align-items: center; gap: 6px; }}
  main {{ padding: 18px 20px; }}
  .mood-block {{ background: #19202d; border: 1px solid #2d384c; border-radius: 10px; padding: 14px 16px; margin-bottom: 18px; }}
  .mood-title {{ font-size: 15px; font-weight: bold; color: #f2cf83; margin-bottom: 10px; }}
  .track-list {{ display: grid; grid-template-columns: repeat(auto-fill, minmax(360px, 1fr)); gap: 12px; }}
  .card {{ background: #222a3a; border: 2px solid #36425a; border-radius: 8px; padding: 12px; cursor: pointer; transition: border-color .15s; }}
  .card.selected {{ border-color: #4cc38a; box-shadow: 0 0 0 2px rgba(76,195,138,.3); }}
  .card-head {{ display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px; font-size: 13px; }}
  .tag {{ font-size: 11px; padding: 2px 7px; border-radius: 4px; background: #334155; color: #c7d4ea; }}
  .card.selected .tag {{ background: #2f7d57; color: #fff; }}
  audio {{ width: 100%; height: 34px; }}
  .status {{ margin-left: auto; font-size: 13px; color: #9fd8b9; }}
</style>
</head>
<body>
<header>
  <h1>BGM 盲测选曲台（-16 LUFS 统一响度）</h1>
  <label>统一试听音量 <input id="volSlider" type="range" min="0" max="1" step="0.05" value="0.7"><span id="volVal">70%</span></label>
  <button id="exportBtn">导出 bgm_selection.json (human_confirmed)</button>
  <span class="status" id="statusText">已定稿 0 个情绪槽</span>
</header>
<main id="root"></main>
<script>
const GROUPS = {data_json};
const selections = {{}};

function applyVolume() {{
  const v = parseFloat(document.getElementById("volSlider").value);
  document.getElementById("volVal").textContent = Math.round(v * 100) + "%";
  document.querySelectorAll("audio").forEach(a => {{ a.volume = v; }});
}}

function pauseOthers(activeAudio) {{
  document.querySelectorAll("audio").forEach(a => {{ if (a !== activeAudio) a.pause(); }});
}}

function render() {{
  const root = document.getElementById("root");
  root.innerHTML = "";
  for (const [mood, items] of Object.entries(GROUPS)) {{
    const block = document.createElement("div");
    block.className = "mood-block";
    const title = document.createElement("div");
    title.className = "mood-title";
    title.textContent = `情绪槽：${{mood}}（${{items[0].mood_zh}}）`;
    block.appendChild(title);
    const list = document.createElement("div");
    list.className = "track-list";
    for (const it of items) {{
      const isSel = selections[mood] === it.id;
      const card = document.createElement("div");
      card.className = "card" + (isSel ? " selected" : "");
      card.onclick = (ev) => {{
        if (ev.target.tagName === "AUDIO") return;
        selections[mood] = it.id;
        render();
      }};
      const head = document.createElement("div");
      head.className = "card-head";
      head.innerHTML = `<b>${{it.id}}</b><span class="tag">${{isSel ? "已选定" : "点击选定"}}</span>`;
      const audio = document.createElement("audio");
      audio.controls = true;
      audio.loop = true;
      audio.src = it.path;
      audio.onplay = () => pauseOthers(audio);
      card.appendChild(head);
      card.appendChild(audio);
      list.appendChild(card);
    }}
    block.appendChild(list);
    root.appendChild(block);
  }}
  applyVolume();
  document.getElementById("statusText").textContent = `已定稿 ${{Object.keys(selections).length}} / ${{Object.keys(GROUPS).length}} 个情绪槽`;
}}

document.getElementById("volSlider").oninput = applyVolume;
document.getElementById("exportBtn").onclick = () => {{
  const entries = Object.entries(selections).map(([mood, track_id]) => {{
    const found = (GROUPS[mood] || []).find(x => x.id === track_id);
    return {{ mood, track_id, filename: found ? found.filename : track_id + ".ogg" }};
  }});
  if (!entries.length) {{ alert("请至少选定一个情绪槽的曲目后再导出。"); return; }}
  const payload = {{
    schema_version: 1,
    human_confirmed: true,
    selections: entries,
    exported_at: new Date().toISOString()
  }};
  const blob = new Blob([JSON.stringify(payload, null, 2)], {{ type: "application/json" }});
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "bgm_selection.json";
  a.click();
}};
render();
</script>
</body>
</html>
"""
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(html, encoding="utf-8")
    return out
