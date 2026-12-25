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
