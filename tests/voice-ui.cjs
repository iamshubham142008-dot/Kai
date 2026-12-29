const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { chromium } = require('playwright-core')

const executablePath = process.env.KAI_TEST_BROWSER || [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
].find(fs.existsSync)
if (!executablePath) throw Error('Set KAI_TEST_BROWSER to a Chromium browser executable')

async function openKai(browser, active, settings = {}) {
  const page = await browser.newPage()
  page.setDefaultTimeout(10000)
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  const assets = path.resolve(__dirname, '../app/dist')
  const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2' }
  await page.route('**/*', route => {
    const url = new URL(route.request().url())
    if (url.origin !== 'http://localhost') return route.abort()
    const file = path.resolve(assets, url.pathname === '/' ? 'index.html' : url.pathname.slice(1))
    if (!file.startsWith(assets + path.sep) || !fs.existsSync(file)) return route.abort()
    return route.fulfill({ path: file, contentType: types[path.extname(file)] || 'application/octet-stream' })
  })
  await page.addInitScript(({ provider, settings }) => {
    let config = { model: 'local-model', internet: true, microphone: true, ...settings }
    const voice = window.testVoice = {
      text: 'Explain rainfall briefly',
      hold: false,
      release: null,
      calls: [],
      captures: 0,
      playbackStarted: 0,
      playbackEnded: 0,
      playbackStopped: 0,
      speechSeconds: 1,
    }
    // Feed the renderer's speech detector simulated speech followed by silence.
    Object.defineProperty(navigator.mediaDevices, 'getUserMedia', { value: async () => {
      voice.captures++
      const audio = new AudioContext()
      const tone = audio.createOscillator()
      const sink = audio.createMediaStreamDestination()
      tone.connect(sink)
      tone.start()
      tone.stop(audio.currentTime + 1.5)
      return sink.stream
    } })
    const createBufferSource = AudioContext.prototype.createBufferSource
    AudioContext.prototype.createBufferSource = function () {
      const source = createBufferSource.call(this)
      const start = source.start.bind(source)
      const stop = source.stop.bind(source)
      source.start = (...args) => {
        voice.playbackStarted++
        return start(...args)
      }
      source.stop = (...args) => {
        voice.playbackStopped++
        return stop(...args)
      }
      source.addEventListener('ended', () => { voice.playbackEnded++ })
      return source
    }
    function speechAudio() {
      // A silent PCM WAV lets the renderer exercise its real playback queue.
      const sampleRate = 8000
      const dataBytes = voice.speechSeconds * sampleRate * 2
      const bytes = new Uint8Array(44 + dataBytes)
      const wav = new DataView(bytes.buffer)
      const tag = (offset, value) => bytes.set(new TextEncoder().encode(value), offset)
      tag(0, 'RIFF')
      wav.setUint32(4, dataBytes + 36, true)
      tag(8, 'WAVEfmt ')
      wav.setUint32(16, 16, true)
      wav.setUint16(20, 1, true)
      wav.setUint16(22, 1, true)
      wav.setUint32(24, sampleRate, true)
      wav.setUint32(28, sampleRate * 2, true)
      wav.setUint16(32, 2, true)
      wav.setUint16(34, 16, true)
      tag(36, 'data')
      wav.setUint32(40, dataBytes, true)
      let binary = ''
      for (const byte of bytes) binary += String.fromCharCode(byte)
      return btoa(binary)
    }
    const listeners = new Set()
    voice.emit = event => {
      for (const listen of listeners) listen(event)
    }
    window.kai = {
      listen: onEvent => {
        listeners.add(onEvent)
        return () => listeners.delete(onEvent)
      },
      call: async (op, args = {}) => {
        if (op === 'init') return {
          config,
          hardware: {},
          voiceStatus: { sttReady: true, ttsReady: true },
        }
        if (op === 'config') return config = { ...config, ...args }
        if (op === 'tts') return speechAudio()
        if (op === 'stt') {
          const result = { text: voice.text, language: 'en' }
          if (voice.hold) await new Promise(resolve => { voice.release = resolve })
          return result
        }
        if (op === 'providers') return {
          active: provider,
          providers: [{ id: 'openai', name: 'OpenAI', model: 'test-model', models: ['test-model'], hasKey: true }],
        }
        if (op === 'rows' || op === 'events') return []
        if (op === 'verify') return { online: true, installed: true }
        if (op === 'chat' || op === 'cloudChat') {
          voice.calls.push({ op, text: args.text })
          if (settings.holdFollowup && voice.calls.length === 1) voice.hold = true
          return `Model reply ${voice.calls.length}`
        }
        return null
      },
    }
  }, { provider: active, settings })
  await page.goto('http://localhost/')
  const input = page.getByRole('textbox', { name: 'Message Kai' })
  await input.waitFor()
  return {
    page, input, errors,
    mic: name => page.locator('form').getByRole('button', { name, exact: true }),
    calls: () => page.evaluate(() => window.testVoice.calls),
  }
}

