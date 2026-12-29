import json
from pathlib import Path
import sys
import unittest
from unittest.mock import Mock, patch

import httpx

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backend"))
from kai import brain


LARGE, SMALL = brain.MODELS
HARDWARE = {"ramGB": 32, "vram": 8}


class AutomaticRoutingTests(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        self.tags = [LARGE, SMALL]
        self.requests = []
        self.fail_after_chunk = False
        self.store = Mock(get=Mock(return_value={}))
        self.cache = patch.object(brain, "_INSTALLED_MODELS", None)
        self.cache.start()
        self.addCleanup(self.cache.stop)

        factory = httpx.AsyncClient
        self.client = patch.object(httpx, "AsyncClient", side_effect=lambda **options: factory(
            transport=httpx.MockTransport(self.respond), **options
        ))
        self.client.start()
        self.addCleanup(self.client.stop)

    def respond(self, request):
        self.assertEqual(str(request.url.copy_with(path="")), brain.HOST)
        if request.url.path == "/api/tags":
            self.requests.append("tags")
            return httpx.Response(200, json={"models": [{"name": tag} for tag in self.tags]})
        self.assertEqual(request.url.path, "/api/chat")
        payload = json.loads(request.content)
        self.requests.append(payload["model"])
        if payload["model"] not in self.tags:
            return httpx.Response(404, json={"error": "model not found"})
        if self.fail_after_chunk:
            return httpx.Response(200, text='{"message":{"content":"Partial reply"}}\n{"error":"model not found"}\n')
        return httpx.Response(200, json={"message": {"content": "OK"}, "done": True})

    async def answer(self, *, hardware=HARDWARE, **args):
        return await brain.answer("chat", {"text": "Hello Kai", **args}, self.store, hardware, lambda _: None)

    async def test_selects_smaller_model_for_chat_and_larger_for_demanding_tasks(self):
        await self.answer()
        await self.answer(task=True, task_mode="route")
        await self.answer(task=True, task_mode="plan")
        with patch.object(brain, "compress", return_value="compressed"):
            await self.answer(image="image")
        await self.answer(draft=True)
        await self.answer(context={"knowledge": "Document excerpt"})
        self.assertEqual(self.requests, ["tags", SMALL, SMALL, LARGE, LARGE, LARGE, LARGE])

    async def test_uses_smaller_model_when_hardware_recommendation_requires_it(self):
        await self.answer(hardware={"ramGB": 16, "vram": 0}, draft=True)
        self.assertEqual(self.requests, ["tags", SMALL])

    async def test_uses_only_installed_supported_model_and_accepts_official_alias(self):
        alias = "registry.ollama.ai/library/" + brain.ALIAS
        self.tags = [alias, "another-model", LARGE + "-cloud"]
        await self.answer()
        probe = await brain.answer("probe", {"model": "auto"}, self.store, HARDWARE, lambda _: None)
        self.assertEqual(probe["tag"], alias)
        self.assertEqual(self.requests, ["tags", alias, "tags", alias])

    async def test_saved_and_per_request_model_choices_are_pinned(self):
        self.store.get.return_value = {"model": LARGE}
        await self.answer()
        await self.answer(model=SMALL, task=True, task_mode="plan")
        await self.answer(model="auto")
        self.tags = [SMALL]
        await brain.status("auto", hardware=HARDWARE)
        with self.assertRaisesRegex(ValueError, f"{LARGE} is missing"):
            await self.answer()
        self.assertEqual(self.requests, ["tags", LARGE, SMALL, SMALL, "tags"])

    async def test_rechecks_inventory_when_auto_selected_model_disappears(self):
        await self.answer()
        self.tags = [LARGE]
        emitted = []
        answer = await brain.answer("chat", {"text": "Hello Kai"}, self.store, HARDWARE, emitted.append)
        self.assertEqual(answer, "OK")
        self.assertEqual(emitted, ["OK"])
        self.assertEqual(self.requests, ["tags", SMALL, SMALL, "tags", LARGE])

    async def test_model_error_after_streaming_does_not_start_a_second_reply(self):
        self.fail_after_chunk = True
        emitted = []
        with self.assertRaisesRegex(ValueError, "could not find the model"):
            await brain.answer("chat", {"text": "Hello Kai"}, self.store, HARDWARE, emitted.append)
        self.assertEqual(emitted, ["Partial reply"])
        self.assertEqual(self.requests, ["tags", SMALL])

    async def test_unavailable_models_do_not_trigger_inference_or_pulls(self):
        self.tags = [LARGE + "-cloud", "nomic-embed-text:latest"]
        with self.assertRaisesRegex(ValueError, "Download"):
            await self.answer()
        with self.assertRaisesRegex(ValueError, "Unsupported model"):
            await brain.stream("pull", {"model": "auto"}, self.store, HARDWARE, lambda _: None)
        self.assertEqual(self.requests, ["tags"])
