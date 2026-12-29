const path = require("node:path");
const { spawn } = require("node:child_process");
const { createInterface } = require("node:readline");

const WINDOW_ID = /^window:([1-9]\d{0,19}):\d{1,10}$/;
const CONTROL_ACTIONS = new Set(["invoke", "setValue", "scroll"]);
const KEYS = new Set([
  "Enter", "Tab", "Shift+Tab", "Backspace", "Delete", "Space", "Home", "End",
  "PageUp", "PageDown", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight",
]);
const NATIVE_STALE_CONTROL = new Set([
  "The selected control is no longer available.",
  "The control is stale. Observe the window again.",
  "The control changed. Observe the window again.",
  "The control is disabled.",
  "The control does not support this action.",
  "The control can no longer be invoked.",
  "The control can no longer be edited.",
  "The control can no longer scroll.",
]);

function staleTarget(message = "The selected target changed.") {
  const error = Error(`${message} Observe the window again before acting.`);
  error.code = "LIVE_STALE_TARGET";
  return error;
}

function label(value) {
  return typeof value === "string"
    ? value.replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, " ").trim().slice(0, 180)
    : "";
}

function createHelper(spawnProcess, appPath, onFailure) {
  const executable = path.join(
    process.env.SystemRoot || "C:\\Windows", "System32", "WindowsPowerShell", "v1.0", "powershell.exe",
  );
  const child = spawnProcess(executable, [
    "-STA", "-NoProfile", "-ExecutionPolicy", "Bypass", "-File",
    path.join(appPath, "backend", "kai", "live.ps1"),
  ], { windowsHide: true, stdio: ["pipe", "pipe", "ignore"] });
  const lines = createInterface({ input: child.stdout, crlfDelay: Infinity });
  let pending;
  let closed = false;

  function close(error = Error("Live session ended.")) {
    if (closed) return;
    closed = true;
    pending?.reject(error);
    pending = undefined;
    lines.close();
    child.stdin.destroy();
    try { child.kill(); } catch {}
  }

  function fail(message) {
    if (closed) return;
    close(Error(message));
    onFailure(message);
  }

  child.once("error", () => fail("Can't start the Windows control helper."));
  child.once("exit", () => fail("Windows control helper stopped."));
  child.stdin.on("error", () => fail("Can't send requests to the Windows control helper."));
  child.stdout.on("error", () => fail("Can't read from the Windows control helper."));
  lines.on("line", (line) => {
    if (closed) return;
    let response;
    try { response = line.length < 400_000 ? JSON.parse(line) : null; } catch {}
    if (!pending || typeof response?.ok !== "boolean") {
      fail("Invalid response from the Windows control helper.");
      return;
    }
    const request = pending;
    pending = undefined;
    if (response.ok) request.resolve(response);
    else request.reject(Error(label(response.error) || "Windows couldn't complete the action."));
  });

  return {
    close,
    request(command) {
      if (closed || pending) throw Error("Windows control helper is unavailable.");
      return new Promise((resolve, reject) => {
        pending = { resolve, reject };
        child.stdin.write(`${JSON.stringify(command)}\n`, "utf8");
      });
    },
  };
}

function fraction(value) {
  return Number.isFinite(value) && value >= 0 && value <= 1;
}

function selectedControl(args, snapshot, action) {
  if (typeof args.id !== "string" || args.id.length > 160) throw Error("Choose an observed control.");
  const control = snapshot.controls.find((entry) => entry.id === args.id);
  if (!control) throw staleTarget("The selected control is no longer in the observation.");
  if (!control.actions.includes(action)) throw Error("That control does not support this action.");
  return control;
}

