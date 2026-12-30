const test = require("node:test");
const assert = require("node:assert/strict");
const { EventEmitter } = require("node:events");
const { PassThrough } = require("node:stream");
const { createLiveSession } = require("../electron/live-session.cjs");

const sourceId = "window:10984:0";
const otherSourceId = "window:847:0";
const control = { id: "button-1", name: "Next", role: "button", actions: ["invoke"], x: 0.45, y: 0.75 };
const edit = { id: "edit-1", name: "Filter", role: "edit", actions: ["setValue"] };

function fixture(options = {}) {
  const calls = [];
  const state = { title: "Notebook", image: "JPEG", controls: [control], available: true };
  let escape;
  const spawnProcess = (executable, args, spawnOptions) => {
    calls.push(["spawn", executable, args, spawnOptions]);
    const child = new EventEmitter();
    child.stdin = new PassThrough();
    child.stdout = new PassThrough();
    child.kill = () => {
      calls.push(["kill"]);
      child.emit("exit", 1);
    };
    child.stdin.on("data", (buffer) => {
      const command = JSON.parse(buffer.toString("utf8"));
      calls.push(["command", command]);
      const reply = () => ({ ok: true, title: command.hwnd === "847" ? "Other window" : state.title,
        controls: state.controls, width: 800, height: 600, processName: "notepad" });
      const response = options.native ? options.native(command, state, reply) : reply();
      if (response) child.stdout.write(`${JSON.stringify(response)}\n`, "utf8");
    });
    return child;
  };
  const session = createLiveSession({
    appPath: __dirname,
    platform: "win32",
    spawnProcess,
    idleMs: 5000,
    operationMs: 50,
    settleMs: 0,
    desktopCapturer: {
      async getSources(request) {
        calls.push(["sources", request]);
        if (request.thumbnailSize.width) await options.capture?.();
        return [
          { id: otherSourceId, name: "Other window",
            thumbnail: { isEmpty: () => false, toJPEG: () => Buffer.from("other JPEG") } },
          ...(state.available ? [{
            id: sourceId,
            name: state.title,
            thumbnail: { isEmpty: () => false, toJPEG: () => Buffer.from(state.image) },
          }] : []),
        ];
      },
    },
    globalShortcut: {
      register(key, handler) {
        calls.push(["register", key]);
        if (options.escapeUnavailable) return false;
        escape = handler;
        return true;
      },
      unregister(key) { calls.push(["unregister", key]); escape = undefined; },
    },
    async confirm(message, detail, signal) {
      calls.push(["confirm", message, detail, signal]);
      return options.approve?.(message, detail, signal);
    },
    onStop(reason) { calls.push(["stop", reason]); },
    ...options.services,
  });
  return { session, state, calls, pressEscape: () => escape?.() };
}

test("consent precedes capture and each approved action is scoped to the selected HWND", async (t) => {
  const { session, calls } = fixture({
    native(command, state, reply) {
      if (command.op === "invoke") state.controls = [{ ...control, name: "Done" }];
      return reply();
    },
  });
  t.after(() => session.stop());
  assert.deepEqual(await session.start({ id: sourceId }), { ok: true, title: "Notebook" });
  assert.equal(session.active(), true);
  const spawnCall = calls.find(([kind]) => kind === "spawn");
  assert.match(spawnCall[1], /powershell\.exe$/);
  assert.deepEqual(spawnCall[2].slice(0, 5), ["-STA", "-NoProfile", "-ExecutionPolicy", "Bypass", "-File"]);
  assert.match(spawnCall[2][5], /backend[\\/]kai[\\/]live\.ps1$/);
  assert.equal(spawnCall[3].windowsHide, true);
  assert.deepEqual(calls[0][1], { types: ["window"], thumbnailSize: { width: 0, height: 0 } });
  assert.deepEqual(calls.slice(0, 5).map(([kind]) => kind), ["sources", "register", "confirm", "sources", "spawn"]);

  const first = await session.observe();
  assert.equal(first.image, Buffer.from("JPEG").toString("base64"));
  assert.equal(first.width, 800);
  assert.equal(first.height, 600);
  assert.deepEqual(first.controls, [{ ...control, focused: false }]);
  const actionBeginning = calls.length;
  const result = await session.act({ op: "invoke", id: control.id, hwnd: "1" });
  assert.equal(result.changed, true);
  assert.deepEqual(result.outcome, { status: "observed_change", evidence: "structure", attempts: 1 });
  assert.equal(result.observation.controls[0].name, "Done");
  const actionCalls = calls.slice(actionBeginning);
  assert.deepEqual(actionCalls[0].slice(0, 3), ["confirm", "Allow this live action?", "Window: Notebook\n\nActivate “Next”."]);
  assert.deepEqual(actionCalls.filter(([kind]) => kind === "command").map(([, request]) => request), [
    { op: "focus", ownerPid: process.pid, hwnd: "10984" }, { op: "observe", hwnd: "10984" },
    { op: "invoke", id: control.id, hwnd: "10984" }, { op: "observe", hwnd: "10984" },
  ]);
});

