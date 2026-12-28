const assert = require('node:assert/strict')
const { EventEmitter } = require('node:events')
const { readFileSync } = require('node:fs')
const { createRequire } = require('node:module')
const path = require('node:path')
const { PassThrough, Writable } = require('node:stream')
const { test } = require('node:test')
const vm = require('node:vm')
const { createInAppBrowser } = require('../app/electron/inapp-browser.cjs')

const publicUrl = 'https://example.com/'
const privateUrl = 'http://127.0.0.1/'

function mockContents(type = 'webview') {
  const contents = new EventEmitter()
  const history = [privateUrl, publicUrl, 'https://example.org/']
  let active = 1
  Object.assign(contents, {
    id: 1,
    url: publicUrl,
    getType: () => type,
    isDestroyed: () => false,
    isLoadingMainFrame: () => false,
    getURL: () => contents.url,
    getTitle: () => 'Example',
    setWindowOpenHandler: handler => { contents.open = handler },
    loadURL: async url => { contents.url = url },
    reload: () => { contents.reloaded = true },
    stop: () => { contents.stopped = true },
    navigationHistory: {
      getActiveIndex: () => active,
      getEntryAtIndex: index => history[index] && { url: history[index] },
      goToOffset: offset => { contents.url = history[active += offset] },
      clear: () => { contents.historyCleared = true },
    },
  })
  return contents
}

function mockPage(contents) {
  const treeFilter = { SHOW_ELEMENT: 1, SHOW_TEXT: 4, FILTER_ACCEPT: 1, FILTER_REJECT: 2, FILTER_SKIP: 3 }
  function element(tag, attributes = {}, children = []) {
    const editable = attributes.contenteditable === 'true' || attributes.role === 'textbox'
    const node = {
      nodeType: 1,
      tagName: tag.toUpperCase(),
      attributes,
      children: children.map(child => typeof child === 'string' ? { nodeType: 3, data: child } : child),
      get type() { return attributes.type },
      get value() { assert.fail('Guest tried to read an input value') },
      get innerText() { assert.fail('Guest tried to read unfiltered text') },
      getAttribute: key => attributes[key] ?? null,
      setAttribute: (key, value) => { attributes[key] = value },
      removeAttribute: key => { delete attributes[key] },
      getBoundingClientRect: () => ({ width: 100, height: 100 }),
      matches: selector => {
        if (selector.includes('input[type=')) return tag === 'input' && ['submit', 'button', 'reset'].includes(attributes.type)
        return selector.split(', ').includes(tag) || editable && selector.includes('[contenteditable]')
      },
      closest: selector => node.matches(selector) ? node : node.parent?.closest(selector),
      scrollIntoView() {},
      click: () => { node.clicked = true },
    }
    node.children.forEach(child => { child.parent = node })
    return node
  }
  const password = element('input', { type: 'password', value: 'm0ck-password', placeholder: 'Password' })
  const textarea = element('textarea', {}, ['Mock private note'])
  const input = element('input', { value: 'Mock private text' })
  const select = element('select', {}, [element('option', {}, ['Mock selected value'])])
  const editor = element('div', { contenteditable: 'true' }, ['Mock editable value'])
  const submit = element('input', { type: 'submit', value: 'Send money' })
  const button = element('button', {}, ['Continue', textarea])
  const body = element('body', {}, ['Welcome', password, input, select, editor, submit, button])
  const candidates = [password, textarea, input, select, submit, button]
  const document = {
    title: 'Example',
    body,
    querySelectorAll: selector => selector === '[data-kai-idx]'
      ? candidates.filter(el => el.attributes['data-kai-idx'])
      : candidates,
    querySelector: selector => candidates.find(el => selector === `[data-kai-idx='${el.attributes['data-kai-idx']}']`),
    createTreeWalker(root, _whatToShow, filter) {
      const accepted = []
      function collect(node) {
        const decision = filter.acceptNode(node)
        if (decision === treeFilter.FILTER_ACCEPT) accepted.push(node)
        if (decision !== treeFilter.FILTER_REJECT) node.children?.forEach(collect)
      }
      root.children.forEach(collect)
      return { nextNode: () => accepted.shift() }
    },
  }
  contents.executeJavaScriptInIsolatedWorld = async (world, [{ code }]) => {
    assert.ok(world > 1000)
    return vm.runInNewContext(code, {
      document,
      location: new URL(contents.url),
      NodeFilter: treeFilter,
      Node: { TEXT_NODE: 3 },
      getComputedStyle: () => ({ display: 'block', visibility: 'visible', opacity: '1' }),
    })
  }
  return { password, textarea, submit }
}