;(async () => {
  const browser = await chromium.launch({ executablePath, headless: true })
  try {
    const { page, input, mic, calls, errors } = await openKai(browser, 'local')
    await input.fill('Unsent manual draft')
    await mic('Talk to Kai').click()
    await page.getByText('Model reply 1', { exact: true }).waitFor().catch(async error => {
      console.error('Local voice status', { calls: await calls(), errors, text: await page.locator('body').innerText() })
      throw error
    })
    assert.deepEqual(await calls(), [{ op: 'chat', text: 'Explain rainfall briefly' }])
    assert.equal(await input.inputValue(), 'Unsent manual draft')

    await page.evaluate(() => {
      Object.assign(window.testVoice, { text: 'Cancelled transcript', hold: true })
    })
    await mic('Talk to Kai').click()
    await page.waitForFunction(() => window.testVoice.release !== null)
    await mic('Stop listening').click()
    await page.evaluate(() => window.testVoice.release())
    assert.equal(await input.inputValue(), 'Unsent manual draft')
    assert.equal((await calls()).length, 1)

    await page.evaluate(() => { window.testVoice.release = null })
    await mic('Talk to Kai').click()
    await page.waitForFunction(() => window.testVoice.release !== null)
    await input.fill('Explain thunder briefly')
    await input.press('Enter')
    await page.getByText('Model reply 2', { exact: true }).waitFor()
    await mic('Talk to Kai').waitFor()
    await page.evaluate(() => window.testVoice.release())
    assert.equal(await input.inputValue(), '')
    assert.deepEqual(await calls(), [
      { op: 'chat', text: 'Explain rainfall briefly' },
      { op: 'chat', text: 'Explain thunder briefly' },
    ])
    assert.deepEqual(errors, [])
    await page.close()

    const cloud = await openKai(browser, 'openai')
    await cloud.mic('Talk to Kai').click()
    await cloud.page.getByText('Review your transcript, then press Send.', { exact: true }).waitFor()
    assert.equal(await cloud.input.inputValue(), 'Explain rainfall briefly')
    assert.deepEqual(await cloud.calls(), [])
    await cloud.input.press('Enter')
    await cloud.page.getByText('Model reply 1', { exact: true }).waitFor()
    assert.deepEqual(await cloud.calls(), [{ op: 'cloudChat', text: 'Explain rainfall briefly' }])
    await cloud.page.getByRole('button', { name: 'Settings', exact: true }).click()
    await cloud.page.getByRole('dialog', { name: 'Settings' }).getByRole('button', { name: 'Voice', exact: true }).click()
    const autoSend = cloud.page.getByRole('switch', { name: 'Auto-send voice transcripts to Cloud AI' })
    assert.equal(await autoSend.getAttribute('aria-checked'), 'false')
    await autoSend.click()
    await cloud.page.waitForFunction(() => document.querySelector('[aria-label="Auto-send voice transcripts to Cloud AI"]')?.getAttribute('aria-checked') === 'true')
    await cloud.page.keyboard.press('Escape')
    await cloud.input.fill('Unsent cloud draft')
    await cloud.page.evaluate(() => { window.testVoice.text = 'Explain why rainbows appear' })
    await cloud.mic('Talk to Kai').click()
    await cloud.page.getByText('Model reply 2', { exact: true }).waitFor()
    assert.equal(await cloud.input.inputValue(), 'Unsent cloud draft')
    assert.deepEqual((await cloud.calls()).at(-1), { op: 'cloudChat', text: 'Explain why rainbows appear' })
    await cloud.page.evaluate(() => { window.testVoice.text = 'Shut down my computer' })
    await cloud.mic('Talk to Kai').click()
    await cloud.page.getByText('Review this command, then press Send to continue.', { exact: true }).waitFor()
    assert.equal(await cloud.input.inputValue(), 'Unsent cloud draft\nShut down my computer')
    assert.equal((await cloud.calls()).length, 2)
    assert.deepEqual(cloud.errors, [])
    await cloud.page.close()

    const handsFree = await openKai(browser, 'local', { continuousVoice: true, speak: true })
    const voiceCount = name => handsFree.page.evaluate(key => window.testVoice[key], name)
    await handsFree.input.fill('Explain a hailstorm')
    await handsFree.input.press('Enter')
    await handsFree.page.waitForFunction(() => window.testVoice.playbackEnded === 1)
    await handsFree.page.waitForTimeout(550)
    assert.equal(await voiceCount('captures'), 0, 'Typed replies must not arm the microphone')

    await handsFree.mic('Talk to Kai').click()
    await handsFree.page.waitForFunction(() => window.testVoice.playbackStarted === 2)
    assert.equal(await voiceCount('captures'), 1, 'Listening must wait for speech playback')
    await handsFree.page.evaluate(() => {
      Object.assign(window.testVoice, { text: 'Explain a cloudburst', speechSeconds: 4 })
    })
    await handsFree.page.waitForFunction(() => window.testVoice.playbackEnded === 2 && window.testVoice.captures === 2)
    await handsFree.page.waitForFunction(() => window.testVoice.playbackStarted === 3)
    assert.equal(await voiceCount('captures'), 2)
    await handsFree.mic('Talk to Kai').click()
    await handsFree.page.waitForFunction(() => window.testVoice.playbackStopped === 1 && window.testVoice.captures === 3)
    await handsFree.mic('Stop listening').click()
    await handsFree.page.waitForTimeout(600)
    assert.equal(await voiceCount('captures'), 3, 'Stopping listening must also stop the hands-free session')
    assert.deepEqual(await handsFree.calls(), [
      { op: 'chat', text: 'Explain a hailstorm' },
      { op: 'chat', text: 'Explain rainfall briefly' },
      { op: 'chat', text: 'Explain a cloudburst' },
    ])
    assert.deepEqual(handsFree.errors, [])
    await handsFree.page.close()

    const silent = await openKai(browser, 'local', { continuousVoice: true, holdFollowup: true })
    await silent.mic('Talk to Kai').click()
    await silent.page.getByText('Model reply 1', { exact: true }).waitFor()
    await silent.page.waitForFunction(() => window.testVoice.captures === 2 && window.testVoice.release !== null)
    await silent.page.evaluate(() => window.testVoice.emit({ event: 'hide' }))
    await silent.mic('Talk to Kai').waitFor()
    await silent.page.evaluate(() => window.testVoice.release())
    await silent.page.waitForTimeout(600)
    assert.equal((await silent.calls()).length, 1, 'Hiding Kai must cancel a hands-free follow-up')
    assert.deepEqual(silent.errors, [])
    console.log('PASS local voice submission, voice cancellation, cloud review and opt-in, hands-free follow-ups, and playback interruption')
  } finally {
    await browser.close()
  }
})().catch(error => { console.error(error); process.exitCode = 1 })
