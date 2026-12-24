"""EPUB/TXT/MD ingestion with clean Japanese ruby (<rt>/<rp>) stripping and immutable PIDs."""

from __future__ import annotations

import posixpath
import re
import xml.etree.ElementTree as ET
import zipfile
from pathlib import Path
from typing import Any

from bs4 import BeautifulSoup

from ..utils import local_now_iso, write_json

DIALOGUE_RE = re.compile(r"^[「『\"“].+")
CHAPTER_HEADING_RE = re.compile(r"^(?:#{1,3}\s+|第[一二三四五六七八九十百千万0-9]+[章話节節]|序章|終章|终章|プロローグ|エピローグ)")


def _strip_ruby_and_extract_lines(html_bytes: bytes) -> tuple[str, list[str]]:
    soup = BeautifulSoup(html_bytes, "html.parser")
    # Strip Japanese ruby furigana annotations so words never break mid-token
    for tag in soup.find_all(["rt", "rp"]):
        tag.decompose()
    for tag in soup.find_all(["script", "style"]):
        tag.decompose()

    title = ""
    heading = soup.find(["h1", "h2", "h3", "title"])
    if heading:
        title = re.sub(r"\s+", " ", heading.get_text()).strip()

    body = soup.body or soup
    lines: list[str] = []
    for block in body.find_all(["p", "h1", "h2", "h3", "h4", "li"]):
        txt = block.get_text("", strip=False)
        txt = txt.replace("\u3000", " ").replace("\r\n", "\n").replace("\r", "\n")
        txt = re.sub(r"[ \t]+", " ", txt).strip()
        if not txt:
            continue
        lines.append(txt)

    if not lines:
        raw = body.get_text("\n", strip=True)
        lines = [re.sub(r"[ \t]+", " ", ln).strip() for ln in raw.splitlines() if ln.strip()]

    return title, lines


def _read_epub_chapters(epub_path: Path) -> list[tuple[str, list[str]]]:
    chapters: list[tuple[str, list[str]]] = []
    with zipfile.ZipFile(epub_path, "r") as zf:
        names = set(zf.namelist())
        if "META-INF/container.xml" not in names:
            raise ValueError(f"Invalid EPUB (missing META-INF/container.xml): {epub_path}")
        container_xml = ET.fromstring(zf.read("META-INF/container.xml"))
        rootfile = None
        for elem in container_xml.iter():
            if elem.tag.endswith("rootfile"):
                rootfile = elem.attrib.get("full-path")
                if rootfile:
                    break
        if not rootfile or rootfile not in names:
            raise ValueError(f"Invalid EPUB (OPF rootfile not found): {rootfile}")

        opf_dir = posixpath.dirname(rootfile)
        opf_xml = ET.fromstring(zf.read(rootfile))
        manifest: dict[str, tuple[str, str]] = {}
        spine_ids: list[str] = []

        for elem in opf_xml.iter():
            tag = elem.tag.split("}")[-1]
            if tag == "item":
                iid = elem.attrib.get("id", "")
                href = elem.attrib.get("href", "")
                mtype = elem.attrib.get("media-type", "")
                if iid and href:
                    manifest[iid] = (href, mtype)
            elif tag == "itemref":
                idref = elem.attrib.get("idref", "")
                if idref:
                    spine_ids.append(idref)

        for idref in spine_ids:
            if idref not in manifest:
                continue
            href, mtype = manifest[idref]
            if "html" not in mtype and not href.lower().endswith((".xhtml", ".html", ".htm")):
                continue
            member = posixpath.normpath(posixpath.join(opf_dir, href)) if opf_dir else href
            if member not in names:
                continue
            title, lines = _strip_ruby_and_extract_lines(zf.read(member))
            if lines:
                chapters.append((title or Path(href).stem, lines))
    return chapters


def _read_plain_text_chapters(path: Path) -> list[tuple[str, list[str]]]:
    text = path.read_text(encoding="utf-8-sig")
    chapters: list[tuple[str, list[str]]] = []
    cur_title = path.stem
    cur_lines: list[str] = []
    for raw in text.splitlines():
        line = raw.strip()
        if not line:
            continue
        if CHAPTER_HEADING_RE.match(line) and cur_lines:
            chapters.append((cur_title, cur_lines))
            cur_title = re.sub(r"^#{1,3}\s+", "", line).strip()
            cur_lines = []
        elif CHAPTER_HEADING_RE.match(line) and not cur_lines:
            cur_title = re.sub(r"^#{1,3}\s+", "", line).strip()
        else:
            cur_lines.append(line)
    if cur_lines:
        chapters.append((cur_title, cur_lines))
    return chapters


def ingest_story(input_path: str | Path, out_path: str | Path, volume: str = "V01", project_id: str = "project") -> dict[str, Any]:
    src = Path(input_path).resolve()
    if not src.is_file():
        raise FileNotFoundError(f"Story source not found: {src}")

    ext = src.suffix.lower()
    if ext == ".epub":
        raw_chapters = _read_epub_chapters(src)
    elif ext in (".txt", ".md"):
        raw_chapters = _read_plain_text_chapters(src)
    else:
        raise ValueError(f"Unsupported story format: {ext} (expected .epub, .txt, .md)")

    chapters: list[dict[str, Any]] = []
    segments: list[dict[str, Any]] = []

    for ch_idx, (title, lines) in enumerate(raw_chapters, start=1):
        ch_id = f"CH{ch_idx:02d}"
        chapters.append({"chapter_id": ch_id, "title": title, "line_count": len(lines)})
        for p_idx, line in enumerate(lines, start=1):
            pid = f"{volume}-{ch_id}-P{p_idx:04d}"
            is_dialogue = bool(DIALOGUE_RE.match(line))
            segments.append({
                "pid": pid,
                "chapter_id": ch_id,
                "speaker": "UNASSIGNED" if is_dialogue else "旁白",
                "speaker_actor": "narrator" if not is_dialogue else "",
                "cn_text": "",
                "jp_text": line,
                "is_dialogue": is_dialogue,
                "is_monologue": False,
                "emotion_slot": "neutral",
                "sprite_variant": "",
                "present_cast": [],
                "location": "",
                "time_of_day": "unknown",
                "bg_id": None,
                "cg_id": None,
                "bgm_mood": None,
                "ambient": None,
                "sfx_cue": None,
                "motion": None,
                "pacing_flag": None,
                "delete_candidate": False,
                "needs_revoice": False,
                "notes": "",
            })

    payload = {
        "schema_version": "1.0.0",
        "project_id": project_id,
        "volume": volume,
        "revision": "raw_ingest_v1",
        "source_file": str(src),
        "ingested_at": local_now_iso(),
        "chapters": chapters,
        "segments": segments,
    }
    write_json(out_path, payload)
    return {
        "out": str(out_path),
        "chapter_count": len(chapters),
        "segment_count": len(segments),
        "dialogue_count": sum(1 for s in segments if s["is_dialogue"]),
        "narration_count": sum(1 for s in segments if not s["is_dialogue"]),
    }
