'use strict'
const { _electron } = require('playwright-core')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')

// A separate Electron app loads the built renderer with a mock-only bridge. It
// has no access to Kai's main process, backend, profile, or native actions.
const runtime = process.env.KAI_RUNTIME || path.join(__dirname, 'runtime')
const preview = process.env.KAI_PREVIEW || path.join(__dirname, 'draft-preview.png')
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'kai-actions-ui-'))
const fixture = path.join(temp, 'runtime')
const fixtureApp = path.join(fixture, 'resources', 'app')
fs.mkdirSync(fixtureApp, { recursive: true })
for (const entry of fs.readdirSync(runtime, { withFileTypes: true })) {
  if (entry.name === 'resources') continue
  const from = path.join(runtime, entry.name), to = path.join(fixture, entry.name)
  if (entry.isDirectory()) fs.cpSync(from, to, { recursive: true })
  else {
    try { fs.linkSync(from, to) } catch { fs.copyFileSync(from, to) }
  }
}
fs.writeFileSync(path.join(fixtureApp, 'package.json'), JSON.stringify({ name: 'kai-actions-fixture', version: '1.0.0', main: 'main.cjs' }))
fs.writeFileSync(path.join(fixtureApp, 'main.cjs'), `
const { app, BrowserWindow, session } = require('electron')
const path = require('node:path')
app.setPath('userData', process.env.KAI_FIXTURE_PROFILE)
app.whenReady().then(() => {
  session.defaultSession.webRequest.onBeforeRequest((details, callback) => callback({ cancel: !details.url.startsWith('file:') && !details.url.startsWith('devtools:') }))
  session.defaultSession.setPermissionRequestHandler((_contents, _permission, callback) => callback(false))
  const window = new BrowserWindow({ width: 1100, height: 800, show: false, webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, nodeIntegration: false } })
  window.loadFile(process.env.KAI_FIXTURE_INDEX)
})
app.on('window-all-closed', () => app.quit())
`)
fs.writeFileSync(path.join(fixtureApp, 'preload.cjs'), `
const { contextBridge } = require('electron')
const calls = []
const config = { internet: true, automation: true, media: true }
contextBridge.exposeInMainWorld('fixtureCalls', () => calls)
contextBridge.exposeInMainWorld('kai', {
  listen: () => () => {},
  call: async (op, args = {}) => {
    calls.push({ op, args })
    switch (op) {
      case 'init': return { config, hardware: {}, voice: false, apps: [] }
      case 'providers': return { active: 'local', providers: [] }
      case 'rows': case 'events': return []
      case 'stats': case 'media': return {}
      case 'verify': return { online: false }
      case 'ollama': return false
      case 'config': Object.assign(config, args); return config
      case 'event': return null
      case 'webAction': case 'spotifyAction': case 'gmailDraft': return 'Mock action requested.'
      default: throw Error('Unexpected fixture operation: ' + op)
    }
  }
})
`)
let app, page
const errors = []
async function submit(text) {
  await page.getByLabel('Message Kai').fill(text)
  await page.getByRole('button', { name: 'Send', exact: true }).click()
}
async function waitForCall(op) {
  await page.waitForFunction(name => window.fixtureCalls().some(call => call.op === name), op)
  return (await page.evaluate(() => window.fixtureCalls())).filter(call => call.op === op).at(-1).args
}
;(async () => {
  try {
    app = await _electron.launch({ executablePath: path.join(fixture, 'Kai.exe'), env: { ...process.env, KAI_FIXTURE_PROFILE: path.join(temp, 'profile'), KAI_FIXTURE_INDEX: path.join(__dirname, 'app', 'dist', 'index.html') }, timeout: 30000 })
    page = await app.firstWindow({ timeout: 30000 })
    page.on('pageerror', error => errors.push(error.stack || error.message))
    page.setDefaultTimeout(15000)
    await page.getByLabel('Message Kai').waitFor()
    await submit('open youtube on google chrome')
    const web = await waitForCall('webAction')
    assert.match(web.url, /^https:\/\/(www\.)?youtube\.com\/?$/i)
    assert.equal(web.browser, 'chrome')
    await submit('play morning jazz on spotify')
    const spotify = await waitForCall('spotifyAction')
    assert.equal(spotify.query.toLowerCase(), 'morning jazz')
    assert.equal(spotify.play, true)
    await submit('open gmail and write an email to alex@example.com saying See you tomorrow')
    const draft = page.getByRole('dialog', { name: 'Gmail draft' })
    await draft.waitFor()
    assert.equal((await page.evaluate(() => window.fixtureCalls())).filter(call => call.op === 'gmailDraft').length, 0)
    const to = draft.getByLabel('To', { exact: true })
    const subject = draft.getByLabel('Subject', { exact: true })
    const body = draft.getByPlaceholder('Write your message…')
    assert.equal(await to.inputValue(), 'alex@example.com')
    assert.match(await body.inputValue(), /See you tomorrow/i)
    await subject.fill('Tomorrow')
    await body.fill('See you tomorrow!')
    await draft.getByLabel('Browser').selectOption('chrome')
    await page.screenshot({ path: preview })
    const open = draft.getByRole('button', { name: 'Open Gmail' })
    assert.equal(await open.isDisabled(), true)
    await draft.getByRole('checkbox').check()
    await draft.getByRole('button', { name: /open|continue|create/i }).click()
    const mail = await waitForCall('gmailDraft')
    assert.deepEqual({ to: mail.to, subject: mail.subject, body: mail.body }, { to: 'alex@example.com', subject: 'Tomorrow', body: 'See you tomorrow!' })
    assert.equal(mail.browser, 'chrome')
    assert.deepEqual(errors, [])
    console.log('PASS mocked web, Spotify, and reviewed Gmail draft actions')
  } catch (error) {
    if (page) await page.screenshot({ path: path.join(path.dirname(preview), 'actions-ui-failure.png') }).catch(() => {})
    console.error(error)
    if (errors.length) console.error('Renderer errors:', errors)
    process.exitCode = 1
  } finally {
    if (app) await app.close().catch(() => {})
    fs.rmSync(temp, { recursive: true, force: true })
  }
})()



