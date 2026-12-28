// Floating always-on-top Bloom Orb companion mode.
const path = require('node:path')

function createOrb({ BrowserWindow, screen, icon, root, preload, onBoundsChanged }) {
  let win = null
  let saveTimer = null

  function defaultBounds() {
    const primary = screen.getPrimaryDisplay()
    const { x, y, width, height } = primary.workArea
    return { x: x + width - 118, y: y + height - 118, width: 96, height: 96 }
  }

  function clampedBounds(saved) {
    const def = defaultBounds()
    if (!saved || typeof saved.x !== 'number' || typeof saved.y !== 'number') return def
    const displays = screen.getAllDisplays()
    const fits = displays.some((d) => {
      const a = d.workArea
      return saved.x >= a.x - 40 && saved.x <= a.x + a.width - 40 && saved.y >= a.y - 40 && saved.y <= a.y + a.height - 40
    })
    return fits ? { x: Math.round(saved.x), y: Math.round(saved.y), width: 96, height: 96 } : def
  }

  function show(savedBounds) {
    if (win && !win.isDestroyed()) {
      win.show()
      return true
    }
    const bounds = clampedBounds(savedBounds)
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
      focusable: true,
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
    win.on('moved', () => {
      if (!win || win.isDestroyed() || !onBoundsChanged) return
      clearTimeout(saveTimer)
      saveTimer = setTimeout(() => {
        if (win && !win.isDestroyed()) {
          const b = win.getBounds()
          onBoundsChanged({ x: b.x, y: b.y })
        }
      }, 400)
    })
    win.on('closed', () => {
      clearTimeout(saveTimer)
      win = null
    })
    win.loadFile(path.join(root, 'dist', 'orb.html'))
    return true
  }

  function hide() {
    clearTimeout(saveTimer)
    if (win && !win.isDestroyed()) {
      win.close()
      win = null
    }
    return false
  }

  function toggle(savedBounds) {
    return win && !win.isDestroyed() && win.isVisible() ? hide() : show(savedBounds)
  }

  function post(obj) {
    if (win && !win.isDestroyed()) win.webContents.send('update', obj)
  }

  function webContents() {
    return win && !win.isDestroyed() ? win.webContents : null
  }

  function isVisible() {
    return Boolean(win && !win.isDestroyed() && win.isVisible())
  }

  function moveBy(dx, dy) {
    if (!win || win.isDestroyed()) return
    const [x, y] = win.getPosition()
    win.setPosition(Math.round(x + Number(dx || 0)), Math.round(y + Number(dy || 0)))
  }

  return { show, hide, toggle, post, webContents, isVisible, moveBy }
}

module.exports = { createOrb }
