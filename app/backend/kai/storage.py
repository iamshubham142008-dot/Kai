"""Only the main worker thread touches SQLite. The parent supplies the user-bound key."""

import json
import sqlite3
import time

from cryptography.fernet import Fernet

KINDS = ("Note", "Fact", "Preference", "Project", "Reminder", "Task", "Timer", "Alarm")


def validate(row):
    if not isinstance(row, dict) or row.get("kind") not in KINDS:
        raise ValueError("Choose a memory category.")
    text = row.get("text")
    if not isinstance(text, str) or not text.strip() or len(text) > 6000:
        raise ValueError("Use 1–6000 characters.")
    raw_due = row.get("due")
    if isinstance(raw_due, bool):
        raise ValueError("Invalid date.")
    due = raw_due or 0
    if type(due) not in (float, int) or not 0 <= due < 32503680000000:
        raise ValueError("Invalid date.")
    pin = row.get("pin", False)
    done = row.get("done", False)
    if pin is None:
        pin = False
    if done is None:
        done = False
    if not isinstance(pin, bool) or not isinstance(done, bool):
        raise ValueError("Invalid memory flag.")
    return dict(
        text=text.strip(),
        kind=row["kind"],
        due=int(due),
        pin=pin,
        done=done,
    )


def sanitize_chat_session(data):
    """Keep persisted chat encrypted, bounded, and free of raw image blobs."""
    if not isinstance(data, dict):
        return dict(version=1, messages=[], summary="", working={})
    raw_messages = data.get("messages")
    messages = []
    if isinstance(raw_messages, list):
        for m in raw_messages[-50:]:
            if not isinstance(m, dict):
                continue
            role = m.get("role")
            if role not in ("user", "assistant"):
                continue
            content = str(m.get("content") or "")[:8000]
            # Older versions saved the password generator's reply as an
            # ordinary unscoped assistant message. Keep it out of restored chat.
            if m.get("ephemeral") is True or (
                role == "assistant" and not m.get("engine")
                and content.startswith("Generated password:\n\n`")
            ):
                continue
            item = dict(role=role, content=content)
            for key, limit in (
                ("id", 80),
                ("localKey", 100),
                ("question", 4000),
                ("engine", 160),
                ("source", 80),
                ("file", 300),
            ):
                val = m.get(key)
                if isinstance(val, str) and val:
                    item[key] = val[:limit]
            for flag in ("error", "hadImage", "parallel", "modelReply", "usedNotes"):
                if m.get(flag) is True:
                    item[flag] = True
            started = m.get("started")
            if type(started) in (int, float) and 0 <= started < 32503680000000:
                item["started"] = int(started)
            goals = m.get("goals")
            if isinstance(goals, list) and goals:
                clean_goals = []
                for g in goals[:8]:
                    if not isinstance(g, dict):
                        continue
                    text = str(g.get("text") or "").strip()[:160]
                    if not text:
                        continue
                    status = g.get("status")
                    if status not in ("pending", "active", "done", "error"):
                        status = "done"
                    entry = dict(text=text, status=status)
                    detail = g.get("detail")
                    if isinstance(detail, str) and detail:
                        entry["detail"] = detail[:180]
                    clean_goals.append(entry)
                if clean_goals:
                    item["goals"] = clean_goals
            messages.append(item)
    summary = str(data.get("summary") or "").strip()[:2500]
    raw_working = data.get("working")
    working = {}
    if isinstance(raw_working, dict):
        for k, v in list(raw_working.items())[:24]:
            if not isinstance(k, str) or len(k) > 40:
                continue
            if k == "newsItems" and isinstance(v, list):
                clean_news = []
                for it in v[:10]:
                    if not isinstance(it, dict):
                        continue
                    title = str(it.get("title") or "").strip()[:140]
                    link = str(it.get("link") or "").strip()[:280]
                    if not title:
                        continue
                    clean_news.append(
                        dict(
                            index=int(it.get("index") or (len(clean_news) + 1)),
                            title=title,
                            source=str(it.get("source") or "").strip()[:50],
                            link=link if link.startswith(("https://", "http://")) else "",
                        )
                    )
                if clean_news:
                    working[k] = clean_news
            elif isinstance(v, (bool, int, float)):
                working[k] = v
            elif isinstance(v, str):
                working[k] = v[:320]
    if len(json.dumps(working)) > 8000:
        working.pop("newsItems", None)
    if len(json.dumps(working)) > 4000:
        working = {}
    return dict(version=1, messages=messages, summary=summary, working=working)


