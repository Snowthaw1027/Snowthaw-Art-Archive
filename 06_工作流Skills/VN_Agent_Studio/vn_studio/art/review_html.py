"""Standalone offline HTML5 Image Review Studio exporting human_confirmed asset_selection.json."""

from __future__ import annotations

import json
from pathlib import Path

from ..utils import read_json

HTML_TEMPLATE = """<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<title>VN Agent Studio · 灰测选图审阅台</title>
<style>
  body { font-family: "Microsoft YaHei", system-ui, sans-serif; margin: 0; background: #141820; color: #e8edf5; }
  header { position: sticky; top: 0; z-index: 10; background: #1d2330; padding: 14px 20px; border-bottom: 1px solid #30394c; display: flex; gap: 12px; align-items: center; flex-wrap: wrap; }
  h1 { font-size: 18px; margin: 0 12px 0 0; }
  button, select { background: #2a3347; color: #eef2fa; border: 1px solid #44506a; border-radius: 6px; padding: 6px 12px; cursor: pointer; font-size: 13px; }
  button.primary { background: #2f7d57; border-color: #3f9c6f; }
  button.active { background: #4a6fa5; border-color: #6b93cc; }
  main { padding: 18px 20px; }
  .slot-block { margin-bottom: 24px; padding: 14px; background: #1a202c; border: 1px solid #2e3748; border-radius: 10px; }
  .slot-title { font-size: 15px; font-weight: bold; margin-bottom: 10px; color: #f2cf83; }
  .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); gap: 14px; }
  .card { background: #222938; border: 2px solid #354057; border-radius: 8px; overflow: hidden; cursor: pointer; transition: border-color .15s; }
  .card.selected { border-color: #4cc38a; box-shadow: 0 0 0 2px rgba(76,195,138,.35); }
  .thumb-wrap { position: relative; height: 220px; display: flex; align-items: center; justify-content: center; overflow: hidden; }
  .bg-checker { background: repeating-conic-gradient(#384152 0% 25%, #2a3140 0% 50%) 50% / 20px 20px; }
  .bg-light { background: #f4f6fa; }
  .bg-dark { background: #0b0d12; }
  .thumb-wrap img { max-width: 100%; max-height: 100%; object-fit: contain; }
  .zoom-btn { position: absolute; right: 8px; bottom: 8px; padding: 3px 8px; font-size: 11px; background: rgba(15,20,30,.82); border: 1px solid #596886; }
  .meta { padding: 8px 10px; font-size: 12px; color: #c8d2e2; }
  .badge { display: inline-block; padding: 2px 6px; border-radius: 4px; background: #334155; font-size: 11px; margin-right: 4px; }
  .status { margin-left: auto; font-size: 13px; color: #9fd8b9; }
  .lightbox { position: fixed; inset: 0; z-index: 100; background: rgba(6,10,16,.9); display: none; flex-direction: column; align-items: center; justify-content: center; padding: 20px; }
  .lightbox.open { display: flex; }
  .lightbox-stage { max-width: 94vw; max-height: 82vh; overflow: auto; border: 1px solid #44506a; border-radius: 8px; padding: 8px; }
  .lightbox-stage img { display: block; max-width: none; }
  .lightbox-bar { margin-top: 10px; display: flex; gap: 12px; align-items: center; font-size: 13px; color: #dbe4f2; }
</style>
</head>
<body>
<header>
  <h1>VN 灰测选图审阅台</h1>
  <select id="kindFilter">
    <option value="all">全部类型</option>
    <option value="character">角色立绘</option>
    <option value="bg">场景背景 BG</option>
    <option value="cg">事件 CG</option>
  </select>
  <button id="bgChecker" class="active">棋盘格底</button>
  <button id="bgLight">白底</button>
  <button id="bgDark">黑底</button>
  <button id="exportBtn" class="primary">导出 asset_selection.json (human_confirmed)</button>
  <span class="status" id="statusText">已选 0 个槽位</span>
</header>
<main id="container"></main>
<div id="lightbox" class="lightbox" onclick="if(event.target===this) closeLightbox()">
  <div id="lightboxStage" class="lightbox-stage bg-checker"><img id="lightboxImg" src="" alt=""></div>
  <div class="lightbox-bar">
    <span id="lightboxCaption"></span>
    <button onclick="closeLightbox()">关闭 (Esc)</button>
  </div>
</div>
<script>
const CATALOG = __CATALOG_JSON__;
const CATALOG_REL = __CATALOG_REL__;
let backdrop = "bg-checker";
const selections = {};

function openLightbox(src, caption) {
  const lb = document.getElementById("lightbox");
  const st = document.getElementById("lightboxStage");
  st.className = "lightbox-stage " + backdrop;
  document.getElementById("lightboxImg").src = src;
  document.getElementById("lightboxCaption").textContent = caption;
  lb.classList.add("open");
}

function closeLightbox() {
  document.getElementById("lightbox").classList.remove("open");
}

document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeLightbox(); });

function render() {
  const kind = document.getElementById("kindFilter").value;
  const groups = {};
  for (const c of CATALOG.candidates || []) {
    if (kind !== "all" && c.kind !== kind) continue;
    const key = `${c.kind}::${c.slot}`;
    (groups[key] = groups[key] || []).push(c);
  }
  const container = document.getElementById("container");
  container.innerHTML = "";
  for (const [key, items] of Object.entries(groups)) {
    const block = document.createElement("div");
    block.className = "slot-block";
    const title = document.createElement("div");
    title.className = "slot-title";
    title.textContent = `槽位：${items[0].slot} (${items[0].kind})`;
    block.appendChild(title);
    const grid = document.createElement("div");
    grid.className = "grid";
    for (const c of items) {
      const card = document.createElement("div");
      card.className = "card" + (selections[items[0].slot] === c.id ? " selected" : "");
      card.onclick = () => {
        selections[items[0].slot] = c.id;
        updateStatus();
        render();
      };
      const wrap = document.createElement("div");
      wrap.className = "thumb-wrap " + backdrop;
      const img = document.createElement("img");
      img.src = c.path;
      img.alt = c.label || c.id;
      img.ondblclick = (ev) => { ev.stopPropagation(); openLightbox(c.path, `${c.slot} · ${c.label || c.id} (${c.width || "?"}×${c.height || "?"})`); };
      const zbtn = document.createElement("button");
      zbtn.className = "zoom-btn";
      zbtn.textContent = "100% 检视";
      zbtn.onclick = (ev) => { ev.stopPropagation(); openLightbox(c.path, `${c.slot} · ${c.label || c.id} (${c.width || "?"}×${c.height || "?"})`); };
      wrap.appendChild(img);
      wrap.appendChild(zbtn);
      const meta = document.createElement("div");
      meta.className = "meta";
      meta.innerHTML = `<div><span class="badge">${c.status}</span><b>${c.label || c.id}</b></div><div>${c.width || "?"}×${c.height || "?"} · ${(c.review && c.review.summary) || ""}</div>`;
      card.appendChild(wrap);
      card.appendChild(meta);
      grid.appendChild(card);
    }
    block.appendChild(grid);
    container.appendChild(block);
  }
  updateStatus();
}

function updateStatus() {
  document.getElementById("statusText").textContent = `已选 ${Object.keys(selections).length} 个槽位`;
}

function setBackdrop(cls, btnId) {
  backdrop = cls;
  ["bgChecker", "bgLight", "bgDark"].forEach(id => document.getElementById(id).classList.remove("active"));
  document.getElementById(btnId).classList.add("active");
  render();
}

document.getElementById("kindFilter").onchange = render;
document.getElementById("bgChecker").onclick = () => setBackdrop("bg-checker", "bgChecker");
document.getElementById("bgLight").onclick = () => setBackdrop("bg-light", "bgLight");
document.getElementById("bgDark").onclick = () => setBackdrop("bg-dark", "bgDark");
document.getElementById("exportBtn").onclick = () => {
  const entries = Object.entries(selections).map(([slot, candidate_id]) => ({ slot, candidate_id }));
  if (!entries.length) { alert("请至少选择一个槽位后再导出。"); return; }
  const payload = {
    schema_version: 1,
    human_confirmed: true,
    catalog: CATALOG_REL,
    selections: entries,
    exported_at: new Date().toISOString()
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "asset_selection.json";
  a.click();
};
render();
</script>
</body>
</html>
"""


def build_image_review_html(catalog_path: str | Path, out_html_path: str | Path) -> Path:
    cat_p = Path(catalog_path).resolve()
    out_p = Path(out_html_path).resolve()
    catalog = read_json(cat_p)
    try:
        rel_cat = cat_p.relative_to(out_p.parent).as_posix()
    except ValueError:
        rel_cat = cat_p.name

    html = (
        HTML_TEMPLATE
        .replace("__CATALOG_JSON__", json.dumps(catalog, ensure_ascii=False))
        .replace("__CATALOG_REL__", json.dumps(rel_cat, ensure_ascii=False))
    )
    out_p.parent.mkdir(parents=True, exist_ok=True)
    out_p.write_text(html, encoding="utf-8")
    return out_p
