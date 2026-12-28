import asyncio
import base64
import hashlib
import json
import os
import sys
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import Mock, patch

import httpx
from cryptography.fernet import Fernet

BACKEND = Path(__file__).resolve().parents[1] / "backend"
sys.path.insert(0, str(BACKEND))

from kai import devices


def fixture_manifest(specs):
    return {
        asset_id: {
            **spec,
            "files": {
                filename: (len(data), hashlib.sha256(data).hexdigest())
                for filename in spec["files"]
                for data in [f"{asset_id}/{filename}".encode()]
            },
        }
        for asset_id, spec in specs.items()
    }


class VoiceUpgradeTests(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        self.folder = Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.stt_models = fixture_manifest(devices.STT_MODELS)
        self.tts_voices = fixture_manifest(devices.TTS_VOICES)
        self.enterContext(patch.object(devices, "STT_MODELS", self.stt_models))
        self.enterContext(patch.object(devices, "TTS_VOICES", self.tts_voices))

    def install(self, asset_id, spec, subfolder=None):
        target = self.folder / subfolder / asset_id if subfolder else self.folder
        target.mkdir(parents=True, exist_ok=True)
        for filename in spec["files"]:
            (target / filename).write_bytes(f"{asset_id}/{filename}".encode())
        return target

    def test_missing_output_is_independent_of_legacy_input(self):
        for asset_id in ("small.en", "base.en"):
            with self.subTest(asset_id=asset_id):
                self.install(asset_id, self.stt_models[asset_id])
                status = devices.voice_catalog(self.folder)
                self.assertTrue(status["sttReady"])
                self.assertFalse(status["ttsReady"])
                self.assertEqual(status["sttModel"], asset_id)
                self.assertIsNone(status["voiceId"])
                self.assertTrue(next(m for m in status["sttModels"] if m["id"] == asset_id)["installed"])
                self.assertIn(f"Installed ({asset_id})", devices.verify_files(self.folder))

        (self.folder / "config.json").unlink()
        self.assertFalse(devices.voice_catalog(self.folder)["sttReady"])

    def test_installed_output_does_not_require_input(self):
        voice_id = "hi_IN-priyamvada-medium"
        self.install(voice_id, self.tts_voices[voice_id], "tts")
        status = devices.voice_catalog(self.folder)
        self.assertFalse(status["sttReady"])
        self.assertTrue(status["ttsReady"])
        self.assertEqual(status["voiceId"], voice_id)

    async def test_first_stt_rpc_with_stdin_open_and_no_output_voice(self):
        script = """
import asyncio
import sys
sys.path.insert(0, sys.argv[1])
from kai import devices, server
devices._resolve_stt = lambda folder, model: (model, folder, False)
asyncio.run(server.main())
"""
        child = await asyncio.create_subprocess_exec(
            sys.executable, "-B", "-u", "-c", script, str(BACKEND),
            env={**os.environ, "KAI_HOME": str(self.folder), "HF_HUB_OFFLINE": "1"},
            stdin=asyncio.subprocess.PIPE,
            stdout=asyncio.subprocess.PIPE,
        )

        async def send(message):
            child.stdin.write(json.dumps(message).encode() + b"\n")
            await child.stdin.drain()

        async def receive():
            return json.loads(await asyncio.wait_for(child.stdout.readline(), 15))

        try:
            await send({"key": Fernet.generate_key().decode()})
            self.assertEqual(await receive(), {"ready": True})
            await send({"id": "stt", "op": "stt", "args": {"data": ""}})
            self.assertEqual(await receive(), {"id": "stt", "result": ""})
            await send({"op": "shutdown"})
            self.assertEqual(await asyncio.wait_for(child.wait(), 8), 0)
        finally:
            if child.returncode is None:
                child.kill()
                await child.wait()

    async def test_recognized_root_pack_is_verified_without_downloading(self):
        asset_id = "small.en"
        self.install(asset_id, self.stt_models[asset_id])
        updates = []
        real_client = httpx.AsyncClient
        request = Mock(side_effect=AssertionError("Expected local verification"))
        with patch.object(httpx, "AsyncClient", side_effect=lambda **kw: real_client(
            transport=httpx.MockTransport(request), **kw
        )):
            catalog = await devices.download_asset(self.folder, "stt", asset_id, updates.append)

        self.assertEqual(catalog["sttModel"], asset_id)
        self.assertEqual(updates[-1]["completed"], updates[-1]["total"])
        self.assertFalse((self.folder / "stt").exists())
        request.assert_not_called()

    def test_cuda_load_failure_retries_on_cpu(self):
        speech = devices.Speech()
        speech.cuda_usable = True
        with patch.object(speech, "_new_stt", side_effect=[RuntimeError("CUDA failed"), object()]) as load:
            speech._load_stt(self.folder)
        self.assertEqual([call.args[1] for call in load.call_args_list], ["cuda", "cpu"])
        self.assertFalse(speech.cuda_usable)

    def test_cuda_transcription_failure_retries_on_cpu_with_original_options(self):
        def failed_chunks():
            raise RuntimeError("CUDA inference failed")
            yield

        asset_id = "small"
        self.install(asset_id, self.stt_models[asset_id], "stt")
        info = SimpleNamespace(language="hi", language_probability=0.98)
        cuda = Mock(transcribe=Mock(return_value=(failed_chunks(), info)))
        cpu = Mock(transcribe=Mock(return_value=([SimpleNamespace(text=" Hello ")], info)))
        speech = devices.Speech()
        speech.cuda_usable = True
        data = base64.b64encode(b"\x00\x08" * 3200).decode()
        with patch.object(speech, "_new_stt", side_effect=[cuda, cpu]):
            result = speech.transcribe(self.folder, data, language="hi", task="translate", meta=True)

        self.assertEqual(result, {"text": "Hello", "language": "hi", "probability": 0.98, "model": asset_id})
        self.assertEqual(cuda.transcribe.call_args.kwargs, cpu.transcribe.call_args.kwargs)
        self.assertEqual(cpu.transcribe.call_args.kwargs["task"], "translate")
        self.assertEqual(speech.stt_device, "cpu")

    def test_vad_empty_result_retries_without_vad_on_audible_audio(self):
        asset_id = "small"
        self.install(asset_id, self.stt_models[asset_id], "stt")
        info = SimpleNamespace(language="en", language_probability=0.95)
        model = Mock(transcribe=Mock(side_effect=[
            ([], info),
            ([SimpleNamespace(text=" Stop ")], info),
        ]))
        speech = devices.Speech()
        speech.stt = model
        speech.stt_key = str(self.folder / "stt" / asset_id)
        speech.stt_device = "cpu"
        # Audible synthetic wave (> 0.004 rms, >= 3200 samples)
        data = base64.b64encode(b"\x00\x08" * 4000).decode()
        result = speech.transcribe(self.folder, data, language="auto", meta=True)
        self.assertEqual(result["text"], "Stop")
        self.assertEqual(model.transcribe.call_count, 2)
        self.assertTrue(model.transcribe.call_args_list[0].kwargs["vad_filter"])
        self.assertFalse(model.transcribe.call_args_list[1].kwargs["vad_filter"])
        self.assertEqual(model.transcribe.call_args_list[0].kwargs["beam_size"], 2)

    def test_speak_rejects_empty_text_and_zero_frames(self):
        speech = devices.Speech()
        with self.assertRaisesRegex(ValueError, "Nothing to speak"):
            speech.speak(self.folder, "   ")


if __name__ == "__main__":
    unittest.main()
