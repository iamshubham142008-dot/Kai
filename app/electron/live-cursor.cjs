// Click-through animated agent cursor & screen annotation overlay for Kai Live.
// Always uses setIgnoreMouseEvents(true) and focusable:false so it never steals focus or clicks.
const path = require("node:path");

function createLiveCursor({ BrowserWindow, screen, root }) {
  let win = null;
  let clearTimer = null;
  let pending = null;
  let ready = false;

  function render() {
    if (!ready || !pending || !win || win.isDestroyed()) return;
    const { autoHideMs, ...frame } = pending;
    pending = null;
    win.webContents.send("update", frame);
    if (!win.isVisible()) {
      if (typeof win.showInactive === "function") win.showInactive();
      else win.show();
    }
    if (autoHideMs > 0) {
      clearTimer = setTimeout(hide, autoHideMs);
      clearTimer.unref?.();
    }
  }

  function ensure(bounds) {
    if (win && !win.isDestroyed()) return win;
    win = new BrowserWindow({
      ...bounds,
      frame: false,
      transparent: true,
      resizable: false,
      maximizable: false,
      minimizable: false,
      skipTaskbar: true,
      alwaysOnTop: true,
      hasShadow: false,
      focusable: false,
      show: false,
      webPreferences: {
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
        preload: path.join(__dirname, "preload.cjs"),
      },
    });
    win.setIgnoreMouseEvents(true, { forward: true });
    win.setAlwaysOnTop(true, "screen-saver");
    win.setVisibleOnAllWorkspaces?.(true, { visibleOnFullScreen: true });
    win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
    win.webContents.on("will-navigate", (e) => e.preventDefault());
    win.on("closed", () => {
      clearTimeout(clearTimer);
      pending = null;
      ready = false;
      win = null;
    });
    win.webContents.once("did-finish-load", () => {
      ready = true;
      render();
    });
    win.loadFile(path.join(root, "dist", "live-cursor.html"));
    return win;
  }

  function send(payload) {
    // The Windows control helper reports physical pixels. Electron uses device-independent pixels.
    const point = { x: Math.round(payload.x), y: Math.round(payload.y) };
    const dip = screen.screenToDipPoint?.(point);
    const display = screen.getDisplayNearestPoint(dip || point);
    const { bounds } = display;
    const scale = dip ? display.scaleFactor || 1 : 1;
    const x = (dip || point).x - bounds.x;
    const y = (dip || point).y - bounds.y;
    const w = ensure(bounds);
    const current = w.getBounds();
    const changed = current.x !== bounds.x || current.y !== bounds.y
      || current.width !== bounds.width || current.height !== bounds.height;
    if (changed) {
      w.hide();
      w.setBounds(bounds);
    }
    pending = {
      ...payload,
      x,
      y,
      instant: Boolean(payload.instant || changed),
      box: payload.box
        ? {
            left: x - payload.box.width / scale / 2,
            top: y - payload.box.height / scale / 2,
            width: payload.box.width / scale,
            height: payload.box.height / scale,
          }
        : undefined,
    };
    clearTimeout(clearTimer);
    render();
  }

  function moveTo({ x, y, label = "", click = false, instant = false } = {}) {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return false;
    send({ event: "cursorMove", x, y, label, click, instant, autoHideMs: click ? 1400 : 2800 });
    return true;
  }

  function annotate({ box, label = "", durationMs = 3500 } = {}) {
    if (!box || ![box.left, box.top, box.width, box.height].every(Number.isFinite)
      || box.width <= 0 || box.height <= 0) return false;
    send({
      event: "cursorAnnotate",
      x: box.left + box.width / 2,
      y: box.top + box.height / 2,
      box,
      label,
      autoHideMs: durationMs,
    });
    return true;
  }

  function hide() {
    clearTimeout(clearTimer);
    pending = null;
    if (win && !win.isDestroyed()) {
      if (ready) win.webContents.send("update", { event: "cursorClear" });
      win.hide();
    }
  }

  function destroy() {
    hide();
    if (win && !win.isDestroyed()) win.close();
  }

  return { moveTo, annotate, hide, destroy };
}

module.exports = { createLiveCursor };
