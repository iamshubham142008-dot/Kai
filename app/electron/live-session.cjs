const path = require("node:path");
const { spawn } = require("node:child_process");
const { createInterface } = require("node:readline");

const { ExecutionGate, TraceStore, createWindowBinding } = require("./execution-gate.cjs");
const { isMessageFieldControl, requiresApproval } = require("./consent.cjs");
const { buildFrameFromNativeImage, ViewBaseline } = require("./cv-watch.cjs");

const WINDOW_ID = /^window:([1-9]\d{0,19}):\d{1,10}$/;
const CONTROL_ACTIONS = new Set(["invoke", "toggle", "select", "setValue", "scroll"]);
const STATEFUL_ACTIONS = new Set(["toggle", "select", "setValue"]);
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
  "The control can no longer be toggled.",
  "The control can no longer be selected.",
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
    case "toggle":
    case "select":
      control = selectedControl(args, snapshot, op);
      detail = `${op === "toggle" ? "Toggle" : op === "select" ? "Select" : "Activate"} ${controlLabel(control)}.`;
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
    case "dblclick":
    case "rclick":
      if (!fraction(args.x) || !fraction(args.y)) throw Error("Choose a point inside the selected window.");
      command.x = args.x;
      command.y = args.y;
      detail = `${op === "dblclick" ? "Double-click" : op === "rclick" ? "Right-click" : "Left-click"} ${Math.round(args.x * 100)}% from the left and ${Math.round(args.y * 100)}% from the top.`;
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

function changeEvidence(before, after) {
  if (windowStateChanged(before, after)) return "structure";
  const byId = new Map(after.controls.map((control) => [control.id, control]));
  const controlsChanged = before.controls.length !== after.controls.length || before.controls.some((control) => {
    const next = byId.get(control.id);
    return !next || JSON.stringify(control) !== JSON.stringify(next);
  });
  if (controlsChanged) return "structure";
  const visualChange = after.cvDelta?.isVisualChange ?? (before.image !== after.image);
  return visualChange ? "visual" : null;
}

function actionOutcome(stateful, change, verification, attempts) {
  if (verification?.status === "matched" || verification?.status === "already_satisfied") {
    return { status: "verified", evidence: verification.status === "matched" ? "control_state" : "already_satisfied", attempts };
  }
  if (stateful) {
    const unavailable = !verification || verification.status === "unavailable";
    return { status: "unverified", evidence: unavailable ? "state_unavailable" : "state_mismatch", attempts };
  }
  return change
    ? { status: "observed_change", evidence: change, attempts }
    : { status: "unverified", evidence: "no_change", attempts };
}

