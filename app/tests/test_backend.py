import asyncio
import base64
import hashlib
import io
import json
import os
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import AsyncMock, Mock, patch

import httpx
from cryptography.fernet import Fernet
from PIL import Image

BACKEND = Path(__file__).resolve().parents[1] / "backend"
sys.path.insert(0, str(BACKEND))

from kai import brain, devices
from kai.storage import Store


class StoredMemoryTests(unittest.TestCase):
    def test_restore_is_atomic_and_memory_stays_encrypted(self):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "kai.sqlite"
            key = Fernet.generate_key()
            db = Store(path, key)
            row = {"kind": "Note", "text": "Private synthetic test marker", "pin": True}
            try:
                db.save(row)
                with self.assertRaises(ValueError):
                    db.restore([row, {"kind": "Note", "text": ""}])
                self.assertEqual([r["text"] for r in db.rows()], [row["text"]])
            finally:
                db.db.close()
            self.assertNotIn(row["text"].encode(), path.read_bytes())

    def test_chat_session_is_encrypted_and_strips_raw_images(self):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "kai.sqlite"
            db = Store(path, Fernet.generate_key())
            try:
                db.chat_save({
                    "messages": [
                        {"role": "user", "content": "play kangana tera ni", "image": "HUGE_BASE64_BLOB"},
                        {"role": "assistant", "content": "Now playing kangana tera ni", "question": "play kangana tera ni", "engine": "browser"},
                    ],
                    "summary": "Discussed Punjabi songs earlier",
                    "working": {"mediaTitle": "kangana tera ni", "playbackRate": 2, "paused": False},
                })
                loaded = db.chat_load()
                self.assertEqual(len(loaded["messages"]), 2)
                self.assertNotIn("image", loaded["messages"][0])
                self.assertEqual(loaded["summary"], "Discussed Punjabi songs earlier")
                self.assertEqual(loaded["working"]["playbackRate"], 2)
                cleared = db.chat_clear()
                self.assertEqual(cleared["messages"], [])
                self.assertEqual(cleared["summary"], "")
            finally:
                db.db.close()
            self.assertNotIn(b"kangana tera ni", path.read_bytes())
            self.assertNotIn(b"HUGE_BASE64_BLOB", path.read_bytes())

    def test_relevant_memories_prioritizes_pinned_and_keyword_matches(self):
        with tempfile.TemporaryDirectory() as folder:
            db = Store(Path(folder) / "kai.sqlite", Fernet.generate_key())
            try:
                db.save({"kind": "Preference", "text": "User prefers concise answers", "pin": True})
                db.save({"kind": "Note", "text": "Favorite Punjabi song is Kangana Tera Ni", "pin": False})
                db.save({"kind": "Note", "text": "Grocery list milk bread eggs", "pin": False})
                db.save({"kind": "Task", "text": "Completed song upload", "pin": False, "done": True})
                res = brain.relevant_memories(db, "recommend a Punjabi song", 1600)
                self.assertIn("User prefers concise answers", res)
                self.assertIn("Kangana Tera Ni", res)
                self.assertNotIn("Grocery list", res)
                self.assertNotIn("Completed song upload", res)
            finally:
                db.db.close()

    def test_rss_news_parser_extracts_clean_headlines_and_safe_links(self):
        xml = """<?xml version="1.0" encoding="UTF-8"?>
        <rss version="2.0"><channel>
          <item><title>AI chip launch announced - TechDaily</title><link>https://example.com/1</link><pubDate>Sat, 26 Dec 2026 09:00:00 GMT</pubDate></item>
          <item><title>Unsafe item</title><link>javascript:alert(1)</link><pubDate>Sat, 26 Dec 2026 09:00:00 GMT</pubDate></item>
          <item><title>Second &amp; &lt;b&gt;bold&lt;/b&gt; story</title><source>WorldNews</source><link>https://example.com/2</link><pubDate>Sat, 26 Dec 2026 08:00:00 GMT</pubDate></item>
        </channel></rss>"""
        items = brain.parse_rss_items(xml, limit=10)
        self.assertEqual(len(items), 3)
        self.assertEqual(items[0]["title"], "AI chip launch announced")
        self.assertEqual(items[0]["source"], "TechDaily")
        self.assertEqual(items[1]["link"], "")
        self.assertEqual(items[2]["title"], "Second & bold story")
        self.assertEqual(items[2]["source"], "WorldNews")

    def test_calculator_accepts_surrounding_space_and_unary_plus(self):
        self.assertEqual(brain.math_answer("  +2 + 3  "), "5")
        self.assertEqual(brain.math_answer(" 100 c to f "), "212 f")
        self.assertIsNone(brain.math_answer("2 ** 99"))

    def test_calculator_140_expressions_and_conversions(self):
        self.assertEqual(brain.math_answer("15% of 200"), "30")
        self.assertEqual(brain.math_answer("sqrt 144"), "12")
        self.assertEqual(brain.math_answer("square root of 81"), "9")
        self.assertEqual(brain.math_answer("2^10"), "1024")
        self.assertIsNotNone(brain.math_answer("5 ft 10 in to cm"))
        self.assertIn("cm", brain.math_answer("5 ft 10 in to cm").lower())
        self.assertIsNotNone(brain.math_answer("10 km to miles"))
        self.assertIn("lbs", brain.math_answer("70 kg to lbs").lower())
        self.assertEqual(brain.math_answer("100 celsius to fahrenheit"), "212 f")
        self.assertIn("cup", brain.math_answer("2 liters to cups").lower())
        self.assertEqual(brain.math_answer("20% tip on 50"), "10 tip (60 total)")
        self.assertEqual(brain.math_answer("30% off 100"), "30 off (70 final)")
        self.assertIsNone(brain.math_answer("2**5"))
        self.assertIsNone(brain.math_answer("10^999"))


