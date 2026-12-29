const test = require("node:test");
const assert = require("node:assert/strict");
const { EventEmitter } = require("node:events");
const { PassThrough } = require("node:stream");
const { createLiveSession } = require("../electron/live-session.cjs");

const sourceId = "window:10984:0";
const control = { id: "button-1", name: "Next", role: "button", actions: ["invoke"], x: 0.45, y: 0.75 };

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
      const reply = () => ({ ok: true, title: state.title, controls: state.controls, width: 800, height: 600, processName: "notepad" });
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
          { id: "window:847:0", name: "Other window", thumbnail: { toJPEG() { throw Error("Unexpected capture"); } } },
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
  assert.equal((await session.act({ op: "key", key: "Tab" })).changed, false);
  assert.equal((await session.act({ op: "key", key: "Enter" })).changed, true);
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
  await assert.rejects(session.act({ op: "invoke", id: "not-observed" }), /does not support/);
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

test("start fails closed without Escape or app authorization", async () => {
  const unavailable = fixture({ escapeUnavailable: true });
  await assert.rejects(unavailable.session.start({ id: sourceId }), /Escape is unavailable/);
  assert.equal(unavailable.calls.some(([kind]) => kind === "spawn" || kind === "confirm" || kind === "unregister"), false);

  const denied = fixture({ services: { authorizeProcess: () => false } });
  await assert.rejects(denied.session.start({ id: sourceId }), /isn't allowed/);
  assert.equal(denied.session.active(), false);
  assert.deepEqual(denied.calls.slice(-2).map(([kind]) => kind), ["unregister", "kill"]);
});

test("changing the approved window or control prevents action", async () => {
  const { session, calls } = fixture({
    native(command, state, reply) {
      if (command.op === "focus") state.controls = [{ ...control, name: "Close" }];
      return reply();
    },
  });
  await session.start({ id: sourceId });
  await session.observe();
  await assert.rejects(session.act({ op: "invoke", id: control.id }), /target changed/);
  assert.equal(calls.some(([, command]) => command?.op === "invoke"), false);
  assert.equal(session.active(), false);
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
