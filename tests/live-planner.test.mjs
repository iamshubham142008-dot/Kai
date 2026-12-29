import assert from "node:assert/strict";
import test from "node:test";
import { installLivePlanner } from "../app/dist/assets/live-planner.js";

function setup(t, respond, changed = true) {
  globalThis.window = {};
  const calls = [];
  let notify;
  const bridge = {
    listen(callback) { notify = callback; return () => { notify = null; }; },
    async call(op, args, id) {
      calls.push({ op, args, id });
      if (op === "liveObserve") return { image: "before", controls: [] };
      if (op === "liveAct") return { changed, observation: { image: "after", controls: [] } };
      if (op === "chat") return respond(args);
      assert.equal(op, "cancel");
    }
  };
  const dispose = installLivePlanner(bridge, { active: "local", providers: [] }, "qwen2.5vl:3b");
  t.after(() => { dispose(); delete globalThis.window; });
  return { calls, stop: () => notify({ event: "liveStopped" }) };
}

test("Live planner verifies the new image before completing", async t => {
  const { calls } = setup(t, ({ image }) => image === "before"
    ? '{"op":"key","key":"Tab"}' : '{"op":"done","summary":"Next field focused"}');
  assert.equal(await window.kaiLiveRun("Focus next field"), "Next field focused");
  assert.deepEqual(calls.map(c => c.op), ["liveObserve", "chat", "liveAct", "chat"]);
});

test("Stop cancels inference and discards late actions", async t => {
  const { calls, stop } = setup(t, () => {
    stop();
    return '{"op":"key","key":"Enter"}';
  });
  await assert.rejects(window.kaiLiveRun("Next"), /stopped/);
  assert.deepEqual(calls.map(c => c.op), ["liveObserve", "chat", "cancel"]);
  assert.equal(calls[1].id, calls[2].id);
});

test("An unchanged window ends the run before a repeated action", async t => {
  const { calls } = setup(t, () => '{"op":"type","text":"hello"}', false);
  assert.match(await window.kaiLiveRun("Enter hello"), /No visible change/);
  assert.equal(calls.filter(c => c.op === "liveAct").length, 1);
});

test("Unknown model operations never reach the controller", async t => {
  const { calls } = setup(t, () => '{"op":"open_app"}');
  await assert.rejects(window.kaiLiveRun("Open"), /unsupported/);
  assert.equal(calls.length, 2);
});
