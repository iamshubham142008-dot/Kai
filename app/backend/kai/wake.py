"""Low-CPU offline wake-word pre-filter for Kai 1.8.0.

Stage 1 (JS DSP voice-band energy + ZCR + duration gate) drops fans, clicks, and silence.
Stage 2 (this module) checks the short 16kHz PCM candidate using Windows built-in
System.Speech constrained phrase grammar (~5-15ms CPU, zero Whisper model invocation).
"""

import base64
import io
import json
import os
import subprocess
import sys
import tempfile
import wave
from pathlib import Path


def _pcm_to_wav_bytes(pcm_bytes, sample_rate=16000):
    buf = io.BytesIO()
    with wave.open(buf, "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(sample_rate)
        wf.writeframes(pcm_bytes)
    return buf.getvalue()


def check_wake_word(pcm_b64, wake_word="Kai", timeout=5.0):
    word = str(wake_word or "Kai").strip()
    if not word or len(word) > 24 or not any(ch.isalpha() for ch in word):
        return dict(ok=True, matched=False, engine="invalid")
    if sys.platform != "win32":
        return dict(ok=False, matched=True, engine="fallback")  # let caller run STT
    script = Path(__file__).with_name("wake_win.ps1")
    if not script.is_file():
        return dict(ok=False, matched=True, engine="fallback")
    try:
        pcm = base64.b64decode(pcm_b64, validate=True)
    except ValueError:
        return dict(ok=True, matched=False, engine="invalid")
    if len(pcm) < 3200 or len(pcm) > 16000 * 2 * 10:
        return dict(ok=True, matched=False, engine="length_gate")
    # ASCII wake word only for en-US System.Speech; non-ASCII falls back to Whisper
    if not word.isascii():
        return dict(ok=False, matched=True, engine="fallback")

    wav_bytes = _pcm_to_wav_bytes(pcm)
    fd, wav_path = tempfile.mkstemp(suffix=".wav", prefix="kai-wake-")
    try:
        with os.fdopen(fd, "wb") as f:
            f.write(wav_bytes)
        sys_root = os.environ.get("SystemRoot", r"C:\Windows")
        ps = os.path.join(sys_root, "System32", "WindowsPowerShell", "v1.0", "powershell.exe")
        proc = subprocess.run(
            [
                ps, "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass",
                "-File", str(script), "-WavPath", wav_path, "-WakeWord", word,
            ],
            capture_output=True,
            timeout=timeout,
            creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
        )
        raw = proc.stdout.decode("utf-8", errors="ignore").strip()
        if not raw:
            return dict(ok=False, matched=True, engine="fallback")
        res = json.loads(raw.splitlines()[-1])
        res["engine"] = "win_speech"
        return res
    except (OSError, subprocess.SubprocessError, ValueError, json.JSONDecodeError):
        return dict(ok=False, matched=True, engine="fallback")
    finally:
        try:
            os.unlink(wav_path)
        except OSError:
            pass