function actionRequest(args, snapshot) {
  const op = args?.op;
  const command = { op };
  let detail;
  let control;
  switch (op) {
    case "invoke":
      control = selectedControl(args, snapshot, op);
      detail = `Activate ${controlLabel(control)}.`;
      break;
    case "scroll":
      if (args.direction !== "up" && args.direction !== "down") throw Error("Choose scroll up or down.");
      command.direction = args.direction;
      if (args.id !== undefined) control = selectedControl(args, snapshot, op);
      detail = `Scroll ${args.direction} in ${control ? controlLabel(control) : "the selected window"}.`;
      break;
    case "setValue":
    case "type": {
      const value = args.text;
      if (typeof value !== "string" || value.length > 2000 || (op === "type" && !value.length)
        || /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u.test(value.replace(/[\t\n\r]/g, ""))) {
        throw Error("Enter up to 2,000 characters of plain text.");
      }
      command.text = value;
      if (op === "setValue") control = selectedControl(args, snapshot, op);
      const focused = control || snapshot.controls.find((entry) => entry.focused);
      const target = focused ? controlLabel(focused) : "the focused control";
      detail = `${op === "setValue" ? `Set ${target} to` : `Type into ${target}`}\n\n${JSON.stringify(value)}`;
      break;
    }
    case "click":
      if (!fraction(args.x) || !fraction(args.y)) throw Error("Choose a point inside the selected window.");
      command.x = args.x;
      command.y = args.y;
      detail = `Left-click ${Math.round(args.x * 100)}% from the left and ${Math.round(args.y * 100)}% from the top.`;
      break;
    case "key": {
      if (!KEYS.has(args.key)) throw Error("That key is unavailable in live control.");
      command.key = args.key;
      const focused = snapshot.controls.find((entry) => entry.focused);
      detail = `Press ${args.key} ${focused ? `with ${controlLabel(focused)} focused` : "in the selected window"}.`;
      break;
    }
    default:
      throw Error("Unsupported live action.");
  }
  if (control) command.id = control.id;
  return { command, detail, control };
}

function controlLabel(control) {
  return control.name ? `“${control.name}”` : `the ${control.role || "unnamed control"}`;
}

function windowStateChanged(before, after) {
  return before.title !== after.title || before.width !== after.width || before.height !== after.height;
}

// Compare the intended click area so an unrelated clock or title bar repaint
// does not invalidate a stationary button when approval returns focus.
function clickArea(nativeImage, snapshot, point) {
  const image = nativeImage.createFromBuffer(Buffer.from(snapshot.image, "base64"));
  const { width, height } = image.getSize();
  if (!width || !height) throw staleTarget();
  const x = Math.max(0, Math.round(point.x * (width - 1)) - 24);
  const y = Math.max(0, Math.round(point.y * (height - 1)) - 24);
  return image.crop({ x, y, width: Math.min(49, width - x), height: Math.min(49, height - y) }).toBitmap();
}

function targetChanged(previous, before, command, control, nativeImage) {
  if (windowStateChanged(previous, before)) return true;
  if (control) {
    const next = before.controls.find((entry) => entry.id === control.id);
    return !next?.actions.includes(command.op) || next.name !== control.name || next.role !== control.role;
  }
  if (command.op === "click" && nativeImage) {
    return !clickArea(nativeImage, previous, command).equals(clickArea(nativeImage, before, command));
  }
  if (command.op === "click" || command.op === "scroll") return previous.image !== before.image;
  const focused = previous.controls.find((entry) => entry.focused);
  const next = before.controls.find((entry) => entry.focused);
  return focused?.id !== next?.id || focused?.name !== next?.name || focused?.role !== next?.role;
}

function observedChange(before, after) {
  if (windowStateChanged(before, after) || before.image !== after.image) return true;
  const byId = new Map(after.controls.map((control) => [control.id, control]));
  return before.controls.length !== after.controls.length || before.controls.some((control) => {
    const next = byId.get(control.id);
    return !next || JSON.stringify(control) !== JSON.stringify(next);
  });
}

