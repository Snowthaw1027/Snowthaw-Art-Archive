"""Standalone offline HTML5 Voice Blind-Audition Matrix exporting voice_selection.json."""

from __future__ import annotations

import json
from pathlib import Path

from ..utils import read_json

AUDITION_HTML_TEMPLATE = """<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<title>VN Agent Studio · 语音多选盲听试音台</title>
<style>
  body { font-family: "Microsoft YaHei", system-ui, sans-serif; margin: 0; background: #12161d; color: #e6ecf5; }
  header { position: sticky; top: 0; background: #1c222e; padding: 14px 20px; border-bottom: 1px solid #303a4d; display: flex; gap: 14px; align-items: center; }
  h1 { font-size: 18px; margin: 0; }
  button.primary { background: #2f7d57; color: #fff; border: 1px solid #3f9c6f; border-radius: 6px; padding: 7px 14px; cursor: pointer; }
  main { padding: 18px 20px; }
  .role-card { background: #1a202c; border: 1px solid #2e3748; border-radius: 10px; padding: 14px; margin-bottom: 18px; }
  .role-title { font-size: 16px; color: #f2cf83; font-weight: bold; margin-bottom: 10px; }
  .slot-row { padding: 10px 0; border-top: 1px solid #2a3345; }
  .slot-label { font-size: 13px; color: #9ec5ff; margin-bottom: 8px; font-weight: bold; }
  .cands { display: flex; gap: 12px; flex-wrap: wrap; }
  .cand { background: #232b3b; border: 2px solid #35415a; border-radius: 8px; padding: 10px; min-width: 260px; }
  .cand.selected { border-color: #4cc38a; }
  audio { width: 240px; height: 34px; margin: 6px 0; }
  .note { font-size: 11px; color: #aeb8c9; }
</style>
</head>
<body>
<header>
  <h1>语音多选盲听试音台（角色 × 情绪槽位）</h1>
  <button id="exportBtn" class="primary">导出 voice_selection.json (human_confirmed)</button>
  <span id="stat" style="margin-left:auto;color:#9fd8b9;font-size:13px;">已定稿 0 槽位</span>
</header>
<main id="app"></main>
<script>
const MANIFEST = __MANIFEST_JSON__;
const chosen = {};

function render() {
  const app = document.getElementById("app");
  app.innerHTML = "";
  for (const role of MANIFEST.roles || []) {
    const rc = document.createElement("div");
    rc.className = "role-card";
    rc.innerHTML = `<div class="role-title">${role.display_name || role.role_id} (${role.provider || ""})</div>`;
    for (const slot of role.slots || []) {
      const sr = document.createElement("div");
      sr.className = "slot-row";
      sr.innerHTML = `<div class="slot-label">情绪槽：${slot.slot_id} · ${slot.label || ""}</div>`;
      const list = document.createElement("div");
      list.className = "cands";
      const key = `${role.role_id}::${slot.slot_id}`;
      for (const c of slot.candidates || []) {
        const card = document.createElement("div");
        card.className = "cand" + (chosen[key]?.candidate_id === c.id ? " selected" : "");
        card.innerHTML = `
          <div><label><input type="radio" name="${key}" ${chosen[key]?.candidate_id === c.id ? "checked" : ""}> <b>${c.label || c.id}</b></label></div>
          <audio controls src="${c.path}"></audio>
          <div class="note">${c.prompt_text || ""} (${c.duration_seconds || "?"}s)</div>
        `;
        card.querySelector("input").onchange = () => {
          chosen[key] = { role_id: role.role_id, slot_id: slot.slot_id, candidate_id: c.id, path: c.path };
          render();
        };
        list.appendChild(card);
      }
      sr.appendChild(list);
      rc.appendChild(sr);
    }
    app.appendChild(rc);
  }
  document.getElementById("stat").textContent = `已定稿 ${Object.keys(chosen).length} 槽位`;
}

document.getElementById("exportBtn").onclick = () => {
  const arr = Object.values(chosen);
  if (!arr.length) { alert("请至少试听并选定一个槽位。"); return; }
  const payload = {
    schema_version: 1,
    human_confirmed: true,
    selections: arr,
    exported_at: new Date().toISOString()
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "voice_selection.json";
  a.click();
};
render();
</script>
</body>
</html>
"""


def build_voice_audition_html(manifest_path: str | Path, out_html_path: str | Path) -> Path:
    data = read_json(manifest_path)
    out = Path(out_html_path).resolve()
    out.parent.mkdir(parents=True, exist_ok=True)
    html = AUDITION_HTML_TEMPLATE.replace("__MANIFEST_JSON__", json.dumps(data, ensure_ascii=False))
    out.write_text(html, encoding="utf-8")
    return out
