// Frameless always-on-top Bloom Spotlight command bar (Alt + Space).
const path = require('node:path')

function createSpotlight({ BrowserWindow, screen, icon, root, preload, onBlurHide }) {
  let win = null
  let keepOpen = false

  function position(targetWin) {
    const cursor = screen.getCursorScreenPoint()
    const display = screen.getDisplayNearestPoint(cursor)
    const { x, y, width, height } = display.workArea
    const bounds = targetWin.getBounds()
    const left = Math.round(x + (width - bounds.width) / 2)
    const top = Math.round(y + Math.max(48, Math.min(height * 0.18, height - bounds.height - 40)))
    targetWin.setPosition(left, top)
  }

  function ensure() {
    if (win && !win.isDestroyed()) return win
    win = new BrowserWindow({
      width: 680,
      height: 520,
      frame: false,
      transparent: true,
      resizable: false,
      maximizable: false,
      minimizable: false,
      skipTaskbar: true,
      alwaysOnTop: true,
      show: false,
      hasShadow: true,
      icon,
      webPreferences: {
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
        preload,
      },
    })
    win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true })
    const wc = win.webContents
    wc.setWindowOpenHandler(() => ({ action: 'deny' }))
    wc.on('will-navigate', (e) => e.preventDefault())
    win.on('blur', () => {
      if (!keepOpen && win && !win.isDestroyed() && win.isVisible()) {
        if (!onBlurHide || onBlurHide() !== false) win.hide()
      }
    })
    win.on('closed', () => {
      win = null
    })
    win.loadFile(path.join(root, 'dist', 'spotlight.html'))
    return win
  }

  function show(payload = null) {
    const target = ensure()
    position(target)
    target.show()
    target.focus()
    if (payload) {
      const send = () => {
        if (target && !target.isDestroyed()) {
          target.webContents.send('update', { event: 'spotlightOpen', ...payload })
        }
      }
      if (target.webContents.isLoading()) target.webContents.once('did-finish-load', send)
      else send()
    } else {
      target.webContents.send('update', { event: 'spotlightOpen', mode: 'command' })
    }
  }

  function hide() {
    if (win && !win.isDestroyed()) win.hide()
  }

  function toggle(payload = null) {
    if (win && !win.isDestroyed() && win.isVisible() && !payload) {
      hide()
      return false
    }
    show(payload)
    return true
  }

  function setPinned(value) {
    keepOpen = Boolean(value)
  }

  function post(obj) {
    if (win && !win.isDestroyed()) win.webContents.send('update', obj)
  }

  function webContents() {
    return win && !win.isDestroyed() ? win.webContents : null
  }

  function destroy() {
    if (win && !win.isDestroyed()) win.destroy()
    win = null
  }

  return { ensure, show, hide, toggle, setPinned, post, webContents, destroy, isVisible: () => Boolean(win && !win.isDestroyed() && win.isVisible()) }
}

module.exports = { createSpotlight }
