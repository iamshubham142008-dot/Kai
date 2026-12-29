// Click-through animated agent cursor & screen annotation overlay for Kai Live.
// Always uses setIgnoreMouseEvents(true) and focusable:false so it never steals focus or clicks.
const path = require("node:path");

function createLiveCursor({ BrowserWindow, screen, root }) {
  let win = null;
  let clearTimer = null;

  function displayBoundsFor(x, y) {
    const display = Number.isFinite(x) && Number.isFinite(y)
      ? screen.getDisplayNearestPoint({ x: Math.round(x), y: Math.round(y) })
      : screen.getPrimaryDisplay();
    return display.bounds;
  }

  function ensure(bounds) {
    if (win && !win.isDestroyed()) {
      const cur = win.getBounds();
      if (cur.x !== bounds.x || cur.y !== bounds.y || cur.width !== bounds.width || cur.height !== bounds.height) {
        win.setBounds(bounds);
      }
      return win;
    }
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
      win = null;
    });
    win.loadFile(path.join(root, "dist", "live-cursor.html"));
    return win;
  }

  function send(payload) {
    const bounds = displayBoundsFor(payload.x, payload.y);
    const w = ensure(bounds);
    const local = {
      ...payload,
      x: Number.isFinite(payload.x) ? payload.x - bounds.x : undefined,
      y: Number.isFinite(payload.y) ? payload.y - bounds.y : undefined,
      box: payload.box
        ? {
            left: payload.box.left - bounds.x,
            top: payload.box.top - bounds.y,
            width: payload.box.width,
            height: payload.box.height,
          }
        : undefined,
    };
    const emit = () => {
      if (win && !win.isDestroyed()) {
        win.showInactive?.() || win.show();
        win.webContents.send("update", local);
      }
    };
    if (w.webContents.isLoading()) w.webContents.once("did-finish-load", emit);
    else emit();
    clearTimeout(clearTimer);
    if (payload.autoHideMs > 0) {
      clearTimer = setTimeout(() => hide(), payload.autoHideMs);
      clearTimer.unref?.();
    }
  }

  function moveTo({ x, y, label = "", click = false, instant = false } = {}) {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return false;
    send({ event: "cursorMove", x, y, label, click, instant, autoHideMs: click ? 1400 : 2800 });
    return true;
  }

  function annotate({ box, label = "", durationMs = 3500 } = {}) {
    if (!box || !Number.isFinite(box.left) || !Number.isFinite(box.top)) return false;
    send({
      event: "cursorAnnotate",
      x: box.left + (box.width || 0) / 2,
      y: box.top + (box.height || 0) / 2,
      box,
      label,
      autoHideMs: durationMs,
    });
    return true;
  }

  function hide() {
    clearTimeout(clearTimer);
    if (win && !win.isDestroyed()) {
      win.webContents.send("update", { event: "cursorClear" });
      win.hide();
    }
  }

  function destroy() {
    clearTimeout(clearTimer);
    if (win && !win.isDestroyed()) win.close();
    win = null;
  }

  return { moveTo, annotate, hide, destroy };
}

module.exports = { createLiveCursor };
