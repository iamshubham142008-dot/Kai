import asyncio
import base64
import ctypes
import hashlib
import io
import json
import shutil
import subprocess
import sys
import wave
from pathlib import Path

import httpx
import psutil


def hardware(root):
    ram = psutil.virtual_memory().total / 2**30
    gpu = "No NVIDIA reading"
    vram = 0
    try:
        result = subprocess.check_output(
            [
                "nvidia-smi",
                "--query-gpu=name,memory.total",
                "--format=csv,noheader,nounits",
            ],
            timeout=3,
            text=True,
            creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
        )
        gpu, mb = result.splitlines()[0].rsplit(",", 1)
        vram = round(int(mb) / 1024, 1)
    except Exception:
        pass
    return dict(
        ramGB=round(ram, 1),
        freeGB=round(shutil.disk_usage(root).free / 2**30, 1),
        gpu=gpu,
        vram=vram,
    )


def stats(root):
    try:
        b = psutil.sensors_battery()
    except (OSError, NotImplementedError):
        b = None
    n = psutil.net_io_counters()
    m = psutil.virtual_memory()
    return dict(
        cpu=psutil.cpu_percent(),
        ram=m.percent,
        used=round(m.used / 2**30, 1),
        battery=round(b.percent) if b else None,
        charging=b.power_plugged if b else False,
        disk=psutil.disk_usage(str(root)).percent,
        received=round(n.bytes_recv / 2**20) if n else None,
        sent=round(n.bytes_sent / 2**20) if n else None,
    )


def media(action, value=None):
    if sys.platform != "win32":
        raise RuntimeError("Windows audio is unavailable on this platform.")
    if action in ("play", "next", "previous"):
        key = {"play": 179, "next": 176, "previous": 177}[action]
        for f in [0, 2]:
            ctypes.windll.user32.keybd_event(key, 0, f, 0)
        return "Media key sent."
    from pycaw.pycaw import AudioUtilities

    speaker = AudioUtilities.GetSpeakers()
    if not speaker:
        raise ValueError("No default speaker.")
    v = speaker.EndpointVolume
    if action == "mute":
        v.SetMute(not v.GetMute(), None)
    elif action == "unmute":
        v.SetMute(False, None)
    elif action in ("up", "down", "volume"):
        level = (
            float(value) / 100
            if action == "volume"
            else v.GetMasterVolumeLevelScalar() + (0.05 if action == "up" else -0.05)
        )
        v.SetMasterVolumeLevelScalar(min(1, max(0, level)), None)
    elif action != "get":
        raise ValueError("Unknown media action.")
    return dict(
        level=round(v.GetMasterVolumeLevelScalar() * 100),
        muted=bool(v.GetMute()),
        name=speaker.FriendlyName,
    )


ASSETS = {
    "model.bin": (
        "Systran/faster-whisper-base.en",
        145216508,
        "2a166925539a16005f14ff328359f9b9adb9dc4fb631bb3b227526862e93e2ef",
    ),
    "tokenizer.json": (
        "Systran/faster-whisper-base.en",
        2128466,
        "15d7bdf9ba25718ca2504eec6a8f02bc55af0a6a",
    ),
    "config.json": (
        "Systran/faster-whisper-base.en",
        2227,
        "594369787efe617005d199b03739ee0ead7e3ab7",
    ),
    "vocabulary.txt": (
        "Systran/faster-whisper-base.en",
        422309,
        "ee695b8d3e3c10d488304e04468efec4ca27554a",
    ),
    "en_US-lessac-medium.onnx": (
        "rhasspy/piper-voices",
        63201294,
        "5efe09e69902187827af646e1a6e9d269dee769f9877d17b16b1b46eeaaf019f",
    ),
    "en_US-lessac-medium.onnx.json": (
        "rhasspy/piper-voices",
        4885,
        "c67cea2c9a7a6501d89f7b2cdff411bc49e54a28",
    ),
}


def ready(folder):
    return all(
        (folder / f).is_file() and (folder / f).stat().st_size == v[1]
        for f, v in ASSETS.items()
    )


async def download(folder, emit):
    folder.mkdir(exist_ok=True)
    total = sum(v[1] for v in ASSETS.values())
    count = 0
    async with httpx.AsyncClient(follow_redirects=True, timeout=90) as client:
        for name, (repo, size, digest) in ASSETS.items():
            final = folder / name
            tmp = folder / (name + ".part")
            h = (
                hashlib.sha256()
                if len(digest) == 64
                else hashlib.sha1(f"blob {size}\0".encode())
            )
            if final.exists():
                check = h.copy()
                with final.open("rb") as f:
                    while block := f.read(1024 * 1024):
                        check.update(block)
                if check.hexdigest() == digest:
                    count += size
                    continue
            prefix = "en/en_US/lessac/medium/" if repo.startswith("rhasspy") else ""
            url = f"https://huggingface.co/{repo}/resolve/main/{prefix}{name}"
            try:
                async with client.stream("GET", url) as r:
                    r.raise_for_status()
                    with tmp.open("wb") as f:
                        async for block in r.aiter_bytes(262144):
                            if f.tell() + len(block) > size:
                                raise ValueError("Unexpected download size.")
                            h.update(block)
                            f.write(block)
                            emit(
                                dict(status=name, total=total, completed=count + f.tell())
                            )
                        if f.tell() != size:
                            raise ValueError("Unexpected download size.")
                if h.hexdigest() != digest:
                    raise ValueError("Voice asset verification failed: " + name)
                tmp.replace(final)
            finally:
                tmp.unlink(missing_ok=True)
            count += size
    return True


