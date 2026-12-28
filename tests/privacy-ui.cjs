const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { chromium } = require('../../Kai-1.3.0-Source/node_modules/playwright-core')

const executablePath = process.env.KAI_TEST_BROWSER || [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
].find(fs.existsSync)
if (!executablePath) throw Error('Set KAI_TEST_BROWSER to a Chromium browser executable')
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'kai-privacy-ui-'))

;(async () => {
  let context
  try {
    context = await chromium.launchPersistentContext(profile, {
      executablePath, headless: true, args: ['--disable-background-networking'],
    })
    await context.route('**/*', route => {
      const url = new URL(route.request().url())
      if (url.origin !== 'http://localhost') return route.abort()
      const name = url.pathname === '/' ? 'index.html' : url.pathname.slice(1)
      const file = path.resolve(__dirname, '../app/dist', name)
      const root = path.resolve(__dirname, '../app/dist') + path.sep
      if (!file.startsWith(root) || !fs.existsSync(file)) return route.abort()
      const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2' }
      return route.fulfill({ path: file, contentType: types[path.extname(file)] || 'application/octet-stream' })
    })
    await context.addInitScript(() => {
      const rows = []
      const calls = []
      // Feed the actual speech detector a short synthetic tone followed by silence.
      Object.defineProperty(navigator.mediaDevices, 'getUserMedia', { value: async () => {
        const audio = new AudioContext()
        const tone = audio.createOscillator()
        const sink = audio.createMediaStreamDestination()
        tone.connect(sink)
        tone.start()
        tone.stop(audio.currentTime + 1.5)
        sink.stream.getAudioTracks()[0].addEventListener('ended', () => audio.close())
        return sink.stream
      } })
      let active = 'openai'
      const providers = ['openai', 'gemini'].map(id => ({ id, name: id, model: id + '-model', models: [id + '-model'], hasKey: true }))
      window.testCalls = calls
      window.kai = {
        listen: fn => { window.testEvent = fn; return () => {} },
        call: async (op, args = {}) => {
          if (op === 'init') return { config: { model: 'local-model', internet: true, microphone: true, cloudMemory: false }, hardware: {}, voiceStatus: { sttReady: true } }
          if (op === 'stt') return { text: 'Synthetic voice transcript', language: 'en' }
          if (op === 'providers') return { active, providers }
          if (op === 'providerSave') { active = args.provider; return }
          if (op === 'providerLocal') { active = 'local'; return }
          if (op === 'rows') return rows
          if (op === 'save') { rows.push({ ...args, id: String(rows.length + 1) }); return }
          if (op === 'events') return []
          if (op === 'stats') return {}
          if (op === 'verify') return { online: true, installed: true }
          if (op === 'chatLoad') return null
          if (op === 'cloudChat' || op === 'chat') {
            calls.push({ op, args: JSON.parse(JSON.stringify(args)) })
            return 'model reply ' + calls.length
          }
          if (op === 'contextNotes') return rows.map(row => row.text).join('\n')
          return null
        },
      }
    })
    const page = context.pages()[0] || await context.newPage()
    page.setDefaultTimeout(10000)
    const errors = []
    page.on('pageerror', error => errors.push(error.message))
    await page.goto('http://localhost/')
    const button = name => page.getByRole('button', { name, exact: true })
    const input = page.getByLabel('Message Kai')
    const submit = async text => { await input.fill(text); await button('Send').click() }
    const calls = () => page.evaluate(() => window.testCalls)
    const last = async () => (await calls()).at(-1)
    const reply = async n => page.getByText('model reply ' + n, { exact: true }).waitFor()
    await input.waitFor().catch(async error => { console.error('Page errors', errors); throw error })
    await button('Talk to Kai').click()
    await page.waitForFunction(() => document.querySelector('[aria-label="Message Kai"]').value === 'Synthetic voice transcript')
    assert.equal((await calls()).length, 0, 'dictation submitted before review')
    await input.fill('')
    await submit('generate a strong password')
    const passwordBlock = page.getByText('Generated password:', { exact: false })
    await passwordBlock.waitFor().catch(async error => { console.error('Page errors', errors); throw error })
    const generated = await passwordBlock.locator('..').locator('code').textContent()
    assert(generated && generated.length >= 8, 'generated password must be visible')
    await submit('/note private-marker-4872')
    await page.getByText('Saved in Memory.').waitFor()
    await submit('/recall private-marker-4872')
    await page.getByText('private-marker-4872', { exact: false }).last().waitFor()
    await page.evaluate(() => window.testEvent({ event: 'browserNewTab', url: 'https://example.org/private-tab-marker?secret=private-query' }))
    const guest = page.locator('webview')
    await guest.waitFor({ state: 'attached' })
    await guest.evaluate(node => {
      node.getWebContentsId = () => 17
      node.getURL = () => node.getAttribute('src')
      node.dispatchEvent(new Event('dom-ready'))
    })
    await button('Hide browser').click()
    await submit('Explain rain briefly')
    await reply(1)
    let payload = JSON.stringify(await last())
    assert(!payload.includes(generated), 'generated password leaked into cloud request')
    assert(!payload.includes('private-marker-4872'), 'recalled note leaked into cloud request')
    assert(!payload.includes('private-tab-marker'), 'hidden tab URL leaked into cloud request')
    await submit('What about hail?')
    await reply(2)
    payload = JSON.stringify(await last())
    assert(payload.includes('Explain rain briefly') && payload.includes('model reply 1'), 'same-provider history was lost')
    assert(!payload.includes(generated) && !payload.includes('private-marker-4872'), 'local content leaked into subsequent cloud request')
    await page.locator('.engine').click()
    await page.selectOption('#connections-provider', 'gemini')
    await button('Save & activate').click()
    await page.getByText('Provider saved and activated.').waitFor()
    await button('Dismiss').click()
    await submit('Explain snow briefly')
    await reply(3)
    payload = JSON.stringify(await last())
    assert(!payload.includes('Explain rain briefly') && !payload.includes('model reply 1') && !payload.includes('What about hail?'), 'other provider history leaked')
    await page.locator('.engine').click()
    await page.locator('.connections__mode').first().click()
    await button('Use local').click()
    await page.getByText('Local connection activated.').waitFor()
    await button('Dismiss').click()
    await submit('Explain fog briefly')
    await reply(4)
    payload = JSON.stringify(await last())
    assert(!payload.includes('Explain snow briefly') && !payload.includes('model reply 3'), 'cloud history leaked to local')
    assert.deepEqual(errors, [])
    console.log('PASS renderer privacy, same-provider continuity, and provider isolation')
  } finally {
    if (context) await context.close()
    fs.rmSync(profile, { recursive: true, force: true })
  }
})().catch(error => { console.error(error); process.exitCode = 1 })
