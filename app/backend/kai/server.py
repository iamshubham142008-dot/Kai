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

from kai import brain, devices, files, knowledge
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
    stt_pool = concurrent.futures.ThreadPoolExecutor(max_workers=1)
    tts_pool = concurrent.futures.ThreadPoolExecutor(max_workers=1)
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
            is_fresh = db.get("config") is None
            status = devices.voice_catalog(voice, *voice_options(p, config))
            return dict(
                config=config,
                isFresh=is_fresh,
                hardware=hardware,
                voice=status["sttReady"] and status["ttsReady"],
                voiceStatus=status,
                forecast=db.get("forecast"),
                fileIndex=db.file_index_load()[0],
                knowledgeCount=len(knowledge.list_docs(db)),
                routines=db.routines_load(),
            )
        if op == "config":
            db.put("config", p)
        elif op == "event":
            db.event(str(p["text"])[:160])
        elif op == "events":
            return db.events()
        elif op == "accessLogAdd":
            return db.access_add(p)
        elif op == "accessLog":
            return db.access_list(p.get("category", ""), p.get("limit", 150))
        elif op == "accessLogClear":
            return db.access_clear()
        elif op == "filesListRoots":
            meta, _ = db.file_index_load()
            return meta
        elif op == "filesIndex":
            defaults = p.get("defaultRoots") or {}
            cfg = db.get("config", {})
            chosen = p.get("roots")
            if not isinstance(chosen, list) or not chosen:
                selected_keys = cfg.get("indexedFolders") or ["documents", "downloads", "desktop"]
                chosen = [defaults[k] for k in selected_keys if k in defaults] + list(cfg.get("customIndexFolders") or [])
            meta, entries = await asyncio.to_thread(files.scan_roots, chosen, int(p.get("maxFiles") or 2500))
            db.file_index_save(meta, entries)
            return meta
        elif op == "filesSearch":
            meta, entries = db.file_index_load()
            return await asyncio.to_thread(files.search_entries, meta, entries, str(p.get("query") or ""), int(p.get("limit") or 25))
        elif op == "filesPreviewOrganize":
            defaults = p.get("defaultRoots") or {}
            target = p.get("folder") or defaults.get("downloads") or ""
            if not target:
                raise ValueError("Choose a folder to preview.")
            return await asyncio.to_thread(files.preview_organize, target)
        elif op == "filesApplyOrganize":
            res = await asyncio.to_thread(files.apply_organize_fs, p.get("root", ""), p.get("moves") or [])
            if res.get("batch"):
                db.undo_push(res["batch"])
            return res
        elif op == "filesUndoOrganize":
            batch = db.undo_pop(str(p.get("batchId") or ""))
            if not batch:
                raise ValueError("Undo batch not found or already reverted.")
            return await asyncio.to_thread(files.undo_organize_fs, batch)
        elif op == "filesListUndo":
            return db.undo_list()
        elif op == "knowledgeList":
            return knowledge.list_docs(db)
        elif op == "knowledgeAdd":
            paths = p.get("paths") or ([p["path"]] if p.get("path") else [])
            if not isinstance(paths, list) or not paths:
                raise ValueError("Choose at least one document.")
            added = []
            errors = []
            for fp in paths[:40]:
                try:
                    rec = await asyncio.to_thread(knowledge.build_doc_record, fp)
                    db.knowledge_put(rec["id"], rec)
                    added.append({k: v for k, v in rec.items() if k != "chunks"})
                except Exception as exc:
                    errors.append(dict(path=str(fp), reason=str(exc)[:120]))
            return dict(added=added, errors=errors, docs=knowledge.list_docs(db))
        elif op == "knowledgeAddFolder":
            records, skipped = await asyncio.to_thread(knowledge.scan_folder_records, str(p.get("folder") or ""), int(p.get("maxFiles") or 60))
            added = []
            for rec in records:
                db.knowledge_put(rec["id"], rec)
                added.append({k: v for k, v in rec.items() if k != "chunks"})
            return dict(added=len(added), skipped=skipped[:20], docs=added, allDocs=knowledge.list_docs(db))
        elif op == "knowledgeRemove":
            db.knowledge_remove(str(p.get("id") or ""))
            return knowledge.list_docs(db)
        elif op == "knowledgeSearch":
            docs = db.knowledge_all()
            excerpts = await asyncio.to_thread(
                knowledge.search_docs,
                docs,
                str(p.get("query") or ""),
                int(p.get("limit") or 6),
                p.get("docIds"),
            )
            return dict(excerpts=excerpts, context=knowledge.format_knowledge_context(excerpts))
        elif op == "knowledgeRead":
            doc = db.knowledge_get(str(p.get("id") or ""))
            if not doc:
                raise ValueError("Document not found.")
            return doc
        elif op == "routinesLoad":
            return db.routines_load()
        elif op == "routinesSave":
            return db.routines_save(p)
        elif op == "routinesDelete":
            return db.routines_delete(str(p.get("id") or ""))
        elif op == "briefingData":
            rows = db.rows()
            now_ms = int(__import__("time").time() * 1000)
            end_today = now_ms + 86_400_000
            end_soon = now_ms + 3 * 86_400_000
            tasks = [r for r in rows if r.get("kind") == "Task" and not r.get("done")]
            reminders = [r for r in rows if r.get("due") and not r.get("done") and r["due"] <= end_soon]
            reminders.sort(key=lambda r: r.get("due") or 0)
            overdue = [r for r in reminders if r["due"] < now_ms]
            today_due = [r for r in reminders if now_ms <= r["due"] <= end_today]
            projects = [r for r in rows if r.get("kind") == "Project" and not r.get("done")]
            forecast = db.get("forecast")
            cfg = db.get("config", {})
            suggestions = []
            if overdue:
                suggestions.append(f"{len(overdue)} overdue reminder{'s' if len(overdue) != 1 else ''} waiting.")
            if len(tasks) >= 3:
                suggestions.append(f"You have {len(tasks)} open tasks — pick the top 2 for today.")
            if projects:
                suggestions.append(f"Continue project: {projects[0]['text'].splitlines()[0][:50]}")
            return dict(
                generatedAt=now_ms,
                name=cfg.get("name", ""),
                offline=bool(p.get("offline") or cfg.get("offlineMode")),
                tasks=tasks[:12],
                reminders=reminders[:12],
                overdue=overdue[:12],
                todayDue=today_due[:12],
                projects=projects[:6],
                forecast=forecast,
                recentEvents=db.events()[:8],
                undoBatches=db.undo_list()[:5],
                knowledgeCount=len(knowledge.list_docs(db)),
                fileIndex=db.file_index_load()[0],
                suggestions=suggestions,
            )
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
            cfg = db.get("config", {})
            data = await brain.weather({**p, "offline": cfg.get("offlineMode") is True})
            if "location" in p:
                db.put("forecast", dict(place=p["location"], data=data))
            return data
        elif op == "news":
            if db.get("config", {}).get("offlineMode") is True:
                raise ValueError("Offline mode is enabled. Live news is paused.")
            return await brain.fetch_news(p)
        elif op == "webSearch":
            if db.get("config", {}).get("offlineMode") is True:
                raise ValueError("Offline mode is enabled. Web search is paused.")
            return await brain.fetch_web_search(p)
        elif op == "currency":
            if db.get("config", {}).get("offlineMode") is True:
                raise ValueError("Offline mode is enabled. Live currency conversion is paused.")
            return await brain.currency_convert(p)
        elif op == "define":
            if db.get("config", {}).get("offlineMode") is True:
                raise ValueError("Offline mode is enabled. Dictionary lookup is paused.")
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
                stt_pool,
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
                tts_pool,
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
        stt_pool.shutdown(wait=False, cancel_futures=True)
        tts_pool.shutdown(wait=False, cancel_futures=True)


if __name__ == "__main__":
    if sys.argv[1:2] == ["hands"]:
        devices.hands()
    elif sys.argv[1:2] == ["check"]:
        print(json.dumps(diagnostics()))
    else:
        asyncio.run(main())