test("reports a pixel change and an unchanged observation", async (t) => {
  const { session } = fixture({
    native(command, state, reply) {
      if (command.key === "Enter") state.image = "updated JPEG";
      return reply();
    },
  });
  t.after(() => session.stop());
  await session.start({ id: sourceId });
  await session.observe();
  const unchanged = await session.act({ op: "key", key: "Tab" });
  assert.equal(unchanged.changed, false);
  assert.deepEqual(unchanged.outcome, { status: "unverified", evidence: "no_change", attempts: 1 });
  const changed = await session.act({ op: "key", key: "Enter" });
  assert.equal(changed.changed, true);
  assert.deepEqual(changed.outcome, { status: "observed_change", evidence: "visual", attempts: 1 });
});

test("uses matched control state even if the screenshot is unchanged and keeps native values private", async (t) => {
  let alreadySatisfied = false;
  const { session, state } = fixture({
    native(command, state, reply) {
      if (command.op === "setValue") return { ok: true, dispatched: !alreadySatisfied };
      if (command.verifyAction) return { ...reply(), verification: {
        status: alreadySatisfied ? "already_satisfied" : "matched", privateValue: "local field text",
      } };
      return reply();
    },
  });
  t.after(() => session.stop());
  state.controls = [edit];
  await session.start({ id: sourceId });
  await session.observe();
  const action = { op: "setValue", id: edit.id, text: "Report" };
  const result = await session.act(action);
  assert.equal(result.changed, true);
  assert.deepEqual(result.outcome, { status: "verified", evidence: "control_state", attempts: 1 });
  assert.doesNotMatch(JSON.stringify(result), /privateValue|local field text/);
  alreadySatisfied = true;
  const repeated = await session.act(action);
  assert.equal(repeated.changed, false);
  assert.deepEqual(repeated.outcome, { status: "verified", evidence: "already_satisfied", attempts: 0 });
});

test("retries a confirmed unchanged Smart Confirm edit once and blocks duplicate planner dispatches", async (t) => {
  const { session, state, calls } = fixture({
    native(command, state, reply) {
      if (command.verifyAction) return { ...reply(), verification: { status: "unchanged", retryable: true } };
      return reply();
    },
  });
  t.after(() => session.stop());
  state.controls = [edit];
  session.setOptions({ controlMode: "smart" });
  await session.start({ id: sourceId });
  await session.observe();
  const args = { action: { op: "setValue", id: edit.id, text: "Report" }, runId: "planner", planRevision: 5, seq: 1 };
  const result = await session.act(args);
  assert.deepEqual(result.outcome, { status: "unverified", evidence: "state_mismatch", attempts: 2 });
  await assert.rejects(session.act(args), /already dispatched/);
  assert.deepEqual(calls.filter(([kind, command]) => kind === "command" && command.op === "setValue").map(([, command]) => command), [
    { ...args.action, allowRetry: true, hwnd: "10984" }, { ...args.action, retry: true, hwnd: "10984" },
  ]);
  assert.equal(calls.filter(([kind]) => kind === "confirm").length, 1);
});

