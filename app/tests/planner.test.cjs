const { test } = require('node:test')
const assert = require('node:assert/strict')
const path = require('node:path')
const { pathToFileURL } = require('node:url')
const { createInAppBrowser } = require('../electron/inapp-browser.cjs')

async function loadPlanner() {
  const url = pathToFileURL(path.resolve(__dirname, '../dist/assets/kai-planner.js')).href
  return import(url)
}

test('fast-path planner splits YouTube and Spotify requests into visible goals', async () => {
  const { planFastTask } = await loadPlanner()
  const yt = planFastTask('open yt and play any weeknd song')
  assert.equal(yt.kind, 'youtube_play')
  assert.equal(yt.query, 'weeknd song')
  assert.equal(yt.goals.length, 4)

  const yt2 = planFastTask('open youtube, search lofi beats and play it')
  assert.equal(yt2.kind, 'youtube_play')
  assert.equal(yt2.query, 'lofi beats')

  const sp = planFastTask('play morning jazz on spotify')
  assert.equal(sp.kind, 'spotify_play')
  assert.equal(sp.query, 'morning jazz')

  const bing = planFastTask('search for weather forecast', { defaultEngine: 'Edge (Bing)' })
  assert.equal(bing.label, 'Bing')
  assert.match(bing.url, /^https:\/\/www\.bing\.com\/search\?q=/)

  // Keep explicit external browser requests and local apps out of the in-app planner
  assert.equal(planFastTask('open youtube on google chrome'), null)
  assert.equal(planFastTask('open notepad'), null)
  assert.equal(planFastTask('open calculator'), null)
})

test('agent planner triggers for multi-step web and screen tasks only', async () => {
  const { shouldUseAgentPlanner, stripAgentPrefix, parsePlannerJSON } = await loadPlanner()
  assert.equal(shouldUseAgentPlanner('open wikipedia and search for Mars and summarize it'), true)
  assert.equal(shouldUseAgentPlanner('take access of my screen and open settings'), true)
  assert.equal(shouldUseAgentPlanner('/do find latest release'), true)
  assert.equal(stripAgentPrefix('/do find latest release'), 'find latest release')
  assert.equal(shouldUseAgentPlanner('explain quantum computing'), false)
  assert.equal(shouldUseAgentPlanner('write an email to alex@example.com saying hi'), false)
  assert.deepEqual(
    parsePlannerJSON('```json\n{"mode":"browser","goals":["Open Wikipedia"],"startUrl":"https://en.wikipedia.org"}\n```'),
    { mode: 'browser', goals: ['Open Wikipedia'], startUrl: 'https://en.wikipedia.org' },
  )
})

test('in-app browser reloads stale YouTube query, blocks file://, and protects password inputs', async () => {
  const inapp = createInAppBrowser()
  let curUrl = 'https://www.youtube.com/results?search_query=old'
  const loaded = []
  inapp.setWebview({
    isDestroyed: () => false,
    isLoadingMainFrame: () => false,
    getURL: () => curUrl,
    getTitle: () => 'YouTube',
    loadURL: async (u) => {
      loaded.push(u)
      curUrl = u
    },
    once: () => {},
    removeListener: () => {},
    executeJavaScript: async (script) => {
      if (script.includes('ytd-video-renderer')) {
        return { pick: { title: 'The Weeknd - Blinding Lights', href: 'https://www.youtube.com/watch?v=4NRXx6U8ABQ', score: 4 } }
      }
      if (script.includes('.ytp-skip-ad-button')) {
        return { found: true, playing: true }
      }
      if (script.includes('password')) {
        return { ok: false, blocked: 'password', reason: 'Enter passwords directly in the browser panel.' }
      }
      return { ok: true }
    },
  })

  const res = await inapp.handle({ op: 'youtube_play', query: 'weeknd song' })
  assert.equal(res.ok, true)
  assert.equal(res.playing, true)
  assert.equal(loaded[0], 'https://www.youtube.com/results?search_query=weeknd%20song')
  assert.equal(loaded[1], 'https://www.youtube.com/watch?v=4NRXx6U8ABQ')

  await assert.rejects(() => inapp.handle({ op: 'go', action: 'navigate', url: 'file:///C:/Windows' }), /HTTP or HTTPS/)
  const pw = await inapp.handle({ op: 'type_text', text: 'secret' })
  assert.equal(pw.blocked, 'password')
})
