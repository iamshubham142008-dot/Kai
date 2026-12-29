// Dynamic Floating Notch overlay for Kai Live (top-center pill showing status, action, Pause/Stop).
const path = require("node:path");

function createLiveNotch({ BrowserWindow, screen, icon, root, preload }) {
  let win = null;
  let lastState = null;
  let visibleRequested = false;
  let ready = false;

  function notchBounds() {
    const primary = screen.getPrimaryDisplay();
    const { x, y, width } = primary.workArea;
    const w = Math.min(width, 436);
    return { x: Math.round(x + (width - w) / 2), y: y + 7, width: w, height: 68 };
  }

  function publish() {
    if (!ready || !win || win.isDestroyed() || !lastState) return;
    win.webContents.send("update", { ...lastState, event: "notchState" });
  }

  function reveal() {
    if (!ready || !visibleRequested || !win || win.isDestroyed() || win.isVisible()) return;
    if (typeof win.showInactive === "function") win.showInactive();
    else win.show();
  }

  function ensure() {
    if (win && !win.isDestroyed()) return win;
    win = new BrowserWindow({
      ...notchBounds(),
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
      icon,
      webPreferences: {
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
        preload,
      },
    });
    win.setAlwaysOnTop(true, "screen-saver");
    win.setVisibleOnAllWorkspaces?.(true, { visibleOnFullScreen: true });
    win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
    win.webContents.on("will-navigate", (e) => e.preventDefault());
    win.on("closed", () => {
      win = null;
      ready = false;
    });
    win.webContents.once("did-finish-load", () => {
      ready = true;
      publish();
      reveal();
    });
    win.loadFile(path.join(root, "dist", "live-notch.html"));
    return win;
  }

  function show(state = null) {
    if (state) lastState = { ...state };
    visibleRequested = true;
    const w = ensure();
    w.setBounds(notchBounds());
    publish();
    reveal();
    return true;
  }

  function update(state = {}) {
    lastState = { ...lastState, ...state, updatedAt: Date.now() };
    publish();
  }

  function hide() {
    visibleRequested = false;
    if (win && !win.isDestroyed()) win.hide();
    return false;
  }

  function destroy() {
    visibleRequested = false;
    if (win && !win.isDestroyed()) win.close();
  }

  function isVisible() {
    return Boolean(win && !win.isDestroyed() && win.isVisible());
  }

  function webContents() {
    return win && !win.isDestroyed() ? win.webContents : null;
  }

  return { show, update, hide, destroy, isVisible, webContents };
}

module.exports = { createLiveNotch };