test("reports verification when a Smart Confirm retry applies the requested value", async (t) => {
  let matched = false;
  const { session, state } = fixture({
    native(command, state, reply) {
      if (command.retry) matched = true;
      if (command.verifyAction) return { ...reply(), verification: { status: matched ? "matched" : "unchanged", retryable: !matched } };
      return reply();
    },
  });
  t.after(() => session.stop());
  state.controls = [edit];
  session.setOptions({ controlMode: "smart" });
  await session.start({ id: sourceId });
  await session.observe();
  const result = await session.act({ op: "setValue", id: edit.id, text: "Report" });
  assert.deepEqual(result.outcome, { status: "verified", evidence: "control_state", attempts: 2 });
});

test("a queued action requires explicit approval with Smart Confirm enabled", async (t) => {
  const { session, state, calls } = fixture({
    approve(message) {
      return message === "Allow this live action?" ? false : undefined;
    },
  });
  t.after(() => session.stop());
  state.controls = [edit];
  session.setOptions({ controlMode: "smart" });
  await session.start({ id: sourceId });
  await session.observe();

  const action = { op: "setValue", id: edit.id, text: "Report" };
  await assert.rejects(session.act({ action, requireApproval: true }), /Cancelled/);
  assert.equal(calls.filter(([kind]) => kind === "confirm").length, 2);
  assert.equal(calls.some(([kind, command]) => kind === "command" && command.op === "setValue"), false);
  assert.equal(session.getOptions().controlMode, "smart");
});

test("requires unchanged UI and low-risk Smart Confirm consent for an automatic retry", async (t) => {
  for (const scenario of ["always", "consequential", "message field", "changed view", "mismatch", "unavailable", "toggle"]) {
    await t.test(scenario, async (t) => {
      const { session, state, calls } = fixture({
        native(command, state, reply) {
          if (scenario === "changed view" && command.op === "setValue") state.image = "updated JPEG";
          if (command.verifyAction) return { ...reply(), verification: {
            status: ["mismatch", "unavailable"].includes(scenario) ? scenario : "unchanged", retryable: true,
          } };
          return reply();
        },
      });
      t.after(() => session.stop());
      const target = scenario === "toggle" ? { ...control, actions: ["toggle"] } : { ...edit };
      if (scenario === "consequential") target.name = "Delete";
      if (scenario === "message field") target.name = "Compose message";
      state.controls = [target];
      session.setOptions({ controlMode: scenario === "always" ? "always" : "smart" });
      await session.start({ id: sourceId });
      await session.observe();
      const action = scenario === "toggle" ? { op: "toggle", id: target.id } : { op: "setValue", id: target.id, text: "Report" };
      const result = await session.act(action);
      assert.equal(result.outcome.status, "unverified");
      assert.equal(result.outcome.attempts, 1);
      assert.equal(calls.some(([kind, command]) => kind === "command" && command.retry), false);
      assert.equal(calls.filter(([kind]) => kind === "confirm").length, ["always", "consequential"].includes(scenario) ? 2 : 1);
    });
  }
});

test("an action waits for an in-progress preview and uses its observation", async (t) => {
  let finishPreview;
  const preview = new Promise((resolve) => { finishPreview = resolve; });
  let captures = 0;
  const { session, calls } = fixture({ capture: () => ++captures === 1 ? preview : undefined });
  t.after(() => session.stop());
  await session.start({ id: sourceId });
  const observing = session.observe();
  const acting = session.act({ op: "key", key: "Enter" });
  await Promise.resolve();
  assert.equal(calls.filter(([kind]) => kind === "confirm").length, 1);
  finishPreview();
  assert.equal((await observing).title, "Notebook");
  assert.equal((await acting).changed, false);
  assert.equal(calls.filter(([kind]) => kind === "confirm").length, 2);
});

