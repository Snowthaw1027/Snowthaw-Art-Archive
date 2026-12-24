"""Tests for prompt compiler guards, concurrent prefix-cached mock HTTP image runner, QC, and review HTML."""

from __future__ import annotations

import base64
import json
import os
import tempfile
import threading
import unittest
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from io import BytesIO
from pathlib import Path

from PIL import Image

from vn_studio.art.batch_image_gen import run_batch_jobs
from vn_studio.art.image_qc import run_image_qc
from vn_studio.art.prompt_compiler import compile_manifest_to_jobs
from vn_studio.art.review_html import build_image_review_html
from vn_studio.utils import STUDIO_ROOT, sha256_file

DEFAULT_STYLE = STUDIO_ROOT / "config" / "style_presets" / "anime_vn_default.yaml"


def _png_bytes(size=(64, 64), mode="RGBA", color=(80, 140, 200, 255)) -> bytes:
    im = Image.new(mode, size, color)
    buf = BytesIO()
    im.save(buf, format="PNG")
    return buf.getvalue()


class TestArtBatchAndQC(unittest.TestCase):
    def test_prompt_compiler_guards_and_grouping(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            td = Path(tmp)
            # 1. Forbidden CG ref combo must raise ValueError
            bad_manifest = td / "bad.json"
            bad_manifest.write_text(json.dumps({
                "cgs": [{
                    "id": "cg_bad", "slot": "cg_bad", "scene_description": "test",
                    "refs": [
                        {"path": "char.png", "category": "角色母图"},
                        {"path": "cafe.png", "category": "背景画风参考"},
                    ],
                    "output_path": str(td / "cg_bad.png"),
                }]
            }, ensure_ascii=False), encoding="utf-8")
            with self.assertRaises(ValueError):
                compile_manifest_to_jobs(DEFAULT_STYLE, bad_manifest, td / "out_bad.json")

            # 2. High-risk words warning + >10 BG auto-grouping + Tier-1 A/B pilot
            bgs = [
                {"id": f"bg_{i:02d}", "slot": f"bg_{i:02d}", "theme_group": "forest", "scene_description": f"scene {i}", "output_path": str(td / f"bg_{i:02d}.png")}
                for i in range(12)
            ]
            bgs.append({
                "id": "bg_01_dusk", "slot": "bg_01_dusk", "theme_group": "forest",
                "chain_from": "bg_01", "time_and_mood_delta": "warm dusk",
                "output_path": str(td / "bg_01_dusk.png"),
            })
            manifest = td / "good.json"
            manifest.write_text(json.dumps({
                "sprites": [{
                    "id": "sp_hero", "slot": "hero_neutral", "character": "hero",
                    "tier": "tier1_protagonist", "pose_and_expression": "立正微笑，吐魂状",
                    "output_path": str(td / "hero.png"),
                }],
                "backgrounds": bgs,
                "cgs": [],
            }, ensure_ascii=False), encoding="utf-8")
            out_jobs = td / "jobs.json"
            rep = compile_manifest_to_jobs(DEFAULT_STYLE, manifest, out_jobs, pilot_ab=True)
            # 2 A/B variants + 13 BGs
            self.assertEqual(len(rep["jobs"]), 15)
            bg_groups = {j["group_key"] for j in rep["jobs"] if j["kind"] == "bg"}
            self.assertEqual(len(bg_groups), 2)
            self.assertTrue(any("吐魂" in w for w in rep["warnings"]))
            self.assertTrue(any("立正" in w for w in rep["warnings"]))

    def test_concurrent_prefix_cache_mock_server_and_retry(self) -> None:
        recorded_requests: list[dict] = []
        lock = threading.Lock()
        first_call_flag = {"done": False, "seq": 0, "retried_429": False}
        sample_b64 = base64.b64encode(_png_bytes((64, 64), "RGB", (60, 120, 180))).decode("ascii")

        class MockHandler(BaseHTTPRequestHandler):
            def do_POST(self):
                length = int(self.headers.get("Content-Length", "0"))
                payload = json.loads(self.rfile.read(length).decode("utf-8"))
                with lock:
                    first_call_flag["seq"] += 1
                    seq = first_call_flag["seq"]
                    # Inject one transient 429 on 2nd request to verify retry backoff
                    if seq == 2 and not first_call_flag["retried_429"]:
                        first_call_flag["retried_429"] = True
                        self.send_response(429)
                        self.end_headers()
                        self.wfile.write(b'{"error":{"message":"rate limited"}}')
                        return
                    rid = f"resp_{seq:03d}"
                    recorded_requests.append({"seq": seq, "rid": rid, "payload": payload})
                    if seq == 1:
                        first_call_flag["done"] = True

                resp_obj = {
                    "id": rid,
                    "output": [{"type": "image_generation_call", "result": sample_b64}],
                    "usage": {"input_tokens": 1000, "output_tokens": 200, "input_tokens_details": {"cached_tokens": 0 if seq == 1 else 800}},
                }
                raw = json.dumps(resp_obj).encode("utf-8")
                self.send_response(200)
                self.send_header("Content-Type", "application/json")
                self.send_header("Content-Length", str(len(raw)))
                self.end_headers()
                self.wfile.write(raw)

            def log_message(self, format, *args):
                return

        server = ThreadingHTTPServer(("127.0.0.1", 0), MockHandler)
        port = server.server_address[1]
        th = threading.Thread(target=server.serve_forever, daemon=True)
        th.start()
        try:
            with tempfile.TemporaryDirectory() as tmp:
                td = Path(tmp)
                ref_png = td / "ref.png"
                ref_png.write_bytes(_png_bytes((32, 32), "RGBA", (100, 100, 200, 255)))
                jobs_path = td / "jobs.json"
                jobs = [
                    {
                        "job_id": f"cg_{i}", "kind": "cg", "slot": f"cg_{i}", "group_key": "cg::g1",
                        "shared_spec": "FIXED_SPEC", "scene_prompt": f"scene {i}",
                        "size": "1536x864", "background": "opaque", "quality": "high",
                        "refs": [{"path": str(ref_png), "category": "角色母图"}],
                        "chain_from": None, "output_path": str(td / f"out_{i}.png"),
                    }
                    for i in range(1, 4)
                ]
                jobs_path.write_text(json.dumps({
                    "schema_version": "1.0.0", "project_id": "mock", "style_preset": "anime_vn_default",
                    "api_mode": "responses", "main_model": "gpt-6-luna", "image_model": "gpt-image-2.5-sunburst",
                    "jobs": jobs,
                }, ensure_ascii=False), encoding="utf-8")

                old_key = os.environ.get("OPENAI_API_KEY")
                os.environ["OPENAI_API_KEY"] = "test-mock-key"
                try:
                    wdir = td / "work"
                    res1 = run_batch_jobs(
                        jobs_path, wdir, base_url=f"http://127.0.0.1:{port}/v1",
                        max_workers=2, max_retries=2, base_backoff_s=0.05, skip_existing=True,
                    )
                    self.assertEqual(res1["failed"], 0)
                    self.assertEqual(res1["succeeded"], 3)
                    self.assertTrue(first_call_flag["retried_429"])
                    self.assertEqual(len(recorded_requests), 3)

                    # Warm-up request must have explicit prompt_cache_breakpoint & no comparison_response_id
                    first_req = recorded_requests[0]["payload"]
                    ref_msg_content = first_req["input"][1]["content"]
                    self.assertIn("prompt_cache_breakpoint", ref_msg_content[-1])
                    self.assertNotIn("comparison_response_id", first_req["prompt_cache_options"])

                    # Subsequent concurrent requests MUST carry baseline comparison_response_id == resp_001
                    for rec in recorded_requests[1:]:
                        self.assertEqual(rec["payload"]["prompt_cache_options"].get("comparison_response_id"), "resp_001")

                    # Usage log written
                    log_lines = (wdir / "logs" / "usage.jsonl").read_text(encoding="utf-8").splitlines()
                    self.assertEqual(len(log_lines), 3)

                    # Second run removing output files hits local SHA256 cache (0 extra HTTP calls)
                    for i in range(1, 4):
                        (td / f"out_{i}.png").unlink()
                    res2 = run_batch_jobs(
                        jobs_path, wdir, base_url=f"http://127.0.0.1:{port}/v1",
                        max_workers=2, skip_existing=False,
                    )
                    self.assertEqual(res2["local_cache_hits"], 3)
                    self.assertEqual(len(recorded_requests), 3)
                finally:
                    if old_key is None:
                        os.environ.pop("OPENAI_API_KEY", None)
                    else:
                        os.environ["OPENAI_API_KEY"] = old_key
        finally:
            server.shutdown()
            server.server_close()

    def test_image_qc_stop_loss_and_review_html(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            td = Path(tmp)
            # Valid transparent sprite with slight gradient so rgb_std > 1.5
            valid_sp = td / "valid_sp.png"
            im = Image.new("RGBA", (100, 150), (0, 0, 0, 0))
            im.paste(Image.new("RGBA", (40, 80), (60, 180, 120, 255)), (30, 30))
            im.paste(Image.new("RGBA", (20, 30), (220, 120, 80, 255)), (40, 40))
            im.save(valid_sp)

            # Invalid opaque sprite -> should auto_retry twice, then route to manual_fix_queue
            bad_sp = td / "bad_sp.png"
            im_bad = Image.new("RGBA", (100, 150), (200, 200, 200, 255))
            im_bad.paste(Image.new("RGBA", (40, 40), (30, 60, 90, 255)), (20, 20))
            im_bad.save(bad_sp)

            jobs_path = td / "jobs.json"
            jobs_path.write_text(json.dumps({
                "jobs": [
                    {"job_id": "ok1", "kind": "sprite", "slot": "ok_neutral", "size": "1024x1536", "output_path": str(valid_sp)},
                    {"job_id": "bad1", "kind": "sprite", "slot": "bad_neutral", "size": "1024x1536", "output_path": str(bad_sp)},
                ]
            }), encoding="utf-8")

            mq = td / "manual_fix"
            state_f = td / "retry_state.json"
            r1 = run_image_qc(jobs_path, td / "qc1.json", mq, state_file=state_f, max_retries=2)
            self.assertEqual(r1["summary"]["auto_retry"], 1)
            r2 = run_image_qc(jobs_path, td / "qc2.json", mq, state_file=state_f, max_retries=2)
            self.assertEqual(r2["summary"]["auto_retry"], 1)
            r3 = run_image_qc(jobs_path, td / "qc3.json", mq, state_file=state_f, max_retries=2)
            self.assertEqual(r3["summary"]["manual_fix"], 1)
            self.assertTrue((mq / "bad1_issue.json").is_file())

            cat = td / "catalog.json"
            cat.write_text(json.dumps({
                "schema_version": 1,
                "candidates": [{"id": "c1", "kind": "character", "slot": "ok_neutral", "path": valid_sp.name, "sha256": sha256_file(valid_sp), "width": 100, "height": 150, "status": "ok"}],
            }), encoding="utf-8")
            html_out = build_image_review_html(cat, td / "review.html")
            self.assertIn("human_confirmed", html_out.read_text(encoding="utf-8"))


if __name__ == "__main__":
    unittest.main()