class Store:
    def __init__(self, path, key):
        self.cipher = Fernet(key)
        self.db = sqlite3.connect(path)
        self.db.execute(
            "CREATE TABLE IF NOT EXISTS memories(id INTEGER PRIMARY KEY, value BLOB)"
        )
        self.db.execute(
            "CREATE TABLE IF NOT EXISTS settings(k TEXT PRIMARY KEY, value BLOB)"
        )
        self.db.execute(
            "CREATE TABLE IF NOT EXISTS events(id INTEGER PRIMARY KEY, value BLOB)"
        )
        self.db.execute(
            "CREATE TABLE IF NOT EXISTS access_log(id INTEGER PRIMARY KEY, value BLOB)"
        )
        self.db.execute(
            "CREATE TABLE IF NOT EXISTS knowledge_docs(id TEXT PRIMARY KEY, value BLOB)"
        )
        self.db.execute(
            "CREATE TABLE IF NOT EXISTS file_index(id INTEGER PRIMARY KEY, value BLOB)"
        )
        self.db.execute(
            "CREATE TABLE IF NOT EXISTS undo_batches(id TEXT PRIMARY KEY, value BLOB)"
        )
        self.db.execute(
            "CREATE TABLE IF NOT EXISTS routines(id TEXT PRIMARY KEY, value BLOB)"
        )
        if self.get("check") is None:
            self.put("check", True)

    def seal(self, data):
        return self.cipher.encrypt(json.dumps(data, allow_nan=False).encode())

    def read(self, val):
        return json.loads(self.cipher.decrypt(val))

    def get(self, k, default=None):
        row = self.db.execute("SELECT value FROM settings WHERE k=?", (k,)).fetchone()
        return self.read(row[0]) if row else default

    def put(self, k, v):
        with self.db:
            self.db.execute(
                "INSERT OR REPLACE INTO settings VALUES(?,?)", (k, self.seal(v))
            )

    def event(self, msg):
        with self.db:
            self.db.execute(
                "INSERT INTO events(value) VALUES(?)",
                (self.seal(dict(text=msg, at=int(time.time() * 1000))),),
            )
            self.db.execute(
                "DELETE FROM events WHERE id <= (SELECT MAX(id)-100 FROM events)"
            )

    def events(self):
        return [
            self.read(v)
            for (v,) in self.db.execute("SELECT value FROM events ORDER BY id DESC")
        ]

    def rows(self):
        return sorted(
            [
                dict(id=i, **self.read(v))
                for i, v in self.db.execute("SELECT * FROM memories ORDER BY id DESC")
            ],
            key=lambda x: not x["pin"],
        )

    def save(self, row):
        val = self.seal(validate(row))
        with self.db:
            if row.get("id"):
                if not self.db.execute(
                    "UPDATE memories SET value=? WHERE id=?", (val, int(row["id"]))
                ).rowcount:
                    raise ValueError("Memory no longer exists.")
            else:
                self.db.execute("INSERT INTO memories(value) VALUES(?)", (val,))
        self.event("Saved a memory")

    def delete(self, i):
        with self.db:
            self.db.execute("DELETE FROM memories WHERE id=?", (int(i),))
        self.event("Deleted a memory")

    def restore(self, rows):
        if not isinstance(rows, list) or len(rows) > 2000:
            raise ValueError("Import up to 2,000 items at once.")
        with self.db:
            self.db.executemany(
                "INSERT INTO memories(value) VALUES(?)",
                ((self.seal(validate(row)),) for row in rows),
            )
        self.event("Imported memories")

    def chat_load(self):
        return sanitize_chat_session(self.get("chat_session"))

    def chat_save(self, data):
        session = sanitize_chat_session(data)
        self.put("chat_session", session)
        return session

    def chat_clear(self):
        empty = dict(version=1, messages=[], summary="", working={})
        self.put("chat_session", empty)
        return empty

    def access_add(self, entry):
        row = dict(
            category=str(entry.get("category") or "system")[:24],
            target=str(entry.get("target") or "")[:120],
            detail=str(entry.get("detail") or "")[:240],
            local=entry.get("local") is not False,
            redacted=int(entry.get("redacted") or 0),
            at=int(time.time() * 1000),
        )
        with self.db:
            self.db.execute("INSERT INTO access_log(value) VALUES(?)", (self.seal(row),))
            self.db.execute(
                "DELETE FROM access_log WHERE id <= (SELECT MAX(id)-500 FROM access_log)"
            )
        return row

    def access_list(self, category="", limit=150):
        cat = str(category or "").strip().lower()
        rows = [
            dict(id=i, **self.read(v))
            for i, v in self.db.execute("SELECT id, value FROM access_log ORDER BY id DESC LIMIT 500")
        ]
        if cat and cat != "all":
            rows = [r for r in rows if r.get("category", "").lower() == cat]
        return rows[:max(1, min(500, int(limit or 150)))]

    def access_clear(self):
        with self.db:
            self.db.execute("DELETE FROM access_log")
        return True

    def knowledge_put(self, doc_id, record):
        with self.db:
            self.db.execute(
                "INSERT OR REPLACE INTO knowledge_docs VALUES(?,?)",
                (str(doc_id), self.seal(record)),
            )

    def knowledge_all(self):
        return [
            self.read(v)
            for (v,) in self.db.execute("SELECT value FROM knowledge_docs")
        ]

    def knowledge_get(self, doc_id):
        row = self.db.execute("SELECT value FROM knowledge_docs WHERE id=?", (str(doc_id),)).fetchone()
        return self.read(row[0]) if row else None

    def knowledge_remove(self, doc_id):
        with self.db:
            self.db.execute("DELETE FROM knowledge_docs WHERE id=?", (str(doc_id),))
        return True

    def file_index_save(self, meta, entries):
        with self.db:
            self.db.execute("DELETE FROM file_index")
            self.db.execute("INSERT INTO file_index(id, value) VALUES(1, ?)", (self.seal(meta),))
            # Store in batches of 150 to keep individual Fernet payloads fast & small
            batch_size = 150
            for idx in range(0, len(entries), batch_size):
                self.db.execute(
                    "INSERT INTO file_index(id, value) VALUES(?, ?)",
                    (2 + idx // batch_size, self.seal(entries[idx:idx + batch_size])),
                )

    def file_index_load(self):
        rows = self.db.execute("SELECT id, value FROM file_index ORDER BY id ASC").fetchall()
        if not rows:
            return dict(roots=[], count=0, indexedAt=0), []
        meta = self.read(rows[0][1])
        entries = []
        for _, blob in rows[1:]:
            chunk = self.read(blob)
            if isinstance(chunk, list):
                entries.extend(chunk)
        return meta, entries

    def undo_push(self, batch):
        with self.db:
            self.db.execute(
                "INSERT OR REPLACE INTO undo_batches VALUES(?,?)",
                (batch["id"], self.seal(batch)),
            )
        batches = self.undo_list()
        if len(batches) > 25:
            with self.db:
                for old in batches[25:]:
                    self.db.execute("DELETE FROM undo_batches WHERE id=?", (old["id"],))

    def undo_list(self):
        rows = [
            self.read(v)
            for (v,) in self.db.execute("SELECT value FROM undo_batches")
        ]
        rows.sort(key=lambda b: b.get("at", 0), reverse=True)
        return [
            {k: v for k, v in b.items() if k != "moves"}
            for b in rows
        ]

    def undo_pop(self, batch_id):
        row = self.db.execute("SELECT value FROM undo_batches WHERE id=?", (str(batch_id),)).fetchone()
        if not row:
            return None
        batch = self.read(row[0])
        with self.db:
            self.db.execute("DELETE FROM undo_batches WHERE id=?", (str(batch_id),))
        return batch

    def routines_load(self):
        return [
            self.read(v)
            for (v,) in self.db.execute("SELECT value FROM routines")
        ]

    def routines_save(self, routine):
        with self.db:
            self.db.execute(
                "INSERT OR REPLACE INTO routines VALUES(?,?)",
                (str(routine["id"]), self.seal(routine)),
            )
        return self.routines_load()

    def routines_delete(self, routine_id):
        with self.db:
            self.db.execute("DELETE FROM routines WHERE id=?", (str(routine_id),))
        return self.routines_load()

    def knowledge_chat_load(self, collection="General"):
        all_chats = self.get("knowledge_chats", {})
        col = str(collection or "General").strip()[:40] or "General"
        items = all_chats.get(col, []) if isinstance(all_chats, dict) else []
        return items[-30:] if isinstance(items, list) else []

    def knowledge_chat_save(self, collection, messages):
        all_chats = self.get("knowledge_chats", {})
        if not isinstance(all_chats, dict):
            all_chats = {}
        col = str(collection or "General").strip()[:40] or "General"
        clean = []
        if isinstance(messages, list):
            for m in messages[-30:]:
                if not isinstance(m, dict):
                    continue
                role = m.get("role")
                if role not in ("user", "assistant"):
                    continue
                clean.append(dict(
                    role=role,
                    content=str(m.get("content") or "")[:6000],
                    citations=m.get("citations")[:8] if isinstance(m.get("citations"), list) else [],
                    at=int(m.get("at") or time.time() * 1000),
                ))
        all_chats[col] = clean
        # Cap total stored collections at 20
        if len(all_chats) > 20:
            oldest_key = next(iter(all_chats))
            all_chats.pop(oldest_key, None)
        self.put("knowledge_chats", all_chats)
        return clean

    def knowledge_chat_clear(self, collection="General"):
        all_chats = self.get("knowledge_chats", {})
        if isinstance(all_chats, dict):
            all_chats.pop(str(collection or "General").strip()[:40] or "General", None)
            self.put("knowledge_chats", all_chats)
        return []

    def knowledge_folders_get(self):
        raw = self.get("knowledge_folders", [])
        return raw if isinstance(raw, list) else []

    def knowledge_folders_add(self, folder_path, collection="General"):
        folders = self.knowledge_folders_get()
        norm = str(folder_path or "").strip()
        if not norm:
            return folders
        col = str(collection or "General").strip()[:40] or "General"
        key = norm.lower()
        updated = [f for f in folders if str(f.get("path", "")).lower() != key]
        updated.append(dict(path=norm, collection=col, addedAt=int(time.time() * 1000)))
        updated = updated[-20:]
        self.put("knowledge_folders", updated)
        return updated

    def knowledge_folders_remove(self, folder_path):
        key = str(folder_path or "").strip().lower()
        updated = [f for f in self.knowledge_folders_get() if str(f.get("path", "")).lower() != key]
        self.put("knowledge_folders", updated)
        return updated
