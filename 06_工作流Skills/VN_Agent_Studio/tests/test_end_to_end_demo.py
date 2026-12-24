"""Full zero-API end-to-end smoke test including REAL Ren'Py 8.5.3 lint and all release gates."""

from __future__ import annotations

import tempfile
import unittest
from pathlib import Path

from vn_studio.demo import run_mini_vn_demo


class TestEndToEndDemo(unittest.TestCase):
    def test_mini_vn_demo_passes_all_gates_including_renpy_lint(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            out = Path(tmp) / "demo_build"
            rep = run_mini_vn_demo(out)
            self.assertTrue(rep["all_passed"], msg=str(rep["gates"]))
            self.assertTrue(rep["gates"]["renpy_lint"]["passed"], msg=str(rep["gates"]["renpy_lint"]))
            self.assertTrue(rep["gates"]["visual_assets"]["passed"])
            self.assertTrue(rep["gates"]["voice_coverage"]["passed"])
            self.assertTrue(rep["gates"]["voice_lock"]["ok"])
            for k in ("image_review", "voice_audition", "bgm_audition"):
                self.assertTrue(Path(rep["html_tools"][k]).is_file())


if __name__ == "__main__":
    unittest.main()