function createLiveSession({
  desktopCapturer, nativeImage, globalShortcut, confirm, onStop, appPath, authorizeProcess,
  spawnProcess = spawn, platform = process.platform, idleMs = 300_000, operationMs = 10_000, settleMs = 200,
}) {
  let current;

  function endSession(reason, notify = true) {
    if (!current) return false;
    const session = current;
    current = undefined;
    clearTimeout(session.idle);
    const error = Error(reason);
    session.abort.abort(error);
    session.action?.abort.abort(error);
    if (session.escape) {
      try { globalShortcut.unregister("Escape"); } catch {}
    }
    session.helper?.close(error);
    session.latest = undefined;
    if (session.active && notify) onStop?.(reason);
    return true;
  }

  function stop(reason = "Live session ended.") {
    return endSession(reason);
  }

  function pause() {
    const session = current;
    const reason = "Live actions paused.";
    if (session && (!session.active || session.action?.nativePending)) {
      stop(session.active ? "Live session ended while pausing a Windows operation." : reason);
    } else if (session) {
      session.observationVersion++;
      session.latest = undefined;
      session.action?.abort.abort(Error(reason));
      session.action = undefined;
      touch(session);
    }
    return { ok: true, active: Boolean(current?.active) };
  }

  function ensureCurrent(session, action) {
    if (current !== session) throw session.abort.signal.reason || Error("Live session ended.");
    action?.abort.signal.throwIfAborted();
  }

  function touch(session) {
    clearTimeout(session.idle);
    session.idle = setTimeout(() => {
      if (current === session) stop("Live session expired after inactivity.");
    }, idleMs);
    session.idle.unref?.();
  }

  async function waitFor(session, work, timeoutMessage, action) {
    ensureCurrent(session, action);
    const { signal } = action?.abort || session.abort;
    let timer;
    let abort;
    const abortOrTimeout = new Promise((_, reject) => {
      abort = () => reject(signal.reason);
      signal.addEventListener("abort", abort, { once: true });
      if (timeoutMessage) timer = setTimeout(() => reject(Error(timeoutMessage)), operationMs);
    });
    try {
      const result = await Promise.race([abortOrTimeout, Promise.resolve().then(() => {
        ensureCurrent(session, action);
        return work();
      })]);
      ensureCurrent(session, action);
      return result;
    } finally {
      clearTimeout(timer);
      signal.removeEventListener("abort", abort);
    }
  }

  async function ask(session, message, detail, action) {
    const { signal } = action?.abort || session.abort;
    const approval = await waitFor(session, () => confirm(message, detail, signal), undefined, action);
    if (approval === false) throw Error("Cancelled");
  }

  async function sourceFor(session, capture = false, action) {
    const size = capture ? 1600 : 0;
    const sources = await waitFor(session, () => desktopCapturer.getSources({
      types: ["window"], thumbnailSize: { width: size, height: size },
    }), "Windows capture timed out.", action);
    const source = sources.find((entry) => entry.id === session.sourceId);
    if (!source || (capture && (!source.thumbnail || source.thumbnail.isEmpty()))) {
      throw Error("The selected window is unavailable.");
    }
    return source;
  }

  const request = (session, command, action) => waitFor(session, async () => {
    if (action) action.nativePending = true;
    try {
      return await session.helper.request({ ...command, hwnd: session.hwnd });
    } catch (error) {
      if (command.id && NATIVE_STALE_CONTROL.has(error.message)) throw staleTarget();
      if (error.message === "The window was resized. Observe it again.") throw staleTarget();
      throw error;
    } finally {
      if (action) action.nativePending = false;
    }
  }, "Windows control timed out.", action);

  async function nativeState(session, action) {
    const result = await request(session, { op: "observe" }, action);
    if (authorizeProcess && (typeof result.processName !== "string" || !result.processName
      || authorizeProcess(result.processName) === false)) {
      throw Error("Control isn't allowed for the selected app.");
    }
    if (!Array.isArray(result.controls) || !Number.isInteger(result.width) || result.width < 1
      || !Number.isInteger(result.height) || result.height < 1) {
      throw Error("The selected window could not be inspected.");
    }
    return result;
  }

  async function capture(session, action) {
    const result = await nativeState(session, action);
    const source = await sourceFor(session, true, action);
    return {
      ok: true,
      title: label(result.title) || label(source.name) || "Selected window",
      controls: result.controls.filter((control) => typeof control?.id === "string").map((control) => ({
        id: control.id,
        name: label(control.name),
        role: label(control.role),
        actions: Array.isArray(control.actions) ? control.actions.filter((action) => CONTROL_ACTIONS.has(action)).sort() : [],
        x: fraction(control.x) ? control.x : null,
        y: fraction(control.y) ? control.y : null,
        focused: control.focused === true,
      })),
      width: result.width,
      height: result.height,
      image: source.thumbnail.toJPEG(80).toString("base64"),
    };
  }

  async function start({ id } = {}) {
    if (platform !== "win32") throw Error("Live control requires Windows.");
    const match = typeof id === "string" && id.match(WINDOW_ID);
    if (!match) throw Error("Choose a window for live control.");
    if (current) throw Error("A live session is already open.");
    const session = { sourceId: id, hwnd: match[1], abort: new AbortController(), observationVersion: 0 };
    current = session;
    touch(session);
    try {
      const source = await sourceFor(session);
      const title = label(source.name) || "Selected window";
      session.escape = globalShortcut.register("Escape", () => {
        if (current === session) stop("Live session stopped with Escape.");
      });
      if (!session.escape) throw Error("Can't start live control because Escape is unavailable.");
      await ask(session, "Start live control for this window?",
        `Window: ${title}\n\nKai can inspect this window. Every action needs your approval. Press Escape or Stop to end the session.`);
      const approved = await sourceFor(session);
      if ((label(approved.name) || "Selected window") !== title) throw Error("The selected window changed. Choose it again.");
      session.helper = createHelper(spawnProcess, appPath, (reason) => {
        if (current === session) stop(reason);
      });
      const result = await nativeState(session);
      ensureCurrent(session);
      session.active = true;
      touch(session);
      return { ok: true, title: label(result.title) || title };
    } catch (error) {
      if (current === session) stop(error.message);
      throw error;
    }
  }

  async function switchWindow({ id } = {}) {
    if (!current?.active) throw Error("Start a live session first.");
    endSession("Live control switched to another window.", false);
    try {
      return await start({ id });
    } catch (error) {
      onStop?.(error.message);
      throw error;
    }
  }

  function activeSession() {
    const session = current;
    if (!session?.active) throw Error("Start a live session first.");
    if (session.action) throw Error("Finish the current live request first.");
    return session;
  }

  async function runAction(work) {
    const session = activeSession();
    const action = { abort: new AbortController() };
    session.action = action;
    touch(session);
    try {
      const observation = session.observing?.promise;
      if (observation) await waitFor(session, () => observation, undefined, action);
      ensureCurrent(session, action);
      return await work(session, action);
    } finally {
      if (session.action === action) session.action = undefined;
      if (current === session && !action.abort.signal.aborted) touch(session);
    }
  }

  async function loadObservation(session, version, prior) {
    try {
      if (prior) await prior;
      const observation = await capture(session);
      ensureCurrent(session);
      if (version === session.observationVersion) session.latest = observation;
      return observation;
    } catch (error) {
      if (current === session) stop(error.message);
      throw error;
    }
  }

  async function observe() {
    const session = activeSession();
    const version = session.observationVersion;
    const prior = session.observing;
    if (prior?.version === version) return prior.promise;
    const observation = { version, promise: loadObservation(session, version, prior?.promise) };
    session.observing = observation;
    try {
      return await observation.promise;
    } finally {
      if (session.observing === observation) session.observing = undefined;
    }
  }

  const act = (args) => runAction(async (session, action) => {
    const previous = session.latest;
    if (!previous) throw Error("Observe the selected window before acting.");
    const { command, detail, control } = actionRequest(args, previous);
    await ask(session, "Allow this live action?", `Window: ${previous.title}\n\n${detail}`, action);
    ensureCurrent(session, action);

    session.latest = undefined;
    let performed = false;
    try {
      // The approval dialog can take focus. Restore the approved window before sending input.
      await request(session, { op: "focus", ownerPid: process.pid }, action);
      const before = await capture(session, action);
      if (targetChanged(previous, before, command, control, nativeImage)) throw staleTarget();
      await request(session, command, action);
      performed = true;
      let settle;
      try {
        await waitFor(session, () => new Promise((resolve) => { settle = setTimeout(resolve, settleMs); }), undefined, action);
      } finally {
        clearTimeout(settle);
      }
      const observation = await capture(session, action);
      ensureCurrent(session, action);
      session.latest = observation;
      return { ok: true, changed: observedChange(before, observation), observation };
    } catch (error) {
      if (current !== session || action.abort.signal.aborted || error.code === "LIVE_STALE_TARGET") throw error;
      const message = performed ? "The action ran, but Kai couldn't verify it. Live session ended." : error.message;
      stop(message);
      throw Error(message);
    }
  });

  return { start, switchWindow, observe, act, pause, stop, active: () => Boolean(current?.active) };
}

module.exports = { createLiveSession };
