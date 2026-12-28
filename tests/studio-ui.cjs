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

const distRoot = path.resolve(__dirname, '../app/dist')
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'kai-studio-ui-'))

;(async () => {
  let context
  try {
    context = await chromium.launchPersistentContext(profile, {
      executablePath,
      headless: true,
      args: ['--disable-background-networking'],
    })
    await context.route('**/*', (route) => {
      const url = new URL(route.request().url())
      if (url.origin !== 'http://localhost') return route.abort()
      const name = url.pathname === '/' ? 'index.html' : url.pathname.slice(1)
      const file = path.resolve(distRoot, name)
      if (!file.startsWith(distRoot + path.sep) || !fs.existsSync(file)) return route.abort()
      const types = {
        '.html': 'text/html',
        '.js': 'text/javascript',
        '.css': 'text/css',
        '.woff2': 'font/woff2',
        '.svg': 'image/svg+xml',
        '.png': 'image/png',
        '.jpg': 'image/jpeg',
      }
      return route.fulfill({ path: file, contentType: types[path.extname(file)] || 'application/octet-stream' })
    })

    await context.addInitScript(() => {
      const cfg = { model: 'qwen2.5vl:3b', internet: true, microphone: true, offlineMode: false, redactSensitive: true }
      const routines = [{
        id: 'starter-study-mode',
        name: 'Student Study Mode',
        trigger: 'study mode',
        description: 'Open docs + timer',
        steps: [{ type: 'notify', value: 'Study!', label: 'Notify' }],
      }]
      window.kai = {
        listen: (fn) => { window._kaiListen = fn; return () => {} },
        call: async (op, args = {}) => {
          if (op === 'init') {
            return {
              config: cfg,
              isFresh: Boolean(window._mockFresh),
              hardware: { ramGB: 15.2, cpuCores: 8, freeGB: 150, gpu: 'No NVIDIA reading', vram: 0, recommendedModel: 'qwen2.5vl:3b', installNote: 'Recommended 3B model' },
              voiceStatus: { sttReady: true, ttsReady: true },
              apps: ['vs code', 'notepad', 'chrome'],
              shortcuts: { spotlight: { accel: 'Alt+Space', registered: true } },
              sensors: { mic: false, camera: false, screen: false, offline: Boolean(cfg.offlineMode) },
              defaultRoutines: routines,
              routines: [],
            }
          }
          if (op === 'config') { Object.assign(cfg, args); return { ...cfg } }
          if (op === 'providers') return { active: 'local', providers: [] }
          if (op === 'rows') return []
          if (op === 'events') return []
          if (op === 'stats') return { cpu: 12, ram: 42 }
          if (op === 'verify') return { online: true, installed: true, detail: 'Ready' }
          if (op === 'chatLoad') return null
          if (op === 'filesListRoots') return { roots: ['C:/Docs'], count: 1, contentIndexed: 1, indexedAt: Date.now() }
          if (op === 'filesListUndo') return []
          if (op === 'filesSearch') return { needsIndex: false, meta: { count: 1, contentIndexed: 1 }, results: [{ name: 'notes.pdf', path: 'C:/Docs/notes.pdf', folder: 'Docs', size: 2048, mtime: Date.now(), ext: '.pdf', matchReason: 'Semantic', snippet: 'Thermodynamics entropy summary.' }] }
          if (op === 'filesPreview') return { name: 'notes.pdf', path: 'C:/Docs/notes.pdf', ext: '.pdf', size: 2048, status: 'ok', preview: '[Page 1]\nEntropy always increases.' }
          if (op === 'filesDuplicates') return { totalGroups: 1, recoverableBytes: 4096, groups: [{ hash: 'abc', size: 4096, files: [{ name: 'a.pdf', path: 'C:/Docs/a.pdf', folder: 'Docs' }, { name: 'a-copy.pdf', path: 'C:/Docs/a-copy.pdf', folder: 'Docs' }] }] }
          if (op === 'knowledgeList') return [{ id: 'd1', title: 'biology.pdf', ext: '.pdf', collection: 'Biology', chunkCount: 4, wordCount: 420, readingMin: 2, size: 4096, status: 'ok', topics: ['cells', 'atp'], summary: 'Overview of cellular energy.', preview: 'Cells and ATP.' }]
          if (op === 'knowledgeCollections') return [{ name: 'Biology', count: 1 }]
          if (op === 'knowledgeChatLoad') return []
          if (op === 'knowledgeSearch') return { excerpts: [{ docId: 'd1', title: 'biology.pdf', locator: 'Page 1', path: 'C:/Docs/biology.pdf', text: 'ATP powers cells.', highlight: 'ATP powers cells.' }], context: '[1] biology.pdf (Page 1): ATP powers cells.' }
          if (op === 'semanticStatus') return { engine: 'Hybrid Semantic', embeddingModel: null, offline: true }
          if (op === 'spotlightSearch') return { query: args.query, math: args.query === '24 * 7' ? '168' : null, files: [{ name: 'notes.pdf', path: 'C:/Docs/notes.pdf', folder: 'Docs', size: 2048, matchReason: 'Semantic' }], knowledge: [{ title: 'biology.pdf', locator: 'Page 1', path: 'C:/Docs/biology.pdf', highlight: 'Cells and ATP', matchReason: 'Exact' }], memories: [] }
          if (op === 'classifyText') return { kind: 'error', suggested: 'error', label: 'Error / Log' }
          if (op === 'chat' && args.text && args.text.includes('flashcards')) return 'Q1: What powers cells?\nA1: ATP molecules.\n\nQ2: Where is ATP made?\nA2: Mitochondria.'
          if (op === 'chat') return 'Transformed result from Kai [1]'
          if (op === 'captureSources') return [{ id: 'screen:1', name: 'Display 1', kind: 'screen', thumbnail: 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==' }]
          if (op === 'briefingData') return { generatedAt: Date.now(), name: 'Alex', offline: false, tasks: [], reminders: [], overdue: [], todayDue: [], projects: [], suggestions: ['1 suggestion'], knowledgeCount: 1, fileIndex: { count: 1 } }
          if (op === 'accessLog') return [{ id: 1, category: 'cloud', target: 'OpenAI', detail: 'Redacted 1 item', local: false, redacted: 1, at: Date.now() }]
          if (op === 'math') return args.text === '24 * 7' ? '168' : null
          if (op === 'detectSensitive') return { count: args.text.includes('sk-') ? 1 : 0 }
          if (op === 'redactPreview') return { count: 1, text: '[REDACTED_KEY]' }
          return null
        },
      }
    })

    const page = context.pages()[0] || await context.newPage()
    page.setDefaultTimeout(10000)
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))

    await page.goto('http://localhost/')
    await page.getByLabel('Message Kai').waitFor()

    // Navigate all new Workspace studio views
    await page.getByRole('button', { name: 'Files', exact: true }).click()
    await page.getByText('Semantic File Search').waitFor()
    await page.getByText('notes.pdf').waitFor()
    await page.getByRole('button', { name: 'Preview', exact: true }).first().click()
    await page.getByText('Entropy always increases.').waitFor()
    await page.getByRole('button', { name: 'Find duplicates' }).click()
    await page.getByText('Duplicate Files (1 groups', { exact: false }).waitFor()

    await page.locator('nav.bloom-nav').getByRole('button', { name: 'Knowledge', exact: true }).click()
    await page.getByText('Personal Knowledge').waitFor()
    await page.getByText('biology.pdf').waitFor()
    await page.getByText('Hybrid Semantic', { exact: true }).waitFor()
    await page.getByRole('button', { name: 'Flashcards' }).click()
    await page.getByText('Flashcard 1 / 2').waitFor()
    await page.locator('.studio-flashcard').click()
    await page.locator('.studio-flashcard').getByText('ATP molecules.').waitFor()
    await page.getByRole('button', { name: '[1] biology.pdf · Page 1' }).click()
    await page.locator('.studio-preview-box').getByText('ATP powers cells.').waitFor()

    await page.getByRole('button', { name: 'Routines', exact: true }).click()
    await page.getByText('Smart Routines').waitFor()
    await page.getByText('Student Study Mode').waitFor()

    await page.getByRole('button', { name: 'Briefing', exact: true }).click()
    await page.getByRole('heading', { name: /Good (morning|afternoon|evening), Alex/ }).waitFor()
    await page.getByText('1 suggestion').waitFor()

    await page.getByRole('button', { name: 'Meeting', exact: true }).click()
    await page.getByText('Meeting Assistant').waitFor()
    const startRec = page.getByRole('button', { name: 'Start recording' })
    assert.equal(await startRec.isDisabled(), true, 'Meeting recording must require consent first')
    await page.locator('.studio-consent-box input[type="checkbox"]').check()
    assert.equal(await startRec.isDisabled(), false)

    await page.getByRole('button', { name: 'Activity', exact: true }).click()
    await page.getByText('Privacy & Access Log').waitFor()
    await page.getByText('1 redacted').waitFor()

    // Verify Trust Center inside Settings -> Privacy + Offline pill
    await page.getByRole('button', { name: 'Settings', exact: true }).click()
    const settingsDlg = page.getByRole('dialog', { name: 'Settings' })
    await settingsDlg.getByRole('button', { name: 'Voice', exact: true }).click()
    await settingsDlg.getByText('Companion Personality & Modes').waitFor()
    await settingsDlg.getByRole('button', { name: 'Privacy', exact: true }).click()
    await settingsDlg.getByText('Trust & Security Center').waitFor()
    await settingsDlg.getByLabel('Complete offline mode').check()
    await page.getByText('OFFLINE', { exact: true }).waitFor()

    // Test Onboarding wizard on a fresh install
    const fresh = await context.newPage()
    fresh.on('pageerror', (e) => errors.push('onboarding: ' + e.message))
    await fresh.addInitScript(() => { window._mockFresh = true })
    await fresh.goto('http://localhost/')
    await fresh.getByText('Welcome to Kai — Ready in 60 seconds').waitFor()
    await fresh.getByRole('button', { name: 'Next →' }).click()
    await fresh.getByText('Three ways to use Kai').waitFor()
    await fresh.getByRole('button', { name: 'Next →' }).click()
    await fresh.getByRole('button', { name: 'Start Workspace only' }).click()
    await fresh.getByLabel('Message Kai').waitFor()

    // Test Spotlight 2.0 standalone page
    const spot = await context.newPage()
    spot.on('pageerror', (e) => errors.push('spotlight: ' + e.message))
    await spot.goto('http://localhost/spotlight.html')
    await spot.getByLabel('Spotlight command').fill('24 * 7')
    await spot.locator('#spot-math-preview').waitFor({ state: 'visible' })
    assert.equal(await spot.locator('#spot-math-val').textContent(), '168')
    await spot.getByRole('button', { name: 'Run' }).click()
    await spot.locator('#spot-answer').getByText('168', { exact: true }).waitFor()
    await spot.getByRole('tab', { name: 'Files' }).click()
    await spot.getByText('notes.pdf').waitFor()
    await spot.getByRole('tab', { name: 'Screen' }).click()
    await spot.getByRole('button', { name: 'Pick window' }).click()
    await spot.getByText('Display 1').waitFor()
    await spot.getByRole('tab', { name: 'Text AI' }).click()
    await spot.locator('#spot-selection-text').fill('TypeError: sk-test1234567890123456')
    await spot.locator('#spot-selection-text').dispatchEvent('input')
    await spot.getByText('auto-redacted', { exact: false }).waitFor()
    await spot.getByText('Error / Log', { exact: true }).waitFor()
    await spot.getByRole('button', { name: 'Explain error' }).click()
    await spot.getByRole('button', { name: 'Compare diff' }).click()
    await spot.locator('#spot-diff-wrap').waitFor({ state: 'visible' })

    // Test Orb standalone page
    const orb = await context.newPage()
    orb.on('pageerror', (e) => errors.push('orb: ' + e.message))
    await orb.goto('http://localhost/orb.html')
    await orb.locator('#orb').waitFor()
    await orb.evaluate(() => window._kaiListen({ event: 'sensors', sensors: { mic: true, state: 'Listening', level: 0.4 } }))
    assert.equal(await orb.locator('#orb').getAttribute('data-state'), 'Listening')
    assert.equal(await orb.locator('#orb-badge').isVisible(), true)

    assert.deepEqual(errors, [])
    console.log('PASS Kai 1.5.0 Workspace studio, Meeting consent, Trust Center, Offline pill, Spotlight, and Orb UI')
  } finally {
    if (context) await context.close()
    fs.rmSync(profile, { recursive: true, force: true })
  }
})().catch((err) => {
  console.error(err)
  process.exitCode = 1
})