class ModelTests(unittest.IsolatedAsyncioTestCase):
    def mock_client(self, respond):
        factory = httpx.AsyncClient
        return patch.object(
            httpx,
            "AsyncClient",
            side_effect=lambda **kw: factory(
                transport=httpx.MockTransport(respond), **kw
            ),
        )

    async def test_probe_can_recover_from_offline_and_use_the_default_alias(self):
        calls = []

        def respond(request):
            calls.append(request)
            self.assertEqual(str(request.url.copy_with(path="")), brain.HOST)
            if len(calls) == 1:
                raise httpx.ConnectError("offline", request=request)
            if request.url.path == "/api/tags":
                return httpx.Response(200, json={"models": [{"name": brain.ALIAS}]})
            payload = json.loads(request.content)
            self.assertEqual(payload["model"], brain.ALIAS)
            self.assertEqual(payload["options"]["num_predict"], 12)
            self.assertEqual(
                payload["messages"][-1]["content"], "Reply with just the word OK."
            )
            return httpx.Response(
                200, json={"message": {"content": "OK"}, "done": True}
            )

        emitted = []
        with self.mock_client(respond):
            offline = await brain.status(brain.MODELS[0])
            result = await brain.answer(
                "probe",
                {"model": brain.MODELS[0]},
                None,
                {"ramGB": 16, "vram": 0},
                emitted.append,
            )
        self.assertFalse(offline["online"])
        self.assertEqual(result["tag"], brain.ALIAS)
        self.assertEqual(result["text"], "OK")
        self.assertEqual(emitted, ["OK"])

    async def test_conversation_retries_action_envelope_without_streaming_it(self):
        option = {"model": brain.MODELS[0], "text": "What time is it?"}
        internal_action = '{"action":"time"}'
        responses = iter([internal_action, "Check the clock in your taskbar."])

        def respond(request):
            if request.url.path == "/api/tags":
                return httpx.Response(200, json={"models": [{"name": brain.MODELS[0]}]})
            return httpx.Response(
                200, json={"message": {"content": next(responses)}, "done": True}
            )

        emitted = []
        with self.mock_client(respond):
            answer = await brain.answer(
                "chat",
                option,
                Mock(get=Mock(return_value={})),
                {"ramGB": 16, "vram": 0},
                emitted.append,
            )
        self.assertEqual(answer, "Check the clock in your taskbar.")
        self.assertEqual(emitted, [answer])

    async def test_typed_suggestion_uses_an_action_schema_without_history(self):
        expected = '{"action":"time"}'

        def respond(request):
            if request.url.path == "/api/tags":
                return httpx.Response(200, json={"models": [{"name": brain.MODELS[0]}]})
            payload = json.loads(request.content)
            self.assertEqual(payload["format"]["required"], ["action"])
            self.assertEqual(len(payload["messages"]), 2)
            return httpx.Response(
                200, json={"message": {"content": expected}, "done": True}
            )

        args = {
            "suggest": True,
            "text": "Show the time",
            "history": [{"role": "user", "content": "Unrelated earlier message"}],
        }
        hardware = {"ramGB": 16, "vram": 0}
        with self.mock_client(respond):
            result = await brain.answer("chat", args, None, hardware, lambda chunk: None)
            self.assertEqual(result, expected)
            with self.assertRaisesRegex(ValueError, "accept typed requests only"):
                await brain.answer(
                    "chat", {**args, "image": "test"}, None, hardware, lambda chunk: None
                )

    async def test_weather_connection_error_identifies_the_service(self):
        def respond(request):
            self.assertEqual(request.url.host, "geocoding-api.open-meteo.com")
            raise httpx.ConnectError("blocked", request=request)

        with self.mock_client(respond):
            with self.assertRaisesRegex(ValueError, "could not reach Open-Meteo"):
                await brain.weather({"city": "Paris"})

    async def test_currency_convert_and_fallback_and_validation(self):
        def respond_fallback(request):
            if request.url.host == "open.er-api.com":
                raise httpx.ConnectError("down", request=request)
            return httpx.Response(200, json={"rates": {"INR": 84.5}})

        with self.mock_client(respond_fallback):
            res = await brain.currency_convert({"amount": 100, "from": "usd", "to": "inr"})
            self.assertEqual(res["src"], "USD")
            self.assertEqual(res["dst"], "INR")
            self.assertEqual(res["converted"], 8450.0)
            same = await brain.currency_convert({"amount": 50, "from": "eur", "to": "EUR"})
            self.assertEqual(same["rate"], 1.0)
            with self.assertRaisesRegex(ValueError, "3-letter"):
                await brain.currency_convert({"amount": 1, "from": "US", "to": "INR"})

    async def test_define_word_parses_meanings_and_validates(self):
        def respond(request):
            if request.url.path.endswith("/serendipity"):
                return httpx.Response(200, json=[{
                    "word": "serendipity",
                    "meanings": [
                        {"partOfSpeech": "noun", "definitions": [{"definition": "Happy accident."}]},
                    ],
                }])
            return httpx.Response(404, json={})

        with self.mock_client(respond):
            res = await brain.define_word({"word": "Serendipity"})
            self.assertEqual(res["word"], "serendipity")
            self.assertEqual(res["meanings"], ["**noun** — Happy accident."])
            with self.assertRaisesRegex(ValueError, "No dictionary definition"):
                await brain.define_word({"word": "zzqxy"})
            with self.assertRaisesRegex(ValueError, "single English word"):
                await brain.define_word({"word": "two words"})

    async def test_voice_download_removes_failed_partial_and_retries(self):
        content = b"synthetic voice asset"
        replies = iter([b"short", content])

        def respond(request):
            return httpx.Response(200, content=next(replies))

        assets = {"model.bin": ("test/voice", len(content), hashlib.sha256(content).hexdigest())}
        with (
            tempfile.TemporaryDirectory() as folder,
            patch.object(devices, "ASSETS", assets),
            self.mock_client(respond),
        ):
            folder = Path(folder)
            with self.assertRaisesRegex(ValueError, "Unexpected download size"):
                await devices.download(folder, lambda update: None)
            self.assertFalse(list(folder.iterdir()))
            await devices.download(folder, lambda update: None)
            self.assertTrue(devices.ready(folder))
            self.assertEqual((folder / "model.bin").read_bytes(), content)

    def test_voice_catalog_and_sample_normalization(self):
        import numpy as np

        with tempfile.TemporaryDirectory() as folder:
            cat = devices.voice_catalog(Path(folder))
            stt_ids = {m["id"] for m in cat["sttModels"]}
            tts_ids = {v["id"] for v in cat["ttsVoices"]}
            self.assertIn("small", stt_ids)
            self.assertIn("base", stt_ids)
            self.assertIn("medium", stt_ids)
            self.assertIn("en_US-lessac-medium", tts_ids)
            self.assertIn("en_US-ryan-medium", tts_ids)
            self.assertIn("hi_IN-priyamvada-medium", tts_ids)

        quiet = np.full(16000, 0.05, dtype=np.float32)
        normed, rms, peak = devices._normalize_samples(quiet)
        self.assertGreater(float(abs(normed).max()), 0.25)
        self.assertAlmostEqual(peak, 0.05, places=3)

        silence = np.zeros(16000, dtype=np.float32)
        normed_s, _, peak_s = devices._normalize_samples(silence)
        self.assertEqual(peak_s, 0.0)
        self.assertEqual(float(abs(normed_s).max()), 0.0)


