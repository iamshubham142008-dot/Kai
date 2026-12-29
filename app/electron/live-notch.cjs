// Dynamic Floating Notch overlay for Kai Live (top-center pill showing status, action, Pause/Stop).
const path = require("node:path");

function createLiveNotch({ BrowserWindow, screen, icon, root, preload }) {
  let win = null;
  let lastState = null;

  function notchBounds() {
    const primary = screen.getPrimaryDisplay();
    const { x, y, width } = primary.workArea;
    const w = 460;
    const h = 62;
    return { x: Math.round(x + (width - w) / 2), y: Math.round(y + 10), width: w, height: h };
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
    win.on("closed", () => { win = null; });
    win.webContents.once("did-finish-load", () => {
      if (lastState && win && !win.isDestroyed()) {
        win.webContents.send("update", { event: "notchState", ...lastState });
      }
    });
    win.loadFile(path.join(root, "dist", "live-notch.html"));
    return win;
  }

  function show(state = null) {
    if (state) lastState = { ...lastState, ...state };
    const w = ensure();
    w.setBounds(notchBounds());
    w.showInactive?.() || w.show();
    if (lastState && !w.webContents.isLoading()) {
      w.webContents.send("update", { event: "notchState", ...lastState });
    }
    return true;
  }

  function update(state = {}) {
    lastState = { ...lastState, ...state, updatedAt: Date.now() };
    if (win && !win.isDestroyed() && !win.webContents.isLoading()) {
      win.webContents.send("update", { event: "notchState", ...lastState });
    }
  }

  function hide() {
    if (win && !win.isDestroyed()) win.hide();
    return false;
  }

  function destroy() {
    if (win && !win.isDestroyed()) win.close();
    win = null;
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