test('browser snapshots and click labels omit input values and editable text', async () => {
  const browser = createInAppBrowser()
  const contents = mockContents()
  const { password, textarea, submit } = mockPage(contents)
  browser.setWebview(contents)

  const snapshot = await browser.handle({ op: 'read_page' })
  assert.equal(snapshot.text, 'Welcome Continue')
  assert.deepEqual(Array.from(snapshot.elements, control => control.text), ['Password', '', '', '', '', 'Continue'])
  assert.doesNotMatch(JSON.stringify(snapshot), /m0ck-password|Mock private|Mock selected|Mock editable|Send money/)

  const click = control => browser.handle({ op: 'click_index', index: Number(control.attributes['data-kai-idx']) })
  assert.equal((await click(password)).label, 'Password')
  assert.equal((await click(textarea)).label, 'textarea')
  const blocked = await click(submit)
  assert.equal(blocked.sensitive, true)
  assert.equal(blocked.label, 'input')
  assert.equal(submit.clicked, undefined)
})

test('in-app navigation checks direct URLs, history, reload and current permission', async () => {
  let enabled = true
  const browser = createInAppBrowser({ requireInternet: () => {
    if (!enabled) throw Error('Internet disabled')
  } })
  const contents = mockContents()
  browser.setWebview(contents)
  const go = (action, url) => browser.handle({ op: 'go', action, url, wcId: contents.id })

  await assert.rejects(go('navigate', privateUrl), /public internet address/)
  await assert.rejects(go('back'), /public internet address/)
  assert.equal((await go('forward')).url, 'https://example.org/')
  assert.equal((await go('navigate', publicUrl)).url, publicUrl)
  contents.url = privateUrl
  await assert.rejects(go('reload'), /public internet address/)
  assert.equal(contents.reloaded, undefined)
  enabled = false
  await assert.rejects(go('navigate', publicUrl), /Internet disabled/)
})

async function mockMain() {
  const filename = path.resolve(__dirname, '../app/electron/main.cjs')
  const localRequire = createRequire(filename)
  const app = Object.assign(new EventEmitter(), {
    whenReady: () => Promise.resolve(),
    requestSingleInstanceLock: () => true,
    getPath: () => __dirname,
    setPath() {},
    setAppUserModelId() {},
    commandLine: { appendSwitch() {} },
  })
  const browserSession = {
    getUserAgent: () => 'Electron/99.0',
    setUserAgent() {},
    webRequest: {
      onBeforeRequest: handler => { browserSession.request = handler },
      onBeforeSendHeaders() {},
    },
    setPermissionRequestHandler() {},
    setPermissionCheckHandler: handler => { browserSession.permission = handler },
    closeAllConnections: async () => { browserSession.connectionsClosed = true },
  }
  const defaultSession = { setPermissionRequestHandler() {}, setPermissionCheckHandler() {} }
  const windows = new Map()
  let ui
  class BrowserWindow extends EventEmitter {
    constructor(options) {
      super()
      this.webContents = mockContents('window')
      this.webContents.mainFrame = {}
      this.webContents.send = (_channel, data) => { this.lastUpdate = data }
      this.webContents.session = options.webPreferences.partition ? browserSession : defaultSession
      this.id = windows.size + 1
      windows.set(this.webContents, this)
      app.emit('web-contents-created', {}, this.webContents)
      if (!options.webPreferences.partition) ui = this
    }
    static fromWebContents(contents) { return windows.get(contents) }
    loadFile() {}
    setOpacity() {}
    isDestroyed() { return this.destroyed }
    destroy() {
      this.destroyed = true
      this.webContents.emit('destroyed')
      this.emit('closed')
    }
  }
  class Tray extends EventEmitter {
    setToolTip() {}
    setContextMenu() {}
  }
  const child = new EventEmitter()
  child.stdout = new PassThrough()
  child.stderr = new PassThrough()
  child.stdin = new Writable({
    write(chunk, _encoding, done) {
      const request = JSON.parse(String(chunk))
      const message = request.key ? { ready: true } : { id: request.id, result: {} }
      queueMicrotask(() => child.stdout.write(JSON.stringify(message) + '\n'))
      done()
    },
  })
  let request
  let ready
  const initialized = new Promise(resolve => { ready = resolve })
  const electron = {
    app,
    BrowserWindow,
    ipcMain: { handle(_channel, handler) { request = handler; ready() } },
    dialog: {
      showMessageBox: async () => ({ response: 1 }),
      showErrorBox: (_title, message) => assert.fail(message),
    },
    safeStorage: { isEncryptionAvailable: () => true, decryptString: () => 'mock-key' },
    session: { defaultSession, fromPartition: () => browserSession },
    Menu: { buildFromTemplate() {} },
    Tray,
    globalShortcut: { register() {} },
  }
  const mocks = {
    electron,
    'node:fs': { mkdirSync() {}, appendFileSync() {}, existsSync: () => true, readFileSync: () => 'mock-key' },
    'node:child_process': { spawn: () => child, execFile() {} },
    './connections.cjs': { createConnections: () => ({}) },
  }
  vm.runInNewContext(readFileSync(filename, 'utf8'), {
    require: specifier => mocks[specifier] ?? localRequire(specifier),
    __dirname: path.dirname(filename),
    process,
    URL,
    setTimeout,
    clearTimeout,
  }, { filename })
  await initialized
  const call = (op, args) => request({ sender: ui.webContents, senderFrame: ui.webContents.mainFrame }, op, args)
  return { app, browserSession, call, ui, BrowserWindow }
}

