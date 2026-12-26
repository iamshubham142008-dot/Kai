'use strict'
const { _electron } = require('playwright-core')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

const work = __dirname
const root = path.join(work, 'smoke-profile')
fs.mkdirSync(root, { recursive: true })
const profile = fs.mkdtempSync(path.join(root, 'run-'))
const local = path.join(profile, 'local')
const roaming = path.join(profile, 'roaming')
fs.mkdirSync(local)
fs.mkdirSync(roaming)
const executablePath = path.join(work, 'runtime', 'Kai.exe')
const errors = []
let app, page
const button = (name) => page.getByRole('button', { name, exact: true })
const screenshot = (name) => page.screenshot({ path: path.join(work, `smoke-${name}.png`) })

;(async () => {
  try {
    app = await _electron.launch({
      executablePath,
      env: { ...process.env, LOCALAPPDATA: local, APPDATA: roaming, KAI_TEST_MODE: '1' },
      timeout: 30000,
    })
    page = await app.firstWindow({ timeout: 30000 })
    page.on('pageerror', (error) => errors.push(error.stack || error.message))
    page.setDefaultTimeout(15000)
    await button('Home').waitFor()
    await page.getByLabel('Message Kai').waitFor()
    await page.waitForFunction(() => document.querySelector('.engine small')?.textContent !== 'Checking…', undefined, { timeout: 30000 })
    assert.equal(await page.locator('.toast').count(), 0, 'Unexpected startup error')
    await screenshot('home')
    console.log('PASS boot')

    await page.getByLabel('Message Kai').fill('2 + 2')
    await page.waitForFunction(() => {
      const send = document.querySelector('button[aria-label="Send"]')
      return send && !send.disabled
    })
    await button('Send').click()
    await page.getByText('4', { exact: true }).waitFor()
    console.log('PASS arithmetic')

    await button('Knowledge').click()
    await button('New memory').click()
    await page.getByPlaceholder('What should Kai remember?').fill('Smoke test: the paper kite is blue.')
    await button('Save memory').click()
    await page.getByText('Smoke test: the paper kite is blue.', { exact: true }).waitFor()
    await button('Home').click()
    await button('Knowledge').click()
    await page.getByPlaceholder('Search your memories').fill('paper kite')
    await page.getByText('Smoke test: the paper kite is blue.', { exact: true }).waitFor()
    await screenshot('memory')
    console.log('PASS memory creation and recall')

    await button('Settings').click()
    const settingsTab = (name) => page.locator('.settings aside').getByRole('button', { name, exact: true })
    const tabs = ['General', 'AI models', 'Voice', 'Camera', 'Appearance', 'Privacy', 'Diagnostics']
    for (const tab of tabs) {
      await settingsTab(tab).click()
      assert.match((await settingsTab(tab).getAttribute('class')) || '', /selected/, `${tab} did not become selected`)
    }
    console.log('PASS settings tabs')
    await button('Run checks').click()
    await page.locator('.settings .row').filter({ has: page.getByText('IPC', { exact: true }) }).getByText('Connected', { exact: true }).waitFor({ timeout: 60000 })
    await screenshot('diagnostics')
    console.log('PASS diagnostics')

    await settingsTab('AI models').click()
    const connections = page.locator('.connections')
    await connections.getByRole('button', { name: /Cloud.*Your API key/ }).click()
    await connections.getByLabel('API key').fill('smoke-test-dummy-key')
    await connections.getByLabel('Model', { exact: true }).fill('smoke-test-model')
    await connections.getByRole('button', { name: 'Save & activate' }).click()
    await connections.getByText('Key saved', { exact: true }).waitFor()
    const selectedProvider = await connections.locator('#connections-provider option:checked').textContent()
    await connections.locator('.connections__status').getByText(selectedProvider.trim(), { exact: true }).waitFor()
    await screenshot('cloud')
    await connections.getByRole('button', { name: /Local.*On this device/ }).click()
    await connections.getByRole('button', { name: 'Use local' }).click()
    await connections.locator('.connections__status').getByText('Local', { exact: true }).waitFor()
    await connections.getByRole('button', { name: /Cloud.*Your API key/ }).click()
    await connections.getByRole('button', { name: 'Remove key' }).click()
    await connections.getByRole('button', { name: 'Yes, remove' }).click()
    await connections.getByText('No key saved', { exact: true }).waitFor()
    await connections.locator('.connections__status').getByText('Local', { exact: true }).waitFor()
    console.log('PASS provider save, local switch and key removal')

    await settingsTab('Appearance').click()
    await button('Light').click()
    await page.waitForFunction(() => document.querySelector('.app')?.classList.contains('light'))
    await button('Ocean').click()
    await page.waitForFunction(() => document.querySelector('.app')?.dataset.accent === 'Ocean')
    await screenshot('appearance')
    console.log('PASS theme and accent')

    await button('Dismiss').click()
    await button('Home').click()
    await button('New chat').click()
    await page.getByLabel('Message Kai').fill('/timer 60m')
    await button('Send').click()
    await page.getByText(/^Timer set for /).waitFor()
    console.log('PASS timer')

    const before = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].getBounds())
    await button('Compact mode').click()
    await page.waitForFunction(() => window.innerWidth <= 400)
    await screenshot('compact')
    await button('Expand').click()
    await page.waitForFunction((width) => window.innerWidth >= Math.min(width - 20, 590), before.width)
    assert.deepEqual(errors, [], 'Uncaught renderer errors')
    console.log('PASS compact and expand')
    console.log(`PASS no uncaught renderer errors; profile: ${profile}`)
  } catch (error) {
    if (page) await screenshot('failure').catch(() => {})
    console.error(error)
    if (errors.length) console.error('Renderer errors:', errors)
    process.exitCode = 1
  } finally {
    if (app) await app.evaluate(({ app }) => app.quit()).catch(() => {})
    if (app) await app.close().catch(() => {})
  }
})()

