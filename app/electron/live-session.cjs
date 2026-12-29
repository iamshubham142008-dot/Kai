const path = require("node:path");
const { spawn } = require("node:child_process");
const { createInterface } = require("node:readline");

const WINDOW_ID = /^window:([1-9]\d{0,19}):\d{1,10}$/;
const CONTROL_ACTIONS = new Set(["invoke", "setValue", "scroll"]);
const KEYS = new Set([
  "Enter", "Tab", "Shift+Tab", "Backspace", "Delete", "Space", "Home", "End",
  "PageUp", "PageDown", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight",
]);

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
  if (!control?.actions.includes(action)) throw Error("That control does not support this action.");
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
      const target = control ? controlLabel(control) : "the focused control";
      detail = `${op === "setValue" ? `Set ${target} to` : `Type into ${target}`}\n\n${JSON.stringify(value)}`;
      break;
    }
    case "click":
      if (!fraction(args.x) || !fraction(args.y)) throw Error("Choose a point inside the selected window.");
      command.x = args.x;
      command.y = args.y;
      detail = `Left-click ${Math.round(args.x * 100)}% from the left and ${Math.round(args.y * 100)}% from the top.`;
      break;
    case "key":
      if (!KEYS.has(args.key)) throw Error("That key is unavailable in live control.");
      command.key = args.key;
      detail = `Press ${args.key} in the selected window.`;
      break;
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

function observedChange(before, after) {
  if (windowStateChanged(before, after) || before.image !== after.image) return true;
  const byId = new Map(after.controls.map((control) => [control.id, control]));
  return before.controls.length !== after.controls.length || before.controls.some((control) => {
    const next = byId.get(control.id);
    return !next || JSON.stringify(control) !== JSON.stringify(next);
  });
}

function createLiveSession({
  desktopCapturer, globalShortcut, confirm, onStop, appPath, authorizeProcess,
  spawnProcess = spawn, platform = process.platform, idleMs = 300_000, operationMs = 10_000, settleMs = 200,
}) {
  let current;

  function stop(reason = "Live session ended.") {
    if (!current) return false;
    const session = current;
    current = undefined;
    clearTimeout(session.idle);
    session.abort.abort(Error(reason));
    if (session.escape) {
      try { globalShortcut.unregister("Escape"); } catch {}
    }
    session.helper?.close(Error(reason));
    session.latest = undefined;
    if (session.active) onStop?.(reason);
    return true;
  }

  function ensureCurrent(session) {
    if (current !== session) throw session.abort.signal.reason || Error("Live session ended.");
  }

  function touch(session) {
    clearTimeout(session.idle);
    session.idle = setTimeout(() => {
      if (current === session) stop("Live session expired after inactivity.");
    }, idleMs);
    session.idle.unref?.();
  }

  async function waitFor(session, work, timeoutMessage) {
    ensureCurrent(session);
    const { signal } = session.abort;
    let timer;
    let abort;
    const abortOrTimeout = new Promise((_, reject) => {
      abort = () => reject(signal.reason);
      signal.addEventListener("abort", abort, { once: true });
      if (timeoutMessage) timer = setTimeout(() => reject(Error(timeoutMessage)), operationMs);
    });
    try {
      const result = await Promise.race([abortOrTimeout, Promise.resolve().then(() => {
        ensureCurrent(session);
        return work();
      })]);
      ensureCurrent(session);
      return result;
    } finally {
      clearTimeout(timer);
      signal.removeEventListener("abort", abort);
    }
  }

  async function ask(session, message, detail) {
    const approval = await waitFor(session, () => confirm(message, detail, session.abort.signal));
    if (approval === false) throw Error("Cancelled");
  }

  async function sourceFor(session, capture = false) {
    const size = capture ? 1600 : 0;
    const sources = await waitFor(session, () => desktopCapturer.getSources({
      types: ["window"], thumbnailSize: { width: size, height: size },
    }), "Windows capture timed out.");
    const source = sources.find((entry) => entry.id === session.sourceId);
    if (!source || (capture && (!source.thumbnail || source.thumbnail.isEmpty()))) {
      throw Error("The selected window is unavailable.");
    }
    return source;
  }

  const request = (session, command) => waitFor(session,
    () => session.helper.request({ ...command, hwnd: session.hwnd }), "Windows control timed out.");

  async function nativeState(session) {
    const result = await request(session, { op: "observe" });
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

  async function capture(session) {
    const result = await nativeState(session);
    const source = await sourceFor(session, true);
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
    const session = { sourceId: id, hwnd: match[1], abort: new AbortController() };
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

  function activeSession() {
    const session = current;
    if (!session?.active) throw Error("Start a live session first.");
    if (session.busy) throw Error("Finish the current live request first.");
    return session;
  }

  async function runAction(work) {
    const session = activeSession();
    session.busy = true;
    touch(session);
    try {
      if (session.observing) await session.observing;
      ensureCurrent(session);
      return await work(session);
    } finally {
      session.busy = false;
      if (current === session) touch(session);
    }
  }

  async function loadObservation(session) {
    try {
      const observation = await capture(session);
      ensureCurrent(session);
      session.latest = observation;
      return observation;
    } catch (error) {
      if (current === session) stop(error.message);
      throw error;
    }
  }

  async function observe() {
    const session = activeSession();
    if (session.observing) return session.observing;
    session.observing = loadObservation(session);
    try {
      return await session.observing;
    } finally {
      session.observing = undefined;
    }
  }

  const act = (args) => runAction(async (session) => {
    const previous = session.latest;
    if (!previous) throw Error("Observe the selected window before acting.");
    const { command, detail, control } = actionRequest(args, previous);
    await ask(session, "Allow this live action?", `Window: ${previous.title}\n\n${detail}`);

    session.latest = undefined;
    let performed = false;
    try {
      // The approval dialog can take focus. Restore the approved window before sending input.
      await request(session, { op: "focus", ownerPid: process.pid });
      const before = await capture(session);
      const nextControl = control && before.controls.find((entry) => entry.id === control.id);
      if (windowStateChanged(previous, before) || (control && (!nextControl?.actions.includes(command.op)
        || nextControl.name !== control.name || nextControl.role !== control.role))) {
        throw Error("The selected target changed. Observe the window again before acting.");
      }
      await request(session, command);
      performed = true;
      let settle;
      try {
        await waitFor(session, () => new Promise((resolve) => { settle = setTimeout(resolve, settleMs); }));
      } finally {
        clearTimeout(settle);
      }
      const observation = await capture(session);
      ensureCurrent(session);
      session.latest = observation;
      return { ok: true, changed: observedChange(before, observation), observation };
    } catch (error) {
      if (current !== session) throw error;
      const message = performed ? "The action ran, but Kai couldn't verify it. Live session ended." : error.message;
      stop(message);
      throw Error(message);
    }
  });

  return { start, observe, act, stop, active: () => Boolean(current?.active) };
}

module.exports = { createLiveSession };
