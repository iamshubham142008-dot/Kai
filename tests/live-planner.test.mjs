import assert from "node:assert/strict";
import test from "node:test";
import { installLivePlanner } from "../app/dist/assets/live-planner.js";

function setup(t, respond, changed = true, act) {
  globalThis.window = {};
  const calls = [];
  let notify;
  const bridge = {
    listen(callback) { notify = callback; return () => { notify = null; }; },
    async call(op, args, id) {
      calls.push({ op, args, id });
      if (op === "liveObserve") return { image: "before", controls: [] };
      if (op === "livePause") return { active: true };
      if (op === "liveNotch" || op === "liveTraceRecord") return { ok: true };
      if (op === "liveAct" && act) return act(args.action);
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

test("Pause cancels a pending model response and allows a revised goal", async t => {
  const { calls } = setup(t, async ({ text }) => {
    if (text.includes("revised goal")) return '{"op":"done","summary":"Ready"}';
    await window.kaiLivePause();
    return '{"op":"key","key":"Enter"}';
  });
  await assert.rejects(window.kaiLiveRun("First goal"), /stopped/);
  assert.equal(await window.kaiLiveRun("revised goal"), "Ready");
  assert.deepEqual(calls.map(c => c.op), ["liveObserve", "chat", "cancel", "livePause", "liveObserve", "chat"]);
});

test("Handoff offers editable context once and never authorizes a window change", async t => {
  const { calls } = setup(t, () => JSON.stringify({
    op: "handoff", summary: "Select Notepad", context: "Enter the total of 42."
  }));
  assert.equal(await window.kaiLiveRun("Transfer total"), "Select Notepad");
  assert.equal(window.kaiLiveTakeHandoff(), "Enter the total of 42.");
  assert.equal(window.kaiLiveTakeHandoff(), "");
  assert.deepEqual(calls.map(c => c.op), ["liveObserve", "chat"]);
});

test("Stale targets get one fresh observation and a new proposed action", async t => {
  let index = 0;
  const { calls } = setup(t, () => JSON.stringify({ op: "invoke", id: "c" + ++index }), true, () => {
    throw Error("Target changed. Observe the window again.");
  });
  const targets = [];
  await assert.rejects(window.kaiLiveRun("Next", (_, view, action) => {
    if (action) targets.push(action.id);
  }), /Target changed/);
  assert.deepEqual(targets, ["c1", "c2"]);
  assert.equal(calls.filter(c => c.op === "liveObserve").length, 2);
});

test("Stable 2.0 supersedes the preview and preview numbers compare numerically", async () => {
  const { compareVersions } = await import("../app/electron/updater.cjs");
  assert.equal(compareVersions("2.0.0", "2.0.0-preview.1"), 1);
  assert.equal(compareVersions("2.0.0-preview.10", "2.0.0-preview.2"), 1);
  assert.equal(compareVersions("2.0.0-preview.1", "1.9.0"), 1);
});

test("Explicit read-only requests block input even when a model proposes typing", async t => {
  const { calls } = setup(t, () => '{"op":"type","text":"Hello Kai"}');
  await assert.rejects(window.kaiLiveRun("Read this. No action needed."), /read-only/);
  assert.deepEqual(calls.map(c => c.op), ["liveObserve", "chat"]);
});

test("A visual change cannot override a control state mismatch", async t => {
  const { calls } = setup(t, () => '{"op":"setValue","id":"field","text":"test"}', true, () => ({
    changed: true, observation: { image: "after", controls: [] },
    outcome: { status: "unverified", evidence: "state_mismatch" }
  }));
  assert.match(await window.kaiLiveRun("Fill the field"), /did not reach/);
  assert.equal(calls.filter(c => c.op === "liveAct").length, 1);
});

test("An already satisfied control can complete without pixel changes", async t => {
  setup(t, ({ image }) => image === "before"
    ? '{"op":"setValue","id":"field","text":"test"}'
    : '{"op":"done","summary":"Field verified"}', false, () => ({
      changed: false, observation: { image: "after", controls: [] },
      outcome: { status: "verified", evidence: "already_satisfied" }
    }));
  assert.equal(await window.kaiLiveRun("Fill the field"), "Field verified");
});

test("A pending wait blocks the following action if the condition was not confirmed", async t => {
  const { calls } = setup(t, () => '{"steps":[{"op":"wait_for","pattern":"Ready"},{"op":"key","key":"Enter"}]}');
  assert.match(await window.kaiLiveRun("Wait for Ready"), /not confirmed/);
  assert.equal(calls.filter(c => c.op === "liveAct").length, 0);
});

test("Live progress distinguishes a verified step from a visual change and finishes the notch", async t => {
  const { calls } = setup(t, ({ image }) => image === "before"
    ? '{"op":"setValue","id":"field","text":"test"}'
    : '{"op":"done","summary":"Updated"}', true, () => ({
      changed: true, observation: { image: "after", controls: [] },
      outcome: { status: "verified", evidence: "control_state" }
    }));
  window.kaiLiveV2 = true;
  const outcomes = [];
  await window.kaiLiveRun("Fill the field", (_, view, action, outcome) => {
    if (outcome) outcomes.push(outcome);
  });
  assert.deepEqual(outcomes, ["verified"]);
  const states = calls.filter(c => c.op === "liveNotch").map(c => c.args);
  assert.equal(states.find(s => s.phase === "acting").meta.step, 1);
  assert.equal(states.at(-1).phase, "done");
  assert.equal(states.at(-1).meta.step, 1);
});
