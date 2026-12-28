// Frameless always-on-top Bloom Spotlight 2.0 command bar (Alt + Space).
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
    const top = Math.round(y + Math.max(42, Math.min(height * 0.14, height - bounds.height - 32)))
    targetWin.setPosition(left, top)
  }

  function ensure() {
    if (win && !win.isDestroyed()) return win
    win = new BrowserWindow({
      width: 720,
      height: 560,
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
    const send = () => {
      if (target && !target.isDestroyed()) {
        target.webContents.send('update', {
          event: 'spotlightOpen',
          ...(payload || { mode: 'command' }),
        })
      }
    }
    if (target.webContents.isLoading()) target.webContents.once('did-finish-load', send)
    else send()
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

  function resize(height) {
    if (!win || win.isDestroyed()) return
    const h = Math.max(460, Math.min(680, Math.round(Number(height) || 560)))
    const [w] = win.getSize()
    if (win.getSize()[1] !== h) win.setSize(w, h)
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

  return {
    ensure, show, hide, toggle, resize, setPinned, post, webContents, destroy,
    isVisible: () => Boolean(win && !win.isDestroyed() && win.isVisible()),
  }
}

module.exports = { createSpotlight }