function createLiveSession({
  desktopCapturer, nativeImage, globalShortcut, confirm, onStop, appPath, authorizeProcess,
  notch, cursorOverlay,
  spawnProcess = spawn, platform = process.platform, idleMs = 300_000, operationMs = 10_000, settleMs = 200,
}) {
  let current;
  let options = {
    controlMode: "always",
    showNotch: true,
    showCursor: true,
    instantCursor: false,
  };
  const gate = new ExecutionGate();
  const trace = new TraceStore();
  const baseline = new ViewBaseline();

  function setOptions(patch = {}) {
    if (patch.controlMode === "always" || patch.controlMode === "smart") options.controlMode = patch.controlMode;
    if (typeof patch.showNotch === "boolean") {
      options.showNotch = patch.showNotch;
      if (!options.showNotch) notch?.hide?.();
      else if (current?.active) notch?.show?.({ phase: "ready", text: current.title || "Kai Live active" });
    }
    if (typeof patch.showCursor === "boolean") {
      options.showCursor = patch.showCursor;
      if (!options.showCursor) cursorOverlay?.hide?.();
    }
    if (typeof patch.instantCursor === "boolean") options.instantCursor = patch.instantCursor;
    return { ...options };
  }

  function screenPointFor(snapshot, x, y) {
    if (!snapshot || !Number.isFinite(x) || !Number.isFinite(y)) return null;
    if (!Number.isFinite(snapshot.left) || !Number.isFinite(snapshot.top)) return null;
    return {
      x: snapshot.left + Math.round(x * Math.max(1, snapshot.width - 1)),
      y: snapshot.top + Math.round(y * Math.max(1, snapshot.height - 1)),
    };
  }

  function preGlide({ x, y, label: text = "", instant } = {}) {
    if (!current?.active || !options.showCursor || !cursorOverlay) return false;
    const pt = screenPointFor(current.latest, x, y);
    if (!pt) return false;
    return cursorOverlay.moveTo({ ...pt, label: text, click: false, instant: instant ?? options.instantCursor });
  }

  function annotate({ id, x, y, label: text = "" } = {}) {
    if (!current?.active || !cursorOverlay || !current.latest) return false;
    const snap = current.latest;
    const control = id ? snap.controls.find((c) => c.id === id) : null;
    if (control?.bounds) {
      return cursorOverlay.annotate({ box: control.bounds, label: text || control.name || control.role });
    }
    const pt = screenPointFor(snap, control?.x ?? x, control?.y ?? y);
    if (!pt) return false;
    return cursorOverlay.annotate({
      box: { left: pt.x - 42, top: pt.y - 22, width: 84, height: 44 },
      label: text || control?.name || "Target",
    });
  }

  function endSession(reason, notify = true) {
    if (!current) return false;
    const session = current;
    current = undefined;
    clearTimeout(session.idle);
    gate.bumpCancelGeneration();
    baseline.reset();
    notch?.hide?.();
    cursorOverlay?.hide?.();
    const error = Error(reason);
    session.abort.abort(error);
    session.action?.abort.abort(error);
    if (session.escape) {
      try { globalShortcut.unregister("Escape"); } catch {}
    }
    session.helper?.close(error);
    session.latest = undefined;
    trace.record({ kind: "stop", summary: reason });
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
      gate.bumpCancelGeneration();
      cursorOverlay?.hide?.();
      notch?.update?.({ phase: "paused", text: "Paused" });
      trace.record({ kind: "pause", summary: reason });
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

  async function nativeState(session, action, verifyAction) {
    const result = await request(session, verifyAction ? { op: "observe", verifyAction: true } : { op: "observe" }, action);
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

  async function capture(session, action, verifyAction = false) {
    const result = await nativeState(session, action, verifyAction);
    if (verifyAction) action.verification = result.verification;
    const source = await sourceFor(session, true, action);
    const jpegBuf = source.thumbnail.toJPEG(80);
    const image = jpegBuf.toString("base64");
    const controls = result.controls.filter((control) => typeof control?.id === "string").map((control) => ({
      id: control.id,
      name: label(control.name),
      role: label(control.role),
      actions: Array.isArray(control.actions) ? control.actions.filter((action) => CONTROL_ACTIONS.has(action)).sort() : [],
      x: fraction(control.x) ? control.x : null,
      y: fraction(control.y) ? control.y : null,
      focused: control.focused === true,
      ...(control.bounds && Number.isFinite(control.bounds.left) ? { bounds: control.bounds } : {}),
    }));
    const boundsObj = Number.isFinite(result.left) && Number.isFinite(result.top)
      ? { left: result.left, top: result.top, width: result.width, height: result.height }
      : null;
    const frame = nativeImage ? buildFrameFromNativeImage(nativeImage, jpegBuf, { hwnd: session.hwnd, bounds: boundsObj }) : null;
    const cvInfo = frame ? baseline.update(frame, image, controls) : null;
    const out = {
      ok: true,
      title: label(result.title) || label(source.name) || "Selected window",
      controls,
      width: result.width,
      height: result.height,
      image,
      ...(boundsObj ? { left: result.left, top: result.top } : {}),
      ...(result.diff ? { diff: result.diff } : {}),
      ...(cvInfo ? {
        cvDelta: {
          changedTiles: cvInfo.delta.changedTiles,
          globalMad: cvInfo.delta.globalMad,
          edgeMad: cvInfo.delta.edgeMad,
          dirtyMaskHex: cvInfo.delta.dirtyMaskHex,
          isVisualChange: cvInfo.delta.isVisualChange,
          dtMs: cvInfo.dtMs,
        },
        imageDeduped: cvInfo.deduped,
        ...(cvInfo.dirtyBbox ? { dirtyBbox: cvInfo.dirtyBbox } : {}),
      } : {}),
    };
    session.binding = createWindowBinding({ hwnd: session.hwnd, processName: result.processName, title: out.title });
    return out;
  }

  async function start({ id } = {}) {
    if (platform !== "win32") throw Error("Live control requires Windows.");
    const match = typeof id === "string" && id.match(WINDOW_ID);
    if (!match) throw Error("Choose a window for live control.");
    if (current) throw Error("A live session is already open.");
    const session = { sourceId: id, hwnd: match[1], abort: new AbortController(), observationVersion: 0, manualSeq: 0 };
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
      session.title = label(result.title) || title;
      gate.reset();
      baseline.reset();
      trace.reset(session.title);
      if (options.showNotch) notch?.show?.({ phase: "ready", text: session.title });
      touch(session);
      return { ok: true, title: session.title };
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

  async function settledObservation(session, action, verifyAction) {
    let settle;
    try {
      await waitFor(session, () => new Promise((resolve) => { settle = setTimeout(resolve, settleMs); }), undefined, action);
    } finally {
      clearTimeout(settle);
    }
    return capture(session, action, verifyAction);
  }

  const act = (rawArgs) => runAction(async (session, action) => {
    const args = rawArgs?.action && typeof rawArgs.action === "object" ? rawArgs.action : rawArgs;
    const meta = rawArgs?.action ? rawArgs : {};
    const previous = session.latest;
    if (!previous) throw Error("Observe the selected window before acting.");
    const { command, detail, control } = actionRequest(args, previous);

    const approvalMode = () => meta.requireApproval === true ? "always" : options.controlMode;
    const controlMode = approvalMode();
    const riskCheck = requiresApproval(command, previous, controlMode);
    const actionKey = Number.isSafeInteger(meta.seq) && meta.seq > 0
      ? { runId: `plan:${meta.runId || "live"}`, planRevision: meta.planRevision || 0, seq: meta.seq }
      : { runId: "manual", planRevision: 0, seq: ++session.manualSeq };
    const gateCheck = gate.check({
      ...actionKey,
      op: command.op,
      usesElementId: Boolean(control),
      boundWindow: session.binding,
      currentWindow: session.binding,
      isConsequential: riskCheck.consequential && controlMode === "smart",
      consequentialAuthorized: false,
    });
    if (!gateCheck.allow && gateCheck.code !== "CONSENT_REQUIRED") {
      throw Error(gateCheck.reason);
    }

    if (riskCheck.required) {
      const heading = controlMode === "smart" && riskCheck.consequential
        ? `Confirm consequential action (${riskCheck.reason})?`
        : "Allow this live action?";
      await ask(session, heading, `Window: ${previous.title}\n\n${detail}`, action);
      ensureCurrent(session, action);
    }

    if (options.showCursor && cursorOverlay) {
      const pt = screenPointFor(previous, control?.x ?? command.x, control?.y ?? command.y);
      if (pt) cursorOverlay.moveTo({ ...pt, label: control?.name || command.op, click: command.op.includes("click"), instant: options.instantCursor });
    }
    notch?.update?.({ phase: "acting", text: control?.name ? `${command.op} “${control.name}”` : command.op });

    session.latest = undefined;
    let performed = false;
    try {
      // The approval dialog can take focus. Restore the approved window before sending input.
      await request(session, { op: "focus", ownerPid: process.pid }, action);
      const before = await capture(session, action);
      if (targetChanged(previous, before, command, control, nativeImage)) throw staleTarget();
      const currentRisk = requiresApproval(command, before, approvalMode());
      if (currentRisk.required && !riskCheck.required) throw staleTarget("Approval is now required for the action.");
      const canRetry = !currentRisk.required && command.op === "setValue" && control?.role === "edit" && control.name &&
        !isMessageFieldControl(control) && !/[\r\n\t]/u.test(command.text);
      const stateful = STATEFUL_ACTIONS.has(command.op);
      gate.commit({ ...actionKey, op: command.op, isConsequential: currentRisk.consequential });
      const result = await request(session, canRetry ? { ...command, allowRetry: true } : command, action);
      let attempts = result.dispatched === false ? 0 : 1;
      performed = attempts > 0;
      let observation = await settledObservation(session, action, stateful);
      let change = changeEvidence(before, observation);
      if (canRetry && performed && action.verification?.status === "unchanged" && action.verification.retryable === true &&
          !change && before.left === observation.left && before.top === observation.top &&
          !targetChanged(before, observation, command, control, nativeImage) &&
          !requiresApproval(command, observation, approvalMode()).required) {
        const retried = await request(session, { ...command, retry: true }, action);
        if (retried.dispatched !== false) attempts++;
        observation = await settledObservation(session, action, stateful);
        change = changeEvidence(before, observation);
      }
      ensureCurrent(session, action);
      session.latest = observation;
      gate.bumpDomGeneration();
      const outcome = actionOutcome(stateful, change, action.verification, attempts);
      const changed = Boolean(change) || outcome.evidence === "control_state";
      const status = outcome.status === "verified" ? "Verified" : outcome.status === "observed_change" ? "Window updated" : "Action unverified";
      notch?.update?.({ phase: "verifying", text: status });
      return { ok: true, changed, observation, outcome };
    } catch (error) {
      if (current !== session || action.abort.signal.aborted || (!performed && error.code === "LIVE_STALE_TARGET")) throw error;
      const message = performed ? "The action ran, but Kai couldn't verify it. Live session ended." : error.message;
      stop(message);
      throw Error(message);
    }
  });

  async function semanticWait({ op, pattern = "", id = "", timeoutMs = 4000 } = {}) {
    const session = activeSession();
    if (!["wait_for", "wait_gone", "watch_id"].includes(op)) throw Error("Invalid wait op.");
    notch?.update?.({ phase: "watching", text: `Waiting for ${pattern || id}` });
    const res = await request(session, { op, pattern, id, timeoutMs });
    if (res.observation) {
      const obs = await capture(session);
      session.latest = obs;
      return { ok: true, matched: Boolean(res.matched), elapsedMs: res.elapsedMs || 0, observation: obs };
    }
    return { ok: true, matched: Boolean(res.matched), elapsedMs: res.elapsedMs || 0 };
  }

  return {
    start, switchWindow, observe, act, pause, stop,
    setOptions, getOptions: () => ({ ...options }),
    preGlide, annotate, semanticWait,
    traceSnapshot: () => trace.snapshot(),
    recordTrace: (entry) => trace.record(entry),
    exportTrace: (format = "md") => format === "json" ? trace.toJSON() : trace.toMarkdown(),
    active: () => Boolean(current?.active),
  };
}

module.exports = { createLiveSession };
