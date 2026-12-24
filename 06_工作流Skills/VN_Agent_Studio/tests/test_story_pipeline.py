"""Tests for Stage 1 story ingest (ruby stripping), pacing/continuity audit, and web patch roundtrip."""

from __future__ import annotations

import json
import tempfile
import unittest
import zipfile
from pathlib import Path

from vn_studio.story.epub_ingest import ingest_story
from vn_studio.story.pacing_audit import audit_master_script
from vn_studio.story.web_pack import export_web_pack, import_web_patch


class TestStoryPipeline(unittest.TestCase):
    def test_epub_ruby_strip_and_web_roundtrip(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            td = Path(tmp)
            epub = td / "sample.epub"
            xhtml = """<?xml version="1.0" encoding="utf-8"?>
<html xmlns="http://www.w3.org/1999/xhtml"><head><title>序章</title></head><body>
<h1>序章</h1>
<p><ruby><rb>翠瞳</rb><rt>すいどう</rt><rp>(</rp><rp>)</rp></ruby>の少女が笑った。</p>
<p>「こんにちは！」</p>
</body></html>"""
            opf = """<package xmlns="http://www.idpf.org/2007/opf" version="3.0">
<manifest><item id="c1" href="c1.xhtml" media-type="application/xhtml+xml"/></manifest>
<spine><itemref idref="c1"/></spine></package>"""
            container = """<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
<rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>"""
            with zipfile.ZipFile(epub, "w") as zf:
                zf.writestr("META-INF/container.xml", container)
                zf.writestr("OEBPS/content.opf", opf)
                zf.writestr("OEBPS/c1.xhtml", xhtml)

            raw_out = td / "raw.json"
            rep = ingest_story(epub, raw_out, volume="V01")
            self.assertEqual(rep["chapter_count"], 1)
            raw_data = json.loads(raw_out.read_text(encoding="utf-8"))
            joined_jp = " ".join(s["jp_text"] for s in raw_data["segments"])
            self.assertIn("翠瞳の少女", joined_jp)
            self.assertNotIn("すいどう", joined_jp)

            # Export web pack & import patch: CN-only edit vs JP edit
            pack_dir = td / "packs"
            pack_rep = export_web_pack(raw_out, pack_dir, batch_size=10)
            self.assertEqual(pack_rep["batch_count"], 1)

            patch_path = td / "patch.json"
            patch_path.write_text(json.dumps({
                "patches": [
                    {"pid": "V01-CH01-P0002", "cn_text": "翠瞳少女微笑着。", "jp_text": "翠瞳の少女が笑った。"},
                    {"pid": "V01-CH01-P0003", "speaker": "露娜", "speaker_actor": "luna", "cn_text": "「你好呀！」", "jp_text": "「やあ、こんにちは！」"},
                ]
            }, ensure_ascii=False), encoding="utf-8")

            # Must refuse overwriting raw baseline in place
            with self.assertRaises(ValueError):
                import_web_patch(raw_out, patch_path, raw_out)

            patched_out = td / "patched_v2.json"
            imp_rep = import_web_patch(raw_out, patch_path, patched_out)
            self.assertEqual(imp_rep["applied_count"], 2)
            self.assertEqual(imp_rep["cn_only_no_revoice"], 1)
            self.assertEqual(imp_rep["revoice_flagged"], 1)

            segs = {s["pid"]: s for s in json.loads(patched_out.read_text(encoding="utf-8"))["segments"]}
            self.assertFalse(segs["V01-CH01-P0002"]["needs_revoice"])
            self.assertTrue(segs["V01-CH01-P0003"]["needs_revoice"])

    def test_pacing_continuity_and_glossary_audit(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            td = Path(tmp)
            segs = [
                {"pid": f"V01-CH01-P{i:04d}", "chapter_id": "CH01", "speaker": "旁白", "speaker_actor": "narrator", "cn_text": f"旁白第{i}句", "jp_text": ""}
                for i in range(1, 7)
            ]
            # Add absent-speaker continuity error + forbidden glossary term
            segs.append({
                "pid": "V01-CH01-P0007",
                "chapter_id": "CH01",
                "speaker": "索拉",
                "speaker_actor": "sora",
                "cn_text": "旧译名ヒュドラ出现啦！",
                "jp_text": "",
                "is_dialogue": True,
                "present_cast": ["luna"],
                "location": "森林",
                "time_of_day": "day",
            })
            script_path = td / "script.json"
            script_path.write_text(json.dumps({"chapters": [{"chapter_id": "CH01", "title": "Ch1"}], "segments": segs}, ensure_ascii=False), encoding="utf-8")
            glossary_path = td / "glossary.json"
            glossary_path.write_text(json.dumps({"forbidden_terms": {"ヒュドラ": "ヒドラ"}}, ensure_ascii=False), encoding="utf-8")

            rep = audit_master_script(script_path, td / "audit", glossary_path=glossary_path, max_narration_run=5)
            cats = rep["summary"]["by_category"]
            self.assertEqual(cats.get("pacing_narration_run"), 1)
            self.assertEqual(cats.get("continuity_absent_speaker"), 1)
            self.assertEqual(cats.get("glossary_drift"), 1)
            self.assertTrue((td / "audit" / "pacing_audit_report.md").is_file())


if __name__ == "__main__":
    unittest.main()