class HandTests(unittest.IsolatedAsyncioTestCase):
    async def test_cancelling_frame_restarts_hand_process_before_next_request(self):
        reading = asyncio.Event()

        async def wait_for_frame():
            reading.set()
            await asyncio.Future()

        def mock_process(reader):
            return SimpleNamespace(
                returncode=None,
                stdin=Mock(drain=AsyncMock()),
                stdout=Mock(readline=reader),
                kill=Mock(),
                wait=AsyncMock(),
            )

        stale = mock_process(wait_for_frame)
        fresh = mock_process(AsyncMock(return_value=b"[[[0.5,0.5]]]\n"))
        tracker = devices.Tracker()
        spawn = AsyncMock(side_effect=[stale, fresh])
        with patch.object(asyncio, "create_subprocess_exec", spawn):
            task = asyncio.create_task(tracker.frame("test-frame"))
            await asyncio.wait_for(reading.wait(), 2)
            task.cancel()
            with self.assertRaises(asyncio.CancelledError):
                await task
            stale.kill.assert_called_once()
            self.assertEqual(await tracker.frame("test-frame"), [[[0.5, 0.5]]])
            await tracker.stop()
        self.assertEqual(spawn.await_count, 2)


class WorkerProtocolTests(unittest.IsolatedAsyncioTestCase):
    async def test_worker_diagnostics_with_rpc_open_and_camera_retry(self):
        with tempfile.TemporaryDirectory() as folder:
            child = await asyncio.create_subprocess_exec(
                sys.executable,
                "-B",
                str(BACKEND / "kai" / "server.py"),
                env={**os.environ, "KAI_HOME": folder, "HF_HUB_OFFLINE": "1"},
                stdin=asyncio.subprocess.PIPE,
                stdout=asyncio.subprocess.PIPE,
                stderr=asyncio.subprocess.DEVNULL,
                creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
            )

            async def send(message):
                child.stdin.write(json.dumps(message).encode() + b"\n")
                await child.stdin.drain()

            async def receive():
                line = await asyncio.wait_for(child.stdout.readline(), 20)
                self.assertTrue(line, "worker closed its output")
                return json.loads(line)

            async def request(op, args=None):
                await send({"id": op, "op": op, "args": args or {}})
                reply = await receive()
                self.assertEqual(reply["id"], op)
                return reply

            try:
                await send({"key": Fernet.generate_key().decode()})
                self.assertTrue((await receive())["ready"])
                init = (await request("init"))["result"]
                self.assertEqual(init["config"], {})
                self.assertFalse(init["voice"])
                diag = (await request("diagnostics"))["result"]
                self.assertEqual(diag["Database"], "ok")
                self.assertEqual(diag["mediapipe"], "OK")
                self.assertEqual(diag["Hand model"], "Installed")

                broken = await request("frame", {"data": "%%%"})
                self.assertEqual(broken["error"], "Invalid camera frame.")
                blank = io.BytesIO()
                Image.new("RGB", (64, 64)).save(blank, "JPEG")
                valid = await request(
                    "frame", {"data": base64.b64encode(blank.getvalue()).decode()}
                )
                self.assertEqual(valid["result"], [])
                self.assertTrue((await request("release"))["result"])

                await send({"op": "shutdown"})
                self.assertEqual(await asyncio.wait_for(child.wait(), 8), 0)
            finally:
                if child.returncode is None:
                    child.kill()
                    await child.wait()


if __name__ == "__main__":
    unittest.main()
