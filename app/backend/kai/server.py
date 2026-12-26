import asyncio
import concurrent.futures
import importlib
import json
import os
import platform
import subprocess
import sys
from pathlib import Path

if not __package__:
    sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from kai import brain, devices
from kai.storage import Store


def send(**message):
    print(json.dumps(message, ensure_ascii=True, allow_nan=False), flush=True)


def diagnostics():
    results = {"Python": platform.python_version(), "IPC": "Connected"}
    for name in (
        "cryptography.fernet",
        "cv2",
        "mediapipe",
        "faster_whisper",
        "piper",
        "onnxruntime",
        "pycaw.pycaw",
        "sqlite3",
    ):
        try:
            importlib.import_module(name)
            results[name] = "OK"
        except Exception as ex:
            results[name] = str(ex)[:150]
    return results


async def main():
    jobs = {}
    folder = Path(os.environ["KAI_HOME"])
    folder.mkdir(parents=True, exist_ok=True)
    voice = folder / "voice"
    init = json.loads(sys.stdin.buffer.readline())
    db = Store(folder / "kai.sqlite", init["key"])
    # Native audio imports can hang on Windows during the next blocking stdin read.
    # Load the optional libraries before starting the read loop, without loading models.
    if sys.platform == "win32":
        for name in ("numpy", "faster_whisper", "piper"):
            try:
                importlib.import_module(name)
            except Exception:
                pass  # Diagnostics reports unavailable libraries.
    hardware = await asyncio.to_thread(devices.hardware, folder)
    tracker = devices.Tracker()
    speech = devices.Speech()
    voice_download = asyncio.Lock()
    audio = concurrent.futures.ThreadPoolExecutor(max_workers=1)
    loop = asyncio.get_running_loop()
    db.event("Local workspace opened")

    def voice_options(p, config=None):
        if config is None:
            config = db.get("config", {})
        return (
            p.get("sttModel") or config.get("sttModel") or "small",
            p.get("voiceId") or config.get("voiceId") or "en_US-lessac-medium",
        )

    async def execute(op, p, emit):
        if op == "init":
            config = db.get("config", {})
            status = devices.voice_catalog(voice, *voice_options(p, config))
            return dict(
                config=config,
                hardware=hardware,
                voice=status["sttReady"] and status["ttsReady"],
                voiceStatus=status,
                forecast=db.get("forecast"),
            )
        if op == "config":
            db.put("config", p)
        elif op == "event":
            db.event(str(p["text"])[:160])
        elif op == "events":
            return db.events()
        elif op == "rows":
            return db.rows()
        elif op == "save":
            db.save(p)
        elif op == "restore":
            db.restore(p["rows"])
        elif op == "delete":
            db.delete(p["id"])
        elif op == "chatLoad":
            return db.chat_load()
        elif op == "chatSave":
            return db.chat_save(p)
        elif op == "chatClear":
            return db.chat_clear()
        elif op == "contextNotes":
            return brain.relevant_memories(db, str(p.get("query") or ""), 1600)
        elif op == "stats":
            return await asyncio.to_thread(devices.stats, folder)
        elif op == "math":
            return brain.math_answer(p["text"])
        elif op == "media":
            return devices.media(p["action"], p.get("value"))
        elif op == "desktop":
            return devices.desktop(
                p.get("action"),
                p.get("x", 0.5),
                p.get("y", 0.5),
                p.get("text", ""),
                p.get("key", ""),
                p.get("direction", "down"),
            )
        elif op == "verify":
            return await brain.status(p["model"])
        elif op in ("chat", "probe"):
            return await brain.answer(op, p, db, hardware, emit)
        elif op == "pull":
            return await brain.stream(op, p, db, hardware, emit)
        elif op == "weather":
            data = await brain.weather(p)
            if "location" in p:
                db.put("forecast", dict(place=p["location"], data=data))
            return data
        elif op == "news":
            return await brain.fetch_news(p)
        elif op == "webSearch":
            return await brain.fetch_web_search(p)
        elif op == "currency":
            return await brain.currency_convert(p)
        elif op == "define":
            return await brain.define_word(p)
        elif op == "clearWeather":
            db.put("forecast", None)
        elif op == "voice":
            async with voice_download:
                return await devices.download(voice, emit)
        elif op == "voiceCatalog":
            return devices.voice_catalog(voice, *voice_options(p))
        elif op == "voiceAsset":
            async with voice_download:
                return await devices.download_asset(
                    voice, str(p.get("kind", "")), str(p.get("id", "")), emit, *voice_options(p)
                )
        elif op == "stt":
            stt_model, _ = voice_options(p)
            return await loop.run_in_executor(
                audio,
                speech.transcribe,
                voice,
                p["data"],
                p.get("language", "auto"),
                p.get("task", "transcribe"),
                stt_model,
                bool(p.get("meta", False)),
            )
        elif op == "tts":
            _, voice_id = voice_options(p)
            return await loop.run_in_executor(
                audio,
                speech.speak,
                voice,
                p["text"],
                p.get("speed", 1.0),
                voice_id,
                p.get("pitch", 0.0),
                p.get("expressiveness", 0.667),
                p.get("cadence", 0.8),
            )
        elif op == "frame":
            return await tracker.frame(p["data"])
        elif op == "release":
            await tracker.stop()
        elif op == "diagnostics":
            proc = await asyncio.create_subprocess_exec(
                sys.executable,
                "-B",
                str(Path(__file__).resolve()),
                "check",
                # On Windows, inheriting the active RPC input pipe can hang startup.
                stdin=asyncio.subprocess.DEVNULL,
                stdout=asyncio.subprocess.PIPE,
                stderr=asyncio.subprocess.DEVNULL,
                creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
            )
            try:
                stdout, _ = await asyncio.wait_for(proc.communicate(), 60)
                lines = [ln for ln in stdout.decode("utf-8", errors="ignore").splitlines() if ln.strip()]
                if not lines:
                    raise ValueError("Diagnostics returned no output.")
                result = json.loads(lines[-1])
            finally:
                if proc.returncode is None:
                    try:
                        proc.kill()
                    except ProcessLookupError:
                        pass
                    await proc.wait()
            result["Database"] = db.db.execute("PRAGMA quick_check").fetchone()[0]
            result["Voice files"] = await asyncio.to_thread(devices.verify_files, voice, *voice_options(p))
            result["Hand model"] = (
                "Installed"
                if Path(__file__).with_name("hand.task").is_file()
                else "Missing"
            )
            return result
        else:
            raise ValueError("Unknown request.")
        return True

    async def handle(i, op, p):
        try:
            result = await execute(op, p, lambda delta: send(id=i, delta=delta))
            send(id=i, result=result)
        except asyncio.CancelledError:
            send(id=i, error="Stopped")
        except Exception as e:
            print(f"{op}: {type(e).__name__}", file=sys.stderr, flush=True)
            message = (
                str(e)
                if isinstance(e, (ValueError, RuntimeError))
                else f"{op} failed ({type(e).__name__}). Check Diagnostics and retry."
            )
            send(id=i, error=message[:250])
        finally:
            jobs.pop(i, None)

    send(ready=True)
    try:
        while line := await asyncio.to_thread(sys.stdin.buffer.readline):
            try:
                m = json.loads(line)
            except ValueError:
                continue
            if not isinstance(m, dict) or "op" not in m:
                continue
            if m["op"] == "cancel":
                task = jobs.get(m["id"])
                if task and not task.cancelling():
                    task.cancel()
            elif m["op"] == "shutdown":
                break
            else:
                jobs[m["id"]] = asyncio.create_task(
                    handle(m["id"], m["op"], m.get("args", {}))
                )
    finally:
        active = list(jobs.values())
        for task in active:
            if not task.cancelling():
                task.cancel()
        await asyncio.gather(*active, return_exceptions=True)
        await tracker.stop()
        db.db.close()
        audio.shutdown(wait=False, cancel_futures=True)


if __name__ == "__main__":
    if sys.argv[1:2] == ["hands"]:
        devices.hands()
    elif sys.argv[1:2] == ["check"]:
        print(json.dumps(diagnostics()))
    else:
        asyncio.run(main())