test("a denied action or invalid target sends no input", async (t) => {
  const { session, calls } = fixture({
    approve(message) {
      if (message === "Allow this live action?") throw Error("Cancelled");
    },
  });
  t.after(() => session.stop());
  await assert.rejects(session.start({ id: "screen:4:0" }), /Choose a window/);
  await session.start({ id: sourceId });
  await assert.rejects(session.act({ op: "key", key: "Enter" }), /Observe/);
  await session.observe();
  const before = calls.length;
  await assert.rejects(session.act({ op: "key", key: "Alt+Tab" }), /key is unavailable/);
  await assert.rejects(session.act({ op: "click", x: 1.1, y: 0.5 }), /inside the selected window/);
  await assert.rejects(session.act({ op: "invoke", id: "not-observed" }), { code: "LIVE_STALE_TARGET" });
  await assert.rejects(session.act({ op: "invoke", id: control.id }), /Cancelled/);
  assert.deepEqual(calls.slice(before).map(([kind]) => kind), ["confirm"]);
  assert.equal(session.active(), true);
});

test("Escape aborts consent, kills the helper, and blocks stale work", async () => {
  let finishApproval;
  let approvalSignal;
  const { session, calls, pressEscape } = fixture({
    approve(message, detail, signal) {
      if (message !== "Allow this live action?") return;
      approvalSignal = signal;
      return new Promise((resolve) => { finishApproval = resolve; });
    },
  });
  await session.start({ id: sourceId });
  await session.observe();
  const result = session.act({ op: "type", text: "Do not enter" });
  await Promise.resolve();
  await assert.rejects(session.observe(), /current live request/);
  pressEscape();
  await assert.rejects(result, /stopped with Escape/);
  assert.equal(approvalSignal.aborted, true);
  finishApproval();
  await Promise.resolve();
  assert.equal(calls.some(([, command]) => command?.op === "focus" || command?.op === "type"), false);
  assert.equal(session.active(), false);
  assert.equal(session.stop(), false);
  assert.deepEqual(calls.slice(-3).map(([kind]) => kind), ["unregister", "kill", "stop"]);
});

test("pause aborts the approval and requires a fresh observation before the next action", async (t) => {
  let approvePaused;
  let approvalSignal;
  let approvalOpened;
  const opened = new Promise((resolve) => { approvalOpened = resolve; });
  const { session, calls } = fixture({
    approve(message, detail, signal) {
      if (message !== "Allow this live action?" || approvalSignal) return;
      approvalSignal = signal;
      approvalOpened();
      return new Promise((resolve) => { approvePaused = resolve; });
    },
  });
  t.after(() => session.stop());
  await session.start({ id: sourceId });
  await session.observe();
  const paused = session.act({ op: "type", text: "Retired approval" });
  await opened;
  assert.deepEqual(session.pause(), { ok: true, active: true });
  assert.equal(approvalSignal.aborted, true);
  const fresh = session.observe();
  approvePaused(true);
  await assert.rejects(paused, /Live actions paused/);
  assert.equal((await fresh).title, "Notebook");
  await session.act({ op: "key", key: "Enter" });
  assert.equal(calls.some(([, command]) => command?.op === "type"), false);
  assert.equal(calls.filter(([kind]) => kind === "spawn").length, 1);
  assert.equal(calls.some(([kind]) => kind === "stop"), false);
});

test("pause cancels an action queued behind an observation immediately", async (t) => {
  let finishPreview;
  const preview = new Promise((resolve) => { finishPreview = resolve; });
  let captures = 0;
  const { session, calls } = fixture({ capture: () => ++captures === 1 ? preview : undefined });
  t.after(() => session.stop());
  await session.start({ id: sourceId });
  const observing = session.observe();
  const acting = session.act({ op: "key", key: "Enter" });
  assert.equal(session.pause().active, true);
  await assert.rejects(acting, /Live actions paused/);
  finishPreview();
  await observing;
  await assert.rejects(session.act({ op: "key", key: "Enter" }), /Observe the selected window/);
  assert.equal(calls.filter(([kind]) => kind === "confirm").length, 1);
  assert.equal((await session.observe()).title, "Notebook");
  assert.equal(captures, 2);
});