class Speech:
    stt = tts = None

    def transcribe(self, folder, data):
        import numpy as np
        from faster_whisper import WhisperModel

        samples = (
            np.frombuffer(base64.b64decode(data, validate=True), dtype="<i2").astype(
                np.float32
            )
            / 32768
        )
        if len(samples) > 16000 * 35:
            raise ValueError("Audio clip too long.")
        if not self.stt:
            import ctranslate2

            gpu = False
            try:
                gpu = ctranslate2.get_cuda_device_count() > 0 and all(
                    ctypes.WinDLL(d) for d in ["cudnn64_9.dll", "cublas64_12.dll"]
                )
            except Exception:
                pass
            self.stt = WhisperModel(
                str(folder),
                device="cuda" if gpu else "cpu",
                compute_type="float16" if gpu else "int8",
                cpu_threads=4,
                local_files_only=True,
            )
        try:
            chunks, _ = self.stt.transcribe(
                samples,
                language="en",
                beam_size=1,
                vad_filter=True,
                condition_on_previous_text=False,
            )
            return " ".join(c.text.strip() for c in chunks).strip()
        except RuntimeError:
            if self.stt.model.device != "cuda":
                raise
            self.stt = WhisperModel(
                str(folder), device="cpu", compute_type="int8", local_files_only=True
            )
            return self.transcribe(folder, data)

    def speak(self, folder, text, speed):
        from piper import PiperVoice, SynthesisConfig

        if not self.tts:
            self.tts = PiperVoice.load(str(folder / "en_US-lessac-medium.onnx"))
        out = io.BytesIO()
        with wave.open(out, "wb") as wav:
            self.tts.synthesize_wav(
                text[:800],
                wav,
                syn_config=SynthesisConfig(
                    length_scale=1 / max(0.6, min(1.6, float(speed)))
                ),
            )
        return base64.b64encode(out.getvalue()).decode()


def hands():
    import cv2
    import mediapipe as mp
    import numpy as np

    v = mp.tasks.vision
    model = Path(__file__).with_name("hand.task")
    options = v.HandLandmarkerOptions(
        base_options=mp.tasks.BaseOptions(model_asset_buffer=model.read_bytes()),
        num_hands=2,
    )
    with v.HandLandmarker.create_from_options(options) as detector:
        for line in sys.stdin.buffer:
            try:
                data = base64.b64decode(line.strip(), validate=True)
                frame = cv2.imdecode(np.frombuffer(data, np.uint8), cv2.IMREAD_COLOR)
            except (ValueError, cv2.error):
                frame = None
            if frame is None:
                print("null", flush=True)
                continue
            image = mp.Image(
                image_format=mp.ImageFormat.SRGB,
                data=cv2.cvtColor(frame, cv2.COLOR_BGR2RGB),
            )
            found = detector.detect(image).hand_landmarks
            print(
                json.dumps([[[p.x, p.y] for p in hand] for hand in found]), flush=True
            )


class Tracker:
    proc = None

    def __init__(self):
        self.lock = asyncio.Lock()

    async def frame(self, data):
        if not isinstance(data, str) or not data:
            raise ValueError("Invalid camera frame.")
        async with self.lock:
            try:
                if not self.proc or self.proc.returncode is not None:
                    self.proc = await asyncio.create_subprocess_exec(
                        sys.executable,
                        "-B",
                        str(Path(__file__).with_name("server.py").resolve()),
                        "hands",
                        stdin=asyncio.subprocess.PIPE,
                        stdout=asyncio.subprocess.PIPE,
                        creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
                    )
                p = self.proc
                p.stdin.write(data.encode() + b"\n")
                await p.stdin.drain()
                landmarks = json.loads(await asyncio.wait_for(p.stdout.readline(), 15))
            except asyncio.CancelledError:
                await self._stop()
                raise
            except (OSError, ValueError) as exc:
                await self._stop()
                raise RuntimeError(
                    "Hand tracking unavailable. Check Diagnostics."
                ) from exc
            if landmarks is None:
                raise ValueError("Invalid camera frame.")
            return landmarks

    async def stop(self):
        async with self.lock:
            await self._stop()

    async def _stop(self):
        if self.proc:
            p, self.proc = self.proc, None
            if p.returncode is None:
                try:
                    p.kill()
                except ProcessLookupError:
                    pass
            await p.wait()
