import json
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import httpx
from cryptography.fernet import Fernet

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backend"))
from kai import brain
from kai.storage import Store


class MemoryContextTests(unittest.IsolatedAsyncioTestCase):
    async def test_local_context_persists_respects_toggle_and_deletion(self):
        with tempfile.TemporaryDirectory() as folder:
            path, key = Path(folder) / "kai.sqlite", Fernet.generate_key()
            db = Store(path, key)
            db.put("config", {"context": True})
            db.save({"kind": "Preference", "text": "Use concise explanations", "pin": False})
            db.save({"kind": "Project", "text": "Orion uses Python", "pin": False})
            db.save({"kind": "Project", "text": "Garden uses compost", "pin": False})
            db.db.close()
            db = Store(path, key)
            requests = []

            def respond(request):
                requests.append(json.loads(request.content))
                return httpx.Response(200, json={"message": {"content": "OK"}, "done": True})

            factory = httpx.AsyncClient
            async def chat(**kwargs):
                with patch.object(httpx, "AsyncClient", side_effect=lambda **kw: factory(
                    transport=httpx.MockTransport(respond), **kw
                )):
                    await brain.stream("chat", {"text": "Help with Orion", **kwargs}, db,
                                       {"ramGB": 16, "vram": 0}, lambda _: None)
                return requests[-1]["messages"][0]["content"]

            try:
                context = await chat()
                self.assertIn("Use concise explanations", context)
                self.assertIn("Orion uses Python", context)
                self.assertNotIn("Garden uses compost", context)
                # The existing shared search interface does not gain unrelated preferences.
                self.assertNotIn("Use concise explanations", brain.relevant_memories(db, "Orion"))
                db.delete(next(row["id"] for row in db.rows() if row["kind"] == "Preference"))
                self.assertNotIn("Use concise explanations", await chat())
                db.put("config", {"context": False})
                self.assertNotIn("Orion uses Python", await chat())
                db.put("config", {"context": True})
                for mode in ({"probe": True}, {"draft": True}, {"task": True}, {"suggest": True}):
                    self.assertNotIn("Orion uses Python", await chat(**mode))
            finally:
                db.db.close()

    def test_completed_pinned_rows_and_budget(self):
        class Rows:
            def rows(self):
                return [
                    {"kind": "Task", "text": "finished", "pin": True, "done": True},
                    {"kind": "Note", "text": "x" * 320, "pin": True},
                    {"kind": "Project", "text": "Orion", "pin": False},
                ]

        result = brain.relevant_memories(Rows(), "Orion", 40, include_preferences=True)
        self.assertEqual(result, "- [Project] Orion")


if __name__ == "__main__":
    unittest.main()