test("pause during an approved action's capture blocks the native input", async (t) => {
  let finishCapture;
  let startCapture;
  const captureStarted = new Promise((resolve) => { startCapture = resolve; });
  const blockedCapture = new Promise((resolve) => { finishCapture = resolve; });
  let captures = 0;
  const { session, calls } = fixture({
    capture() {
      if (++captures !== 2) return;
      startCapture();
      return blockedCapture;
    },
  });
  t.after(() => session.stop());
  await session.start({ id: sourceId });
  await session.observe();
  const acting = session.act({ op: "invoke", id: control.id });
  await captureStarted;
  assert.equal(session.pause().active, true);
  await assert.rejects(acting, /Live actions paused/);
  await session.observe();
  finishCapture();
  assert.equal(calls.some(([, command]) => command?.op === "invoke"), false);
});

test("pause ends the session when the helper has an action dispatch outstanding", async () => {
  let nativeStarted;
  const dispatched = new Promise((resolve) => { nativeStarted = resolve; });
  const { session, calls } = fixture({
    native(command, state, reply) {
      if (command.op !== "key") return reply();
      nativeStarted();
    },
  });
  await session.start({ id: sourceId });
  await session.observe();
  const acting = session.act({ op: "key", key: "Enter" });
  await dispatched;
  assert.deepEqual(session.pause(), { ok: true, active: false });
  await assert.rejects(acting, /ended while pausing/);
  assert.deepEqual(calls.slice(-3).map(([kind]) => kind), ["unregister", "kill", "stop"]);
});

test("switching cancels the prior action and grants a new window fresh approval", async (t) => {
  let finishApproval;
  let actionSignal;
  const { session, calls } = fixture({
    approve(message, detail, signal) {
      if (message !== "Allow this live action?") return;
      actionSignal = signal;
      return new Promise((resolve) => { finishApproval = resolve; });
    },
  });
  t.after(() => session.stop());
  await session.start({ id: sourceId });
  await session.observe();
  const actionResult = assert.rejects(session.act({ op: "key", key: "Enter" }), /switched to another window/);
  await Promise.resolve();
  const switching = session.switchWindow({ id: otherSourceId });
  assert.equal(actionSignal.aborted, true);
  finishApproval(true);
  await actionResult;
  assert.deepEqual(await switching, { ok: true, title: "Other window" });
  assert.equal(session.active(), true);
  assert.equal(calls.some(([kind]) => kind === "stop"), false);
  const nextApproval = calls.findIndex(([kind, , detail]) => kind === "confirm" && detail.startsWith("Window: Other window"));
  const firstKill = calls.findIndex(([kind]) => kind === "kill");
  const firstNewCommand = calls.findIndex(([kind, command]) => kind === "command" && command.hwnd === "847");
  assert.ok(firstKill < nextApproval && nextApproval < firstNewCommand);
  assert.equal(calls.some(([, command]) => command?.op === "key"), false);
  assert.equal((await session.observe()).title, "Other window");
});

test("a denied window switch emits one stop notification and leaves no session active", async () => {
  const { session, calls } = fixture({
    approve(message, detail) {
      if (detail.startsWith("Window: Other window")) return false;
    },
  });
  await session.start({ id: sourceId });
  await assert.rejects(session.switchWindow({ id: otherSourceId }), /Cancelled/);
  assert.equal(session.active(), false);
  assert.deepEqual(calls.filter(([kind]) => kind === "stop"), [["stop", "Cancelled"]]);
  assert.equal(calls.filter(([kind]) => kind === "spawn").length, 1);
});

