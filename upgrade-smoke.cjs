'use strict'
const { _electron } = require('playwright-core')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const os = require('node:os')
const { execFileSync } = require('node:child_process')

// Copy the installed runtime into a fresh temporary directory. Neither its app nor
// the real LOCALAPPDATA profile is ever changed. Supply KAI_UPGRADE_APP to test
// a staged release app folder; the source tree's built app is the default.
const installed = process.env.KAI_RUNTIME || path.join(process.env.LOCALAPPDATA, 'Programs', 'Kai')
const upgradeApp = path.resolve(process.env.KAI_UPGRADE_APP || path.join(__dirname, 'app'))
const oldZip = path.resolve(process.env.KAI_UPGRADE_BASE_ZIP || path.join(__dirname, '..', 'Releases', '1.3.3', 'Kai-1.3.3-Update.zip'))
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'kai-upgrade-smoke-'))
const runtime = path.join(temp, 'runtime')
const local = path.join(temp, 'local')
const roaming = path.join(temp, 'roaming')
const oldRelease = path.join(temp, 'old')
const voiceDir = path.join(local, 'Kai', 'config', 'voice')
const voiceFiles = { 'model.bin': 145216508, 'tokenizer.json': 2128466, 'config.json': 2227, 'vocabulary.txt': 422309, 'en_US-lessac-medium.onnx': 63201294, 'en_US-lessac-medium.onnx.json': 4885 }
let app, page
const errors = []
const button = (name) => page.getByRole('button', { name, exact: true })
async function launch() {
  app = await _electron.launch({ executablePath: path.join(runtime, 'Kai.exe'), env: { ...process.env, LOCALAPPDATA: local, APPDATA: roaming, KAI_TEST_MODE: '1' }, timeout: 60000 })
  page = await app.firstWindow({ timeout: 60000 })
  page.on('pageerror', e => errors.push(e.stack || e.message))
  page.setDefaultTimeout(20000)
  await button('Home').waitFor()
  await page.getByLabel('Message Kai').waitFor()
}
async function close() {
  if (!app) return
  await app.evaluate(({ app }) => app.quit()).catch(() => {})
  await app.close().catch(() => {})
  app = null
}
;(async () => {
  try {
    assert.equal(JSON.parse(fs.readFileSync(path.join(upgradeApp, 'package.json'))).version, '1.3.4')
    fs.mkdirSync(runtime, { recursive: true })
    fs.mkdirSync(local, { recursive: true })
    fs.mkdirSync(roaming, { recursive: true })
    fs.mkdirSync(oldRelease, { recursive: true })
    for (const entry of fs.readdirSync(installed, { withFileTypes: true })) {
      if (entry.name === 'resources' || entry.name.startsWith('Uninstall')) continue
      fs.cpSync(path.join(installed, entry.name), path.join(runtime, entry.name), { recursive: true })
    }
    fs.mkdirSync(path.join(runtime, 'resources'))
    fs.cpSync(path.join(installed, 'resources', 'python'), path.join(runtime, 'resources', 'python'), { recursive: true })
    execFileSync('tar', ['-xf', oldZip, '-C', oldRelease])
    assert.equal(JSON.parse(fs.readFileSync(path.join(oldRelease, 'app', 'package.json'))).version, '1.3.3')
    const runtimeApp = path.join(runtime, 'resources', 'app')
    fs.cpSync(path.join(oldRelease, 'app'), runtimeApp, { recursive: true })
    console.log('Prepared isolated 1.3.3 runtime:', temp)
    fs.mkdirSync(voiceDir, { recursive: true })
    for (const [name, size] of Object.entries(voiceFiles)) {
      const fd = fs.openSync(path.join(voiceDir, name), 'w')
      fs.ftruncateSync(fd, size)
      fs.closeSync(fd)
    }
    await launch()
    await button('Knowledge').click()
    await button('New memory').click()
    await page.getByPlaceholder('What should Kai remember?').fill('Upgrade smoke: the paper kite is blue.')
    await button('Save memory').click()
    await page.getByText('Upgrade smoke: the paper kite is blue.', { exact: true }).waitFor()
    await button('Settings').click()
    await page.locator('.settings aside').getByRole('button', { name: 'Appearance', exact: true }).click()
    await button('Light').click()
    await button('Ocean').click()
    await page.waitForFunction(() => document.querySelector('.app')?.classList.contains('light') && document.querySelector('.app')?.dataset.accent === 'Ocean')
    await page.locator('.settings aside').getByRole('button', { name: 'Voice', exact: true }).click()
    await page.locator('select').filter({ has: page.locator('option[value="base.en"]') }).selectOption('base.en')
    await page.getByText('Installed locally and isolated in its own folder.').waitFor()
    await page.getByText('Ready · en-US', { exact: true }).waitFor()
    await page.waitForTimeout(1500)
    await close()
    fs.rmSync(runtimeApp, { recursive: true, force: true })
    fs.cpSync(upgradeApp, runtimeApp, { recursive: true })
    await launch()
    await page.waitForFunction(() => document.querySelector('.app')?.classList.contains('light') && document.querySelector('.app')?.dataset.accent === 'Ocean')
    await button('Knowledge').click()
    await page.getByText('Upgrade smoke: the paper kite is blue.', { exact: true }).waitFor()
    for (const [name, size] of Object.entries(voiceFiles)) assert.equal(fs.statSync(path.join(voiceDir, name)).size, size)
    await button('Settings').click()
    await page.locator('.settings aside').getByRole('button', { name: 'Voice', exact: true }).click()
    await page.locator('select').filter({ has: page.locator('option[value="base.en"]') }).selectOption('base.en')
    await page.getByText('Installed locally and isolated in its own folder.').waitFor()
    await page.getByText('Ready · en-US', { exact: true }).waitFor()
    await button('Dismiss').click()
    console.log('PASS 1.3.3 memory, appearance and synthetic voice metadata survive upgrade')
    for (const name of ['Home', 'Knowledge', 'Settings']) {
      await button(name).click()
      if (name === 'Home') await page.getByLabel('Message Kai').waitFor()
      if (name === 'Knowledge') await page.getByText('Upgrade smoke: the paper kite is blue.', { exact: true }).waitFor()
      if (name === 'Settings') await page.locator('.settings aside').waitFor()
    }
    const size = await app.evaluate(({ BrowserWindow }) => {
      const w = BrowserWindow.getAllWindows()[0]
      w.setSize(590, 420)
      return { minimum: w.getMinimumSize(), bounds: w.getBounds() }
    })
    assert.deepEqual(size.minimum, [590, 420])
    assert.ok(size.bounds.width >= 590 && size.bounds.height >= 420)
    await button('Dismiss').click()
    await button('Home').click()
    await page.getByLabel('Message Kai').waitFor()
    await button('Workspace').click()
    await page.getByRole('heading', { name: 'Workspace', exact: true }).waitFor()
    await button('Close workspace').click()
    await button('Voice').click()
    await page.locator('.settings aside').getByRole('button', { name: 'Voice', exact: true }).waitFor()
    await button('Dismiss').click()
    assert.deepEqual(errors, [], 'Uncaught renderer errors')
    console.log('PASS navigation, minimum window and no renderer errors')
  } catch (error) {
    if (page) await page.screenshot({ path: path.join(temp, 'failure.png') }).catch(() => {})
    console.error(error)
    if (errors.length) console.error('Renderer errors:', errors)
    process.exitCode = 1
  } finally {
    await close()
    console.log('Isolated test files:', temp)
  }
})()
