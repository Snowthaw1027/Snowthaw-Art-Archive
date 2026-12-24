"""Tests for voice prep, Fail-Fast locking, mock_tone, FFmpeg OGG/lip-sync, audition HTML, and BGM pipeline."""

from __future__ import annotations

import base64
import json
import tempfile
import unittest
import wave
from pathlib import Path

import numpy as np

from vn_studio.bgm.bgm_pipeline import build_bgm_audition_html, plan_bgm_from_script, postprocess_bgm_directory
from vn_studio.utils import sha256_file
from vn_studio.voice.audio_post import postprocess_voice_directory
from vn_studio.voice.audition_html import build_voice_audition_html
from vn_studio.voice.providers.base import SynthesisRequest
from vn_studio.voice.providers.gemini_tts import GeminiTTSProvider
from vn_studio.voice.providers.gpt_sovits_local import GPTSoVITSLocalProvider
from vn_studio.voice.providers.irodori_local import IrodoriLocalProvider
from vn_studio.voice.providers.mock_tone import MockToneProvider
from vn_studio.voice.text_prep import nonverbal_reason, text_chunks
from vn_studio.voice.voice_lock import strict_route_speaker, verify_voice_lock


class TestVoiceAndBGM(unittest.TestCase):
    def test_text_prep_filters_nonverbal(self) -> None:
        self.assertIsNotNone(nonverbal_reason("……ッ"))
        self.assertIsNotNone(nonverbal_reason("「……！」"))
        self.assertIsNone(nonverbal_reason("「おはようございます！」"))
        chunks = text_chunks("「今日 も いい 天気 ですね。」", limit=20)
        self.assertTrue(len(chunks) >= 1)
        self.assertNotIn("今日 も", chunks[0])

    def test_voice_lock_fail_fast_and_postprocess(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            td = Path(tmp)
            mock = MockToneProvider()
            ref_wav = td / "refs" / "luna" / "neutral.wav"
            res = mock.synthesize(SynthesisRequest(
                pid="REF", role_id="luna", slot_id="neutral",
                text="こんにちは、いい天気ですね。", language="ja", out_wav_path=ref_wav,
            ))
            self.assertTrue(res.ok)

            lock_path = td / "voice_cast_lock.json"
            lock_data = {
                "schema_version": "2.0.0",
                "lock_date": "2026-12-23",
                "project": "test",
                "default_provider": "mock_tone",
                "roles": {
                    "luna": {
                        "role_id": "luna",
                        "display_name": "露娜",
                        "provider": "mock_tone",
                        "aliases": ["露娜"],
                        "inference_params": {"speed_factor": 1.0},
                        "slots": [{
                            "slot_id": "neutral",
                            "status": "PASS",
                            "golden_ref_file": "refs/luna/neutral.wav",
                            "sha256": sha256_file(ref_wav),
                            "duration_seconds": res.duration_seconds,
                            "prompt_text": "こんにちは、いい天気ですね。",
                            "prompt_lang": "ja",
                        }],
                    }
                },
            }
            lock_path.write_text(json.dumps(lock_data, ensure_ascii=False), encoding="utf-8")

            vrep = verify_voice_lock(lock_path)
            self.assertTrue(vrep["ok"], msg=str(vrep))
            self.assertTrue(vrep["fail_fast_routing_ok"])
            with self.assertRaises(ValueError):
                strict_route_speaker("", lock_data["roles"])
            with self.assertRaises(KeyError):
                strict_route_speaker("未知魔王", lock_data["roles"])

            # Audio post-processing: loudness normalization, OGG conversion & 25fps lip-sync JSON
            wav_dir = td / "wavs"
            wav_dir.mkdir()
            (wav_dir / "V01-CH01-P0001.wav").write_bytes(ref_wav.read_bytes())
            post = postprocess_voice_directory(wav_dir, td / "ogg", td / "dialogue_voice_levels.json", fps=25)
            self.assertEqual(post["processed"], 1)
            self.assertTrue((td / "ogg" / "V01-CH01-P0001.ogg").is_file())
            ls = json.loads((td / "dialogue_voice_levels.json").read_text(encoding="utf-8"))
            self.assertEqual(ls["fps"], 25)
            ext, b64 = ls["lines"]["V01-CH01-P0001"]
            self.assertEqual(ext, ".ogg")
            raw_levels = base64.b64decode(b64)
            self.assertGreater(len(raw_levels), 10)
            self.assertGreater(max(raw_levels), 100)

            aud_manifest = td / "aud.json"
            aud_manifest.write_text(json.dumps({"roles": []}), encoding="utf-8")
            aud_html = build_voice_audition_html(aud_manifest, td / "audition.html")
            self.assertIn("voice_selection.json", aud_html.read_text(encoding="utf-8"))

    def test_provider_payload_builders(self) -> None:
        req = SynthesisRequest(
            pid="P1", role_id="hero", slot_id="neutral",
            text="テスト台詞", language="ja", out_wav_path=Path("dummy.wav"),
            style_prompt="calm warm", inference_params={"top_k": 15, "top_p": 0.85, "text_split_method": "cut5"},
        )
        iro = IrodoriLocalProvider("http://127.0.0.1:8000")
        self.assertEqual(iro.build_payload(req)["style_prompt"], "calm warm")
        gsv = GPTSoVITSLocalProvider("http://127.0.0.1:9880")
        self.assertEqual(gsv.build_payload(req)["top_k"], 15)
        self.assertEqual(gsv.build_payload(req)["text_split_method"], "cut5")
        gem = GeminiTTSProvider()
        self.assertIn("speechConfig", gem.build_request_body(req)["generationConfig"])

    def test_bgm_plan_and_loudnorm_ogg(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            td = Path(tmp)
            script = td / "script.json"
            script.write_text(json.dumps({
                "segments": [
                    {"pid": "V01-CH01-P0001", "bgm_mood": "forest"},
                    {"pid": "V01-CH01-P0002", "bgm_mood": "tension"},
                ]
            }), encoding="utf-8")
            plan = plan_bgm_from_script(script, td / "bgm_briefs", variants_per_mood=2)
            self.assertEqual(plan["summary"]["mood_count"], 3)  # title auto-added
            self.assertTrue((td / "bgm_briefs" / "lyria_browser_tasks.md").is_file())

            # Create synthetic WAV and normalize to -16 LUFS OGG
            in_dir = td / "raw_bgm"
            in_dir.mkdir()
            sr = 24000
            t = np.linspace(0.0, 1.5, int(sr * 1.5), endpoint=False, dtype=np.float32)
            pcm = np.clip(np.sin(2.0 * np.pi * 220.0 * t) * 0.2 * 32767.0, -32768, 32767).astype(np.int16)
            with wave.open(str(in_dir / "vn_forest.wav"), "wb") as wf:
                wf.setnchannels(1)
                wf.setsampwidth(2)
                wf.setframerate(sr)
                wf.writeframes(pcm.tobytes())

            res = postprocess_bgm_directory(in_dir, td / "out_bgm", target_lufs=-16.0)
            self.assertEqual(res["processed_count"], 1)
            self.assertTrue((td / "out_bgm" / "vn_forest.ogg").is_file())
            aud = build_bgm_audition_html(td / "out_bgm", td / "bgm_audition.html")
            self.assertIn("vn_forest", aud.read_text(encoding="utf-8"))


if __name__ == "__main__":
    unittest.main()