test("start fails closed without Escape or app authorization", async () => {
  const unavailable = fixture({ escapeUnavailable: true });
  await assert.rejects(unavailable.session.start({ id: sourceId }), /Escape is unavailable/);
  assert.equal(unavailable.calls.some(([kind]) => kind === "spawn" || kind === "confirm" || kind === "unregister"), false);

  const denied = fixture({ services: { authorizeProcess: () => false } });
  await assert.rejects(denied.session.start({ id: sourceId }), /isn't allowed/);
  assert.equal(denied.session.active(), false);
  assert.deepEqual(denied.calls.slice(-2).map(([kind]) => kind), ["unregister", "kill"]);
});

test("changing the approved window or control requires re-observation without sending input", async (t) => {
  const { session, calls } = fixture({
    native(command, state, reply) {
      if (command.op === "focus") state.controls = [{ ...control, name: "Close" }];
      return reply();
    },
  });
  t.after(() => session.stop());
  await session.start({ id: sourceId });
  await session.observe();
  await assert.rejects(session.act({ op: "invoke", id: control.id }), { code: "LIVE_STALE_TARGET" });
  assert.equal(calls.some(([, command]) => command?.op === "invoke"), false);
  assert.equal(session.active(), true);
  await assert.rejects(session.act({ op: "invoke", id: control.id }), /Observe the selected window/);
  assert.equal((await session.observe()).controls[0].name, "Close");
});

test("a control rejected as stale by UI Automation is recoverable", async (t) => {
  let stale = true;
  const { session } = fixture({
    native(command, state, reply) {
      if (command.op === "invoke" && stale) {
        stale = false;
        return { ok: false, error: "The selected control is no longer available." };
      }
      return reply();
    },
  });
  t.after(() => session.stop());
  await session.start({ id: sourceId });
  await session.observe();
  await assert.rejects(session.act({ op: "invoke", id: control.id }), { code: "LIVE_STALE_TARGET" });
  assert.equal(session.active(), true);
  await session.observe();
  assert.equal((await session.act({ op: "invoke", id: control.id })).ok, true);
});

test("a coordinate click or keyboard target changed after approval is blocked", async (t) => {
  const { session, calls } = fixture({
    native(command, state, reply) {
      if (command.op === "focus") {
        state.image = "new image";
        state.controls = [{ ...control, focused: !state.controls[0].focused }];
      }
      return reply();
    },
  });
  t.after(() => session.stop());
  await session.start({ id: sourceId });
  await session.observe();
  await assert.rejects(session.act({ op: "click", x: 0.45, y: 0.75 }), { code: "LIVE_STALE_TARGET" });
  await session.observe();
  await assert.rejects(session.act({ op: "key", key: "Enter" }), { code: "LIVE_STALE_TARGET" });
  assert.equal(calls.some(([, command]) => ["click", "key"].includes(command?.op)), false);
});

test("a missing capture stops the session without falling back to another window", async () => {
  const { session, state } = fixture();
  await session.start({ id: sourceId });
  state.available = false;
  await assert.rejects(session.observe(), /selected window is unavailable/);
  assert.equal(session.active(), false);
});

test("a native timeout or idle expiry releases the helper and stop shortcut", async () => {
  const timedOut = fixture({ native: () => undefined, services: { operationMs: 10 } });
  await assert.rejects(timedOut.session.start({ id: sourceId }), /control timed out/);
  assert.deepEqual(timedOut.calls.slice(-2).map(([kind]) => kind), ["unregister", "kill"]);

  let resolveStop;
  const stopped = new Promise((resolve) => { resolveStop = resolve; });
  const idle = fixture({ services: { idleMs: 25, onStop: resolveStop } });
  await idle.session.start({ id: sourceId });
  const polling = setInterval(() => idle.session.observe().catch(() => {}), 3);
  try {
    assert.match(await stopped, /expired after inactivity/);
  } finally {
    clearInterval(polling);
  }
  assert.ok(idle.calls.filter(([, command]) => command?.op === "observe").length > 1);
  assert.equal(idle.session.active(), false);
  assert.deepEqual(idle.calls.slice(-2).map(([kind]) => kind), ["unregister", "kill"]);
});