function prevented(contents, eventName, details = {}, ...legacyArgs) {
  let canceled = false
  contents.emit(eventName, { ...details, preventDefault: () => { canceled = true } }, ...legacyArgs)
  return canceled
}

test('main process gates webview attachment, background requests, redirects and popup guests', async () => {
  const { app, browserSession, call, ui, BrowserWindow } = await mockMain()
  const requestBlocked = (url, resourceType = 'mainFrame') => {
    let result
    browserSession.request({ url, resourceType }, ({ cancel }) => { result = cancel })
    return result
  }
  const attachBlocked = url => prevented(ui.webContents, 'will-attach-webview', {}, {}, { src: url })
  const guest = mockContents()
  guest.session = browserSession
  app.emit('web-contents-created', {}, guest)

  assert.equal(attachBlocked('about:blank'), false)
  assert.equal(attachBlocked(publicUrl), true)
  assert.equal(requestBlocked(publicUrl, 'xhr'), true)
  assert.equal(guest.open({ url: 'https://accounts.google.com/' }).action, 'deny')

  await call('config', { internet: true })
  assert.equal(attachBlocked(publicUrl), false)
  assert.equal(attachBlocked(privateUrl), true)
  assert.equal(requestBlocked(publicUrl), false)
  assert.equal(requestBlocked(privateUrl), true)
  assert.equal(browserSession.permission(guest, 'storage-access'), false)
  assert.equal(prevented(guest, 'will-navigate', { url: privateUrl }), true)
  assert.equal(prevented(guest, 'will-redirect', { url: privateUrl, isMainFrame: true }), true)
  assert.equal(prevented(guest, 'will-redirect', {}, publicUrl, false, true), false)
  assert.equal(guest.open({ url: publicUrl }).action, 'deny')
  assert.equal(ui.lastUpdate.event, 'browserNewTab')
  const auth = guest.open({ url: 'https://accounts.google.com/' })
  assert.equal(auth.action, 'allow')
  const child = new BrowserWindow(auth.overrideBrowserWindowOptions)
  assert.equal(child.webContents.open({ url: privateUrl }).action, 'deny')
  assert.equal(prevented(child.webContents, 'will-redirect', { url: privateUrl, isMainFrame: true }), true)

  await call('config', { internet: false })
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(guest.stopped, true)
  assert.equal(guest.url, 'about:blank')
  assert.equal(guest.historyCleared, true)
  assert.equal(child.destroyed, true)
  assert.equal(browserSession.connectionsClosed, true)
  assert.equal(requestBlocked(publicUrl, 'script'), true)
  assert.equal(prevented(guest, 'will-navigate', { url: publicUrl }), true)
  await assert.rejects(call('inapp', { op: 'go', action: 'navigate', url: publicUrl }), /Enable internet/)
})
