"""Tests for pure-SciPy 2.5D hair deduplication and pale-subject interior pinhole repair."""

from __future__ import annotations

import json
import tempfile
import unittest
from pathlib import Path

import numpy as np
from PIL import Image

from vn_studio.dynamic25d.hair_and_layer_qc import (
    audit_layer_directory,
    deduplicate_hair_layers,
    repair_interior_pinholes,
)


class TestDynamic25DQC(unittest.TestCase):
    def test_hair_deduplication_and_pinhole_repair(self) -> None:
        h, w = 400, 400
        # Create synthetic hair layers with massive intentional crown overlap
        bangs = np.zeros((h, w, 4), dtype=np.uint8)
        bangs[40:180, 110:290] = (120, 140, 220, 255)

        head = np.zeros((h, w, 4), dtype=np.uint8)
        head[90:240, 135:265] = (245, 225, 215, 255)

        side_l = np.zeros((h, w, 4), dtype=np.uint8)
        side_l[40:300, 80:200] = (115, 135, 215, 255)  # overlaps crown with bangs!

        side_r = np.zeros((h, w, 4), dtype=np.uint8)
        side_r[40:300, 200:320] = (115, 135, 215, 255)  # overlaps crown with bangs!

        back = np.zeros((h, w, 4), dtype=np.uint8)
        back[35:360, 70:330] = (95, 115, 195, 255)  # overlaps entire crown & face!

        # Inject enclosed interior semi-transparent pinholes into pale hair/draft layer
        pale = np.zeros((h, w, 4), dtype=np.uint8)
        pale[100:240, 100:240] = (240, 240, 242, 255)
        pale[150:175, 150:175, 3] = 185  # interior pinhole!
        fixed_pale, fixed_cnt = repair_interior_pinholes(pale)
        self.assertEqual(fixed_cnt, 25 * 25)
        self.assertTrue((fixed_pale[150:175, 150:175, 3] == 255).all())

        with tempfile.TemporaryDirectory() as tmp:
            td = Path(tmp)
            diag_png = td / "hair_overlap.png"
            layers = {
                "hair_back.png": back.copy(),
                "hair_side_left.png": side_l.copy(),
                "hair_side_right.png": side_r.copy(),
                "hair_bangs.png": bangs.copy(),
                "head_open.png": head.copy(),
            }
            rep = deduplicate_hair_layers(
                layers, "hair_back.png", "hair_side_left.png", "hair_side_right.png",
                "hair_bangs.png", "head_open.png", diagnostic_out_path=diag_png,
            )
            before_total = sum(rep["before_top_overlap_px"].values())
            after_total = sum(rep["after_top_overlap_px"].values())
            before_crown = sum(rep["before_crown_overlap_px"].values())
            after_crown = sum(rep["after_crown_overlap_px"].values())
            self.assertGreater(before_total, 20000)
            self.assertLess(after_total, before_total * 0.60)
            self.assertLess(after_crown, before_crown * 0.35)
            self.assertTrue(diag_png.is_file())

            # Also verify directory audit CLI helper end-to-end
            raw_dir = td / "raw"
            raw_dir.mkdir()
            for fname, arr in [
                ("hair_back.png", back),
                ("hair_side_left.png", side_l),
                ("hair_side_right.png", side_r),
                ("hair_bangs.png", bangs),
                ("head_open.png", head),
                ("pale_draft.png", pale),
            ]:
                Image.fromarray(arr, mode="RGBA").save(raw_dir / fname)
            spec = td / "hair_spec.json"
            spec.write_text(json.dumps({
                "hair_back": "hair_back.png",
                "hair_side_left": "hair_side_left.png",
                "hair_side_right": "hair_side_right.png",
                "hair_bangs": "hair_bangs.png",
                "head_open": "head_open.png",
                "pinhole_layers": ["pale_draft.png"],
            }), encoding="utf-8")
            aud = audit_layer_directory(raw_dir, hair_spec_path=spec, out_dir=td / "cleaned")
            self.assertEqual(aud["layer_count"], 6)
            self.assertEqual(aud["pinhole_fixes"]["pale_draft.png"], 625)
            self.assertTrue((td / "cleaned" / "qc_25d_report.json").is_file())


if __name__ == "__main__":
    unittest.main()
