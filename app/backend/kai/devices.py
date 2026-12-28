import asyncio
import base64
import ctypes
import hashlib
import io
import json
import math
import os
import re
import shutil
import subprocess
import sys
import wave
from pathlib import Path

import httpx
import psutil


def hardware(root):
    ram = psutil.virtual_memory().total / 2**30
    cpu_cores = os.cpu_count() or 4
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
    if vram >= 7.5 or (ram >= 24 and vram >= 6):
        rec_model = "qwen2.5vl:7b"
        tier = "Performance"
        install_note = f"Detected {round(ram, 1)} GB RAM and {vram} GB VRAM — recommended 7B vision model for highest accuracy."
    else:
        rec_model = "qwen2.5vl:3b"
        tier = "Balanced" if ram >= 12 else "Lightweight"
        install_note = f"Detected {round(ram, 1)} GB RAM ({'CPU mode' if vram == 0 else str(vram) + ' GB VRAM'}) — recommended 3B vision model for fast local replies."
    return dict(
        ramGB=round(ram, 1),
        freeGB=round(shutil.disk_usage(root).free / 2**30, 1),
        cpuCores=cpu_cores,
        gpu=gpu,
        vram=vram,
        recommendedModel=rec_model,
        tier=tier,
        installNote=install_note,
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
        if action == "volume":
            try:
                level = float(value) / 100
            except (TypeError, ValueError) as exc:
                raise ValueError("Enter a volume between 0 and 100.") from exc
            if not math.isfinite(level):
                raise ValueError("Enter a volume between 0 and 100.")
        else:
            level = v.GetMasterVolumeLevelScalar() + (0.05 if action == "up" else -0.05)
        v.SetMasterVolumeLevelScalar(min(1, max(0, level)), None)
    elif action != "get":
        raise ValueError("Unknown media action.")
    return dict(
        level=round(v.GetMasterVolumeLevelScalar() * 100),
        muted=bool(v.GetMute()),
        name=speaker.FriendlyName,
    )


def _send_unicode_text(text):
    import ctypes.wintypes as wt

    class KEYBDINPUT(ctypes.Structure):
        _fields_ = [
            ("wVk", wt.WORD),
            ("wScan", wt.WORD),
            ("dwFlags", wt.DWORD),
            ("time", wt.DWORD),
            ("dwExtraInfo", ctypes.POINTER(ctypes.c_ulong)),
        ]

    class _INPUTUNION(ctypes.Union):
        _fields_ = [("ki", KEYBDINPUT)]

    class INPUT(ctypes.Structure):
        _fields_ = [("type", wt.DWORD), ("union", _INPUTUNION)]

    INPUT_KEYBOARD = 1
    KEYEVENTF_KEYUP = 0x0002
    KEYEVENTF_UNICODE = 0x0004
    events = []
    for ch in text[:500]:
        if ch == "\r":
            continue
        code = 0x0D if ch == "\n" else ord(ch)
        if code > 0xFFFF:
            continue
        flag = 0 if ch == "\n" else KEYEVENTF_UNICODE
        vk = 0x0D if ch == "\n" else 0
        scan = 0 if ch == "\n" else code
        events.append(INPUT(type=INPUT_KEYBOARD, union=_INPUTUNION(ki=KEYBDINPUT(vk, scan, flag, 0, None))))
        events.append(INPUT(type=INPUT_KEYBOARD, union=_INPUTUNION(ki=KEYBDINPUT(vk, scan, flag | KEYEVENTF_KEYUP, 0, None))))
    if events:
        arr = (INPUT * len(events))(*events)
        ctypes.windll.user32.SendInput(len(arr), arr, ctypes.sizeof(INPUT))


def desktop(action, x=0.5, y=0.5, text="", key="", direction="down"):
    if sys.platform != "win32":
        raise RuntimeError("Desktop control requires Windows.")
    u32 = ctypes.windll.user32
    if action in ("click", "double_click"):
        try:
            fx, fy = float(x), float(y)
        except (TypeError, ValueError) as exc:
            raise ValueError("Invalid screen coordinates.") from exc
        if not (math.isfinite(fx) and math.isfinite(fy)):
            raise ValueError("Invalid screen coordinates.")
        w = max(1, u32.GetSystemMetrics(0))
        h = max(1, u32.GetSystemMetrics(1))
        px = int(min(1.0, max(0.0, fx)) * (w - 1))
        py = int(min(1.0, max(0.0, fy)) * (h - 1))
        u32.SetCursorPos(px, py)
        for _ in range(2 if action == "double_click" else 1):
            u32.mouse_event(0x0002, 0, 0, 0, 0)
            u32.mouse_event(0x0004, 0, 0, 0, 0)
        return dict(ok=True, action=action, x=px, y=py)
    if action == "scroll":
        delta = -480 if direction == "down" else 480
        u32.mouse_event(0x0800, 0, 0, delta, 0)
        return dict(ok=True, action="scroll", direction=direction)
    if action == "type":
        if not isinstance(text, str) or not text or len(text) > 500 or "\0" in text:
            raise ValueError("Enter 1–500 characters to type.")
        _send_unicode_text(text)
        return dict(ok=True, action="type", length=len(text))
    if action == "key":
        combos = {
            "enter": [0x0D],
            "escape": [0x1B],
            "tab": [0x09],
            "space": [0x20],
            "backspace": [0x08],
            "delete": [0x2E],
            "up": [0x26],
            "down": [0x28],
            "left": [0x25],
            "right": [0x27],
            "home": [0x24],
            "end": [0x23],
            "pageup": [0x21],
            "pagedown": [0x22],
            "playpause": [0xB3],
            "ctrl+l": [0x11, 0x4C],
            "ctrl+t": [0x11, 0x54],
            "ctrl+w": [0x11, 0x57],
            "ctrl+f": [0x11, 0x46],
            "ctrl+a": [0x11, 0x41],
            "ctrl+c": [0x11, 0x43],
            "ctrl+v": [0x11, 0x56],
            "alt+tab": [0x12, 0x09],
        }
        combo = str(key or "").strip().lower()
        if combo not in combos:
            raise ValueError("Unsupported key shortcut.")
        vks = combos[combo]
        for vk in vks:
            u32.keybd_event(vk, 0, 0, 0)
        for vk in reversed(vks):
            u32.keybd_event(vk, 0, 2, 0)
        return dict(ok=True, action="key", key=combo)
    raise ValueError("Unknown desktop action.")


# Legacy default pack (kept for backwards compatibility & existing tests)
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

# Verified multilingual Whisper STT models (stored isolated under voice/stt/<id>/)
STT_MODELS = {
    "small": {
        "label": "Small · Multilingual (99 langs)",
        "repo": "Systran/faster-whisper-small",
        "multilingual": True,
        "sizeMB": 464,
        "files": {
            "model.bin": (483546902, "3e305921506d8872816023e4c273e75d2419fb89b24da97b4fe7bce14170d671"),
            "config.json": (2370, "e5047537059bd8f182d9ca64c470201585015187"),
            "tokenizer.json": (2203239, "7818adb6de9fa3064d3ff81226fdd675be1f6344"),
            "vocabulary.txt": (459861, "c9074644d9d1205686f16d411564729461324b75"),
        },
    },
    "base": {
        "label": "Base · Multilingual (Fast)",
        "repo": "Systran/faster-whisper-base",
        "multilingual": True,
        "sizeMB": 141,
        "files": {
            "model.bin": (145217532, "d01c3014881c9c6f3133c182f3d2887eb6ca1c789a7538c5c007196857a0a6a9"),
            "config.json": (2309, "867cf1a0fece1394e01d55e287ba2f09a577c046"),
            "tokenizer.json": (2203239, "7818adb6de9fa3064d3ff81226fdd675be1f6344"),
            "vocabulary.txt": (459861, "c9074644d9d1205686f16d411564729461324b75"),
        },
    },
    "medium": {
        "label": "Medium · Multilingual (Best)",
        "repo": "Systran/faster-whisper-medium",
        "multilingual": True,
        "sizeMB": 1460,
        "files": {
            "model.bin": (1527906378, "9b45e1009dcc4ab601eff815b61d80e60ce3fd8c74c1a14f4a282258286b51ae"),
            "config.json": (2257, "242aa06a480a7b5509375c645097e87af5136774"),
            "tokenizer.json": (2203239, "7818adb6de9fa3064d3ff81226fdd675be1f6344"),
            "vocabulary.txt": (459861, "c9074644d9d1205686f16d411564729461324b75"),
        },
    },
    "base.en": {
        "label": "Base.en · Legacy English",
        "repo": "Systran/faster-whisper-base.en",
        "multilingual": False,
        "sizeMB": 141,
        "files": {
            "model.bin": (145216508, "2a166925539a16005f14ff328359f9b9adb9dc4fb631bb3b227526862e93e2ef"),
            "config.json": (2227, "594369787efe617005d199b03739ee0ead7e3ab7"),
            "tokenizer.json": (2128466, "15d7bdf9ba25718ca2504eec6a8f02bc55af0a6a"),
            "vocabulary.txt": (422309, "ee695b8d3e3c10d488304e04468efec4ca27554a"),
        },
    },
    "small.en": {
        "label": "Small.en · Legacy English",
        "repo": "Systran/faster-whisper-small.en",
        "multilingual": False,
        "sizeMB": 464,
        "files": {
            "model.bin": (483545366, "62b2a45b05ee59acb4a5341b33ee35e041395d378d418a18acfe4c9e768ee37a"),
            "config.json": (2657, "ced3fd5bbb3e9f7664658065d2d36164712cf1d5"),
            "tokenizer.json": (2128466, "15d7bdf9ba25718ca2504eec6a8f02bc55af0a6a"),
            "vocabulary.txt": (422309, "ee695b8d3e3c10d488304e04468efec4ca27554a"),
        },
    },
}

# Verified Piper neural TTS voices (stored isolated under voice/tts/<id>/, root lessac also recognized)
TTS_VOICES = {
    "en_US-lessac-medium": {
        "label": "Lessac · US Female (Clear & Balanced)",
        "lang": "en-US",
        "gender": "Female",
        "prefix": "en/en_US/lessac/medium/",
        "sizeMB": 60,
        "files": {
            "en_US-lessac-medium.onnx": (63201294, "5efe09e69902187827af646e1a6e9d269dee769f9877d17b16b1b46eeaaf019f"),
            "en_US-lessac-medium.onnx.json": (4885, "c67cea2c9a7a6501d89f7b2cdff411bc49e54a28"),
        },
    },
    "en_US-amy-medium": {
        "label": "Amy · US Female (Soft & Calm)",
        "lang": "en-US",
        "gender": "Female",
        "prefix": "en/en_US/amy/medium/",
        "sizeMB": 60,
        "files": {
            "en_US-amy-medium.onnx": (63221984, "cf9ccdec59f05adee47173f6fb4d89e8b0c5f30c178748d2572fe4efd1d2724c"),
            "en_US-amy-medium.onnx.json": (6289, "6f9b52957f0d17a3a2b1716d1b028c8b37452b20"),
        },
    },
    "en_US-ryan-medium": {
        "label": "Ryan · US Male (Warm & Friendly)",
        "lang": "en-US",
        "gender": "Male",
        "prefix": "en/en_US/ryan/medium/",
        "sizeMB": 60,
        "files": {
            "en_US-ryan-medium.onnx": (63221984, "33b53106e049f68a51f014e4fa10bf5a04e0f7d6668692dc05228cc4554c1d71"),
            "en_US-ryan-medium.onnx.json": (6382, "be591cbb95711b1513695a8942143bc16237050e"),
        },
    },
    "en_US-joe-medium": {
        "label": "Joe · US Male (Deep & Steady)",
        "lang": "en-US",
        "gender": "Male",
        "prefix": "en/en_US/joe/medium/",
        "sizeMB": 60,
        "files": {
            "en_US-joe-medium.onnx": (63221984, "abf4b998e34045cbd00eaf050de2de620f81ded6eb8b85a24b022a1c2b3f08d2"),
            "en_US-joe-medium.onnx.json": (6284, "90f6ac5044e52f9353bb80d0dd61839b89d89d26"),
        },
    },
    "en_GB-alba-medium": {
        "label": "Alba · UK Female (Crisp & Refined)",
        "lang": "en-GB",
        "gender": "Female",
        "prefix": "en/en_GB/alba/medium/",
        "sizeMB": 60,
        "files": {
            "en_GB-alba-medium.onnx": (63221984, "1f9da809b6da1ef4190bb5dd6cce4f4af803274539e9cf9e0693085150bac3d7"),
            "en_GB-alba-medium.onnx.json": (6295, "c565ce4419b62f4fa428215b8cdc6793b432cc21"),
        },
    },
    "en_GB-alan-medium": {
        "label": "Alan · UK Male (Poised & Classic)",
        "lang": "en-GB",
        "gender": "Male",
        "prefix": "en/en_GB/alan/medium/",
        "sizeMB": 60,
        "files": {
            "en_GB-alan-medium.onnx": (63221984, "149984ff0aedb53d9d5a0051f5ce5d0532bca5237d7a8f16ec624d4d98904dd1"),
            "en_GB-alan-medium.onnx.json": (6251, "6177282f9bd5e3c726811414b76c659e1dad53ca"),
        },
    },
    "hi_IN-pratham-medium": {
        "label": "Pratham · Hindi Male (Natural)",
        "lang": "hi-IN",
        "gender": "Male",
        "prefix": "hi/hi_IN/pratham/medium/",
        "sizeMB": 61,
        "files": {
            "hi_IN-pratham-medium.onnx": (63516050, "169964b0871667f6793416d4b35e97357a68ba1ad01df8580c28048989ee7693"),
            "hi_IN-pratham-medium.onnx.json": (4970, "1633bac3c701633fb4111678e5eaa0d3ad176bc7"),
        },
    },
    "hi_IN-priyamvada-medium": {
        "label": "Priyamvada · Hindi Female (Soft)",
        "lang": "hi-IN",
        "gender": "Female",
        "prefix": "hi/hi_IN/priyamvada/medium/",
        "sizeMB": 61,
        "files": {
            "hi_IN-priyamvada-medium.onnx": (63516050, "aa63bcf2cd493b55a450f280e23cf77f03afc9af7015e6e5acd43b652f166c88"),
            "hi_IN-priyamvada-medium.onnx.json": (4973, "4e876ec43173468ba94ca639b832eb02d25a7360"),
        },
    },
}

HALLUCINATIONS = {
    "thank you",
    "thank you.",
    "thank you for watching",
    "thank you for watching.",
    "thanks for watching",
    "thanks for watching.",
    "subscribe",
    "you",
    "[blank_audio]",
    "(blank audio)",
    "...",
}

ALLOWED_LANGUAGES = {
    "auto", "en", "hi", "hinglish", "pa", "ur", "bn", "ta", "te", "mr", "gu",
    "es", "fr", "de", "ar", "pt", "ru", "it", "ja", "ko", "zh", "nl", "tr", "id",
}


def _file_ok(path, size):
    try:
        return path.is_file() and path.stat().st_size == size
    except OSError:
        return False


def _files_present(folder, files):
    return all(_file_ok(folder / name, size) for name, (size, _) in files.items())


def _stt_dir(folder, model_id):
    return folder / "stt" / model_id


def _stt_path(folder, model_id):
    spec = STT_MODELS.get(model_id)
    if not spec:
        return None
    sub = _stt_dir(folder, model_id)
    if _files_present(sub, spec["files"]):
        return sub
    if model_id in ("base.en", "small.en") and _files_present(folder, spec["files"]):
        return folder
    return None


def _tts_path(folder, voice_id):
    spec = TTS_VOICES.get(voice_id)
    if not spec:
        return None
    sub = folder / "tts" / voice_id
    if _files_present(sub, spec["files"]):
        return sub / f"{voice_id}.onnx"
    if voice_id == "en_US-lessac-medium" and _files_present(folder, spec["files"]):
        return folder / f"{voice_id}.onnx"
    return None


def _resolve_stt(folder, preferred="small"):
    order = []
    if preferred in STT_MODELS:
        order.append(preferred)
    for mid in ("small", "medium", "base", "base.en", "small.en"):
        if mid not in order:
            order.append(mid)
    for mid in order:
        path = _stt_path(folder, mid)
        if path is not None:
            return mid, path, STT_MODELS[mid]["multilingual"]
    # Manual root models need a complete model directory to run offline.
    legacy = STT_MODELS["base.en"]["files"]
    known_model = any(
        _file_ok(folder / name, spec["files"][name][0])
        for spec in STT_MODELS.values()
        for name in ("model.bin", "config.json")
    )
    if not known_model and all((folder / name).is_file() for name in legacy):
        return "custom", folder, False
    return None, None, False


def _resolve_tts(folder, preferred="en_US-lessac-medium"):
    if preferred in TTS_VOICES:
        p = _tts_path(folder, preferred)
        if p:
            return preferred, p
    for vid in TTS_VOICES:
        p = _tts_path(folder, vid)
        if p:
            return vid, p
    return None, None


def ready(folder):
    # Legacy ASSETS exact match (used by tests) OR any installed STT + any installed TTS
    if all(_file_ok(folder / f, v[1]) for f, v in ASSETS.items()):
        return True
    mid, _, _ = _resolve_stt(folder)
    vid, _ = _resolve_tts(folder)
    return bool(mid and vid)


def voice_catalog(folder, stt_model="small", voice_id="en_US-lessac-medium"):
    active_stt, _, _ = _resolve_stt(folder, stt_model)
    active_tts, _ = _resolve_tts(folder, voice_id)
    return {
        "sttReady": active_stt is not None,
        "ttsReady": active_tts is not None,
        "sttModel": active_stt,
        "voiceId": active_tts,
        "sttModels": [
            {
                "id": mid,
                "label": spec["label"],
                "multilingual": spec["multilingual"],
                "sizeMB": spec["sizeMB"],
                "installed": _stt_path(folder, mid) is not None,
            }
            for mid, spec in STT_MODELS.items()
        ],
        "ttsVoices": [
            {
                "id": vid,
                "label": spec["label"],
                "lang": spec["lang"],
                "gender": spec["gender"],
                "sizeMB": spec["sizeMB"],
                "installed": _tts_path(folder, vid) is not None,
            }
            for vid, spec in TTS_VOICES.items()
        ],
    }


def _digest_for(digest, size):
    return hashlib.sha256() if len(digest) == 64 else hashlib.sha1(f"blob {size}\0".encode())


def _matches_digest(path, size, digest):
    if not _file_ok(path, size):
        return False
    h = _digest_for(digest, size)
    with path.open("rb") as f:
        while block := f.read(1024 * 1024):
            h.update(block)
    return h.hexdigest() == digest


def verify_files(folder, stt_model="small", voice_id="en_US-lessac-medium"):
    mid, model_dir, _ = _resolve_stt(folder, stt_model)
    vid, voice_path = _resolve_tts(folder, voice_id)
    if mid == "custom":
        input_status = "Installed (custom)"
    elif model_dir is None:
        input_status = "Missing"
    elif all(
        _matches_digest(model_dir / name, size, digest)
        for name, (size, digest) in STT_MODELS[mid]["files"].items()
    ):
        input_status = f"Installed ({mid})"
    else:
        input_status = f"Corrupted ({mid})"

    if voice_path is None:
        output_status = "Missing"
    elif all(
        _matches_digest(voice_path.parent / name, size, digest)
        for name, (size, digest) in TTS_VOICES[vid]["files"].items()
    ):
        output_status = f"Installed ({vid})"
    else:
        output_status = f"Corrupted ({vid})"

    return f"Input: {input_status} · Output: {output_status}"


async def _download_files(target_dir, repo, prefix, files, emit, label_prefix=""):
    target_dir.mkdir(parents=True, exist_ok=True)
    total = sum(sz for sz, _ in files.values())
    count = 0
    async with httpx.AsyncClient(follow_redirects=True, timeout=180) as client:
        for name, (size, digest) in files.items():
            final = target_dir / name
            tmp = target_dir / (name + ".part")
            h = _digest_for(digest, size)
            if await asyncio.to_thread(_matches_digest, final, size, digest):
                count += size
                emit(dict(status=f"{label_prefix}{name} (verified)", total=total, completed=count))
                continue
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
                            emit(dict(status=f"{label_prefix}{name}", total=total, completed=count + f.tell()))
                        if f.tell() != size:
                            raise ValueError("Unexpected download size.")
                if h.hexdigest() != digest:
                    raise ValueError("Voice asset verification failed: " + name)
                tmp.replace(final)
            except httpx.HTTPStatusError as exc:
                raise ValueError(f"Voice download failed for {name} (HTTP {exc.response.status_code}). Retry from Voice settings.") from exc
            except httpx.RequestError as exc:
                raise ValueError("Could not reach the voice download server. Check your connection and retry.") from exc
            finally:
                tmp.unlink(missing_ok=True)
            count += size
    return True


async def download(folder, emit):
    # Keep the earlier combined download API and retain an existing root Small.en pack.
    assets = ASSETS.copy()
    older = STT_MODELS["small.en"]
    if _file_ok(folder / "model.bin", older["files"]["model.bin"][0]):
        assets.update({name: (older["repo"], *file) for name, file in older["files"].items()})

    groups = {}
    for name, (repo, size, digest) in assets.items():
        groups.setdefault(repo, {})[name] = (size, digest)
    total = sum(size for _, size, _ in assets.values())
    completed = 0

    def report(update):
        emit(dict(status=update["status"], total=total, completed=completed + update["completed"]))

    for repo, files in groups.items():
        prefix = "en/en_US/lessac/medium/" if repo == "rhasspy/piper-voices" else ""
        await _download_files(folder, repo, prefix, files, report)
        completed += sum(size for size, _ in files.values())
    return True


async def download_asset(folder, kind, asset_id, emit, stt_model="small", voice_id="en_US-lessac-medium"):
    if kind == "stt":
        spec = STT_MODELS.get(asset_id)
        if not spec:
            raise ValueError("Unknown speech recognition model.")
        path = _stt_path(folder, asset_id) or _stt_dir(folder, asset_id)
        await _download_files(path, spec["repo"], "", spec["files"], emit)
        return voice_catalog(folder, stt_model, voice_id)
    if kind == "tts":
        spec = TTS_VOICES.get(asset_id)
        if not spec:
            raise ValueError("Unknown output voice.")
        path = _tts_path(folder, asset_id)
        await _download_files(
            path.parent if path else folder / "tts" / asset_id,
            "rhasspy/piper-voices",
            spec["prefix"],
            spec["files"],
            emit,
        )
        return voice_catalog(folder, stt_model, voice_id)
    raise ValueError("Unknown voice asset type.")


def _normalize_samples(samples):
    if samples.size == 0:
        return samples, 0.0, 0.0
    rms = float((samples * samples).mean() ** 0.5)
    peak = float(abs(samples).max())
    # Boost quiet mic captures cleanly without amplifying dead silence
    if 0.003 < peak < 0.65:
        gain = min(10.0, 0.78 / peak)
        samples = (samples * gain).clip(-1.0, 1.0)
    return samples, rms, peak


class Speech:
    def __init__(self):
        self.stt = None
        self.stt_key = None
        self.stt_device = None
        self.cuda_usable = None
        self.tts_cache = {}

    @staticmethod
    def _new_stt(model_dir, device):
        from faster_whisper import WhisperModel

        return WhisperModel(
            str(model_dir),
            device=device,
            compute_type="float16" if device == "cuda" else "int8",
            cpu_threads=max(4, min(8, os.cpu_count() or 4)),
            local_files_only=True,
        )

    def _load_stt(self, model_dir):
        key = str(model_dir)
        if self.stt and self.stt_key == key:
            return
        self.stt = None
        if self.cuda_usable is None:
            try:
                import ctranslate2

                self.cuda_usable = ctranslate2.get_cuda_device_count() > 0
                if self.cuda_usable and sys.platform == "win32":
                    for dll in ("cudnn64_9.dll", "cublas64_12.dll"):
                        ctypes.WinDLL(dll)
            except (ImportError, OSError, RuntimeError):
                self.cuda_usable = False

        if self.cuda_usable:
            try:
                self.stt = self._new_stt(model_dir, "cuda")
                self.stt_key = key
                self.stt_device = "cuda"
                return
            except (OSError, RuntimeError, ValueError):
                self.cuda_usable = False

        self._load_cpu_stt(model_dir)

    def _load_cpu_stt(self, model_dir):
        self.stt = None
        self.stt = self._new_stt(model_dir, "cpu")
        self.stt_device = "cpu"
        self.stt_key = str(model_dir)

    def transcribe(
        self,
        folder,
        data,
        language="auto",
        task="transcribe",
        stt_model="small",
        meta=False,
    ):
        import numpy as np

        mid, model_dir, is_multi = _resolve_stt(folder, stt_model or "small")
        if not model_dir:
            raise ValueError("Download a speech recognition model in Settings → Voice first.")
        raw_samples = (
            np.frombuffer(base64.b64decode(data, validate=True), dtype="<i2").astype(np.float32)
            / 32768.0
        )
        if len(raw_samples) > 16000 * 38:
            raise ValueError("Audio clip too long.")
        samples, rms, peak = _normalize_samples(raw_samples)
        if peak < 0.003 or len(samples) < 2000:
            return {"text": "", "language": "", "probability": 0.0, "model": ""} if meta else ""

        self._load_stt(model_dir)

        lang_norm = str(language or "auto").strip().lower()
        if lang_norm not in ALLOWED_LANGUAGES:
            lang_norm = "auto"
        task_norm = "translate" if str(task).lower() == "translate" and is_multi else "transcribe"

        whisper_lang = None
        initial_prompt = None
        if not is_multi:
            whisper_lang = "en"
        elif lang_norm == "auto":
            whisper_lang = None
        elif lang_norm == "hinglish":
            whisper_lang = None
            initial_prompt = "Hello Kai, please help me. Open YouTube, play music, aaj ka mausam kaisa hai, time kya hua hai, battery kitni hai, news batao."
        else:
            whisper_lang = lang_norm

        def decode(use_vad=True):
            chunks, info = self.stt.transcribe(
                samples,
                language=whisper_lang,
                task=task_norm,
                beam_size=2,
                best_of=2,
                temperature=(0.0, 0.2),
                vad_filter=use_vad,
                vad_parameters=dict(
                    min_silence_duration_ms=450,
                    speech_pad_ms=350,
                    threshold=0.30,
                ) if use_vad else None,
                condition_on_previous_text=False,
                initial_prompt=initial_prompt,
            )
            return " ".join(c.text.strip() for c in chunks).strip(), info

        try:
            text, info = decode(True)
        except (OSError, RuntimeError):
            if self.stt_device != "cuda":
                raise
            self.cuda_usable = False
            self._load_cpu_stt(model_dir)
            text, info = decode(True)

        # If client already gated speech and Silero VAD trimmed it all away, retry once without VAD
        if not text and rms >= 0.004 and len(samples) >= 3200:
            try:
                text, info = decode(False)
            except (OSError, RuntimeError):
                pass

        # Suppress typical Whisper silence hallucinations
        low = re.sub(r"\s+", " ", text.lower()).strip()
        if rms < 0.014 and low in HALLUCINATIONS:
            text = ""
        elif low in ("[blank_audio]", "(blank audio)"):
            text = ""

        if meta:
            return {
                "text": text,
                "language": str(getattr(info, "language", "") or ""),
                "probability": round(float(getattr(info, "language_probability", 0.0) or 0.0), 2),
                "model": mid,
            }
        return text

    def speak(
        self,
        folder,
        text,
        speed=1.0,
        voice_id="en_US-lessac-medium",
        pitch=0.0,
        expressiveness=0.667,
        cadence=0.8,
    ):
        clean_text = str(text or "").strip()
        if not clean_text:
            raise ValueError("Nothing to speak.")
        _, model_path = _resolve_tts(folder, voice_id or "en_US-lessac-medium")
        if not model_path:
            raise ValueError("Download an output voice in Settings → Voice first.")
        from piper import PiperVoice, SynthesisConfig

        key = str(model_path)
        if key not in self.tts_cache:
            # Cap cache at 3 loaded voices so switching among installed EN/HI voices stays instant
            if len(self.tts_cache) >= 3:
                self.tts_cache.pop(next(iter(self.tts_cache)))
            self.tts_cache[key] = PiperVoice.load(key)
        voice = self.tts_cache[key]

        spd = max(0.6, min(1.6, float(speed or 1.0)))
        semi = max(-5.0, min(5.0, float(pitch or 0.0)))
        # Compensate Piper length_scale so Web Audio playbackRate shifts pitch cleanly without altering speed
        pitch_rate = 2.0 ** (semi / 12.0)
        length_scale = max(0.45, min(2.2, pitch_rate / spd))
        noise_scale = max(0.2, min(1.1, float(expressiveness if expressiveness is not None else 0.667)))
        noise_w = max(0.2, min(1.3, float(cadence if cadence is not None else 0.8)))

        out = io.BytesIO()
        with wave.open(out, "wb") as wav:
            voice.synthesize_wav(
                clean_text[:800],
                wav,
                syn_config=SynthesisConfig(
                    length_scale=length_scale,
                    noise_scale=noise_scale,
                    noise_w_scale=noise_w,
                ),
            )
            if wav.getnframes() == 0:
                raise ValueError("Selected voice produced no audio for this text.")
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
                spawned = not self.proc or self.proc.returncode is not None
                if spawned:
                    self.proc = await asyncio.create_subprocess_exec(
                        sys.executable,
                        "-B",
                        str(Path(__file__).with_name("server.py").resolve()),
                        "hands",
                        stdin=asyncio.subprocess.PIPE,
                        stdout=asyncio.subprocess.PIPE,
                        stderr=asyncio.subprocess.DEVNULL,
                        creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
                    )
                p = self.proc
                p.stdin.write(data.encode() + b"\n")
                await p.stdin.drain()
                timeout = 30 if spawned else 15
                landmarks = ...
                for _ in range(20):
                    raw = await asyncio.wait_for(p.stdout.readline(), timeout)
                    if not raw:
                        raise ValueError("Hand tracker closed.")
                    line = raw.decode("utf-8", errors="ignore").strip()
                    if not line:
                        continue
                    if line == "null" or line.startswith("["):
                        landmarks = json.loads(line)
                        break
                    timeout = 15
                if landmarks is ...:
                    raise ValueError("Hand tracker returned no landmarks.")
            except asyncio.CancelledError:
                await self._stop()
                raise
            except (OSError, ValueError, TimeoutError) as exc:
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
