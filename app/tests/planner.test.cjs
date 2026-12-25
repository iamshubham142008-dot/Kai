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

test('handles screenshot commands: spaced aliases, quotes, new window/tab, close & sequences', async () => {
  const { planFastTask, siteMatchesTab } = await loadPlanner()

  // Exact screenshot case 1: "open g mail in a new window"
  const gmailWin = planFastTask('open g mail in a new window')
  assert.equal(gmailWin.kind, 'new_window')
  assert.equal(gmailWin.label, 'Gmail')
  assert.equal(gmailWin.url, 'https://mail.google.com/')

  // New tab variant
  const gmailTab = planFastTask('open g mail in a new tab')
  assert.equal(gmailTab.kind, 'browser_open')
  assert.equal(gmailTab.newTab, true)
  assert.equal(gmailTab.url, 'https://mail.google.com/')

  // Exact screenshot case 2: "close yt and open gmail"
  const seq1 = planFastTask('close yt and open gmail')
  assert.equal(seq1.kind, 'sequence')
  assert.equal(seq1.steps.length, 2)
  assert.equal(seq1.steps[0].kind, 'close_site')
  assert.equal(seq1.steps[0].match, 'youtube')
  assert.equal(seq1.steps[1].kind, 'browser_open')
  assert.equal(seq1.steps[1].url, 'https://mail.google.com/')

  // Exact screenshot case 3: curly-quoted “Close YouTube and open Gmail.”
  const seq2 = planFastTask('“Close YouTube and open Gmail.”')
  assert.equal(seq2.kind, 'sequence')
  assert.equal(seq2.steps[0].kind, 'close_site')
  assert.equal(seq2.steps[0].match, 'youtube')
  assert.equal(seq2.steps[1].kind, 'browser_open')
  assert.equal(seq2.steps[1].url, 'https://mail.google.com/')

  // More natural variants
  assert.equal(planFastTask('close yt').kind, 'close_site')
  assert.equal(planFastTask('pause yt').kind, 'media_site')
  assert.equal(planFastTask('switch to g mail').kind, 'switch_site')
  assert.equal(planFastTask('new tab').kind, 'browser_open')
  assert.equal(planFastTask('open whats app').url, 'https://web.whatsapp.com/')
  assert.equal(planFastTask('open face book').url, 'https://www.facebook.com/')
  assert.equal(planFastTask('open git hub in a new window').kind, 'new_window')
  assert.equal(planFastTask('close it and open gmail').kind, 'sequence')
  assert.equal(planFastTask('pause yt and open g mail').kind, 'sequence')

  // Tab matching avoids confusing Google Search with Gmail
  assert.equal(siteMatchesTab('yt', { url: 'https://www.youtube.com/watch?v=123', title: 'Song' }), true)
  assert.equal(siteMatchesTab('g mail', { url: 'https://mail.google.com/mail/u/0/', title: 'Inbox' }), true)
  assert.equal(siteMatchesTab('google', { url: 'https://mail.google.com/mail/u/0/', title: 'Inbox' }), false)
  assert.equal(siteMatchesTab('google', { url: 'https://www.google.com/search?q=hi', title: 'hi' }), true)

  // Email drafting stays routed to KaiDraft
  assert.equal(planFastTask('open gmail and write an email to alex@example.com saying hi'), null)
  assert.equal(planFastTask('open g mail and write an email to alex@example.com'), null)
})

test('agent planner triggers for multi-step web, tab, and screen tasks only', async () => {
  const { shouldUseAgentPlanner, stripAgentPrefix, parsePlannerJSON } = await loadPlanner()
  assert.equal(shouldUseAgentPlanner('open wikipedia and search for Mars and summarize it'), true)
  assert.equal(shouldUseAgentPlanner('close yt and open gmail'), true)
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

test('multi-tab inapp-browser tracks tabs by wcId, reloads stale query, blocks file://, and protects passwords', async () => {
  const inapp = createInAppBrowser()
  const makeWc = (id, startUrl) => {
    let curUrl = startUrl
    const loaded = []
    return {
      id,
      loaded,
      isDestroyed: () => false,
      isLoadingMainFrame: () => false,
      getURL: () => curUrl,
      getTitle: () => 'Tab ' + id,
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
    }
  }
  const ytWc = makeWc(10, 'https://www.youtube.com/results?search_query=old')
  const gmWc = makeWc(20, 'https://mail.google.com/')
  inapp.setWebview(ytWc)
  inapp.setWebview(gmWc)
  assert.equal((await inapp.handle({ op: 'list' })).length, 2)

  // Explicit wcId routes to ytWc even if active is gmWc
  await inapp.handle({ op: 'activate', wcId: 20 })
  const res = await inapp.handle({ op: 'youtube_play', query: 'weeknd song', wcId: 10 })
  assert.equal(res.ok, true)
  assert.equal(res.playing, true)
  assert.equal(ytWc.loaded[0], 'https://www.youtube.com/results?search_query=weeknd%20song')
  assert.equal(ytWc.loaded[1], 'https://www.youtube.com/watch?v=4NRXx6U8ABQ')
  assert.equal(gmWc.loaded.length, 0)

  await assert.rejects(() => inapp.handle({ op: 'go', action: 'navigate', url: 'file:///C:/Windows', wcId: 20 }), /HTTP or HTTPS/)
  const pw = await inapp.handle({ op: 'type_text', text: 'secret', wcId: 20 })
  assert.equal(pw.blocked, 'password')
})

test('bare play fast-path and intent router handle screenshot follow-ups and avoid plain Q&A', async () => {
  const { planFastTask, shouldUseIntentRouter, buildRoutePrompt, parseRouterResult } = await loadPlanner()

  // Exact screenshot case: "play any karan aujhla song" with YouTube open (no "on yt" needed!)
  const ka = planFastTask('play any karan aujhla song', {
    browserOpen: true,
    tabs: [{ url: 'https://www.youtube.com/', title: 'YouTube' }],
  })
  assert.equal(ka.kind, 'youtube_play')
  assert.equal(ka.query, 'karan aujhla song')

  // If Spotify is open and YouTube is not, bare play targets Spotify
  const sp = planFastTask('play softly', {
    browserOpen: true,
    tabs: [{ url: 'https://open.spotify.com/', title: 'Spotify' }],
  })
  assert.equal(sp.kind, 'spotify_play')
  assert.equal(sp.query, 'softly')

  // Bare "play" / "play music" stay untouched for system media controls
  assert.equal(planFastTask('play'), null)
  assert.equal(planFastTask('play music'), null)

  // Exact screenshot case: "yes do it" routes through Intent Router when conversation history exists
  assert.equal(shouldUseIntentRouter('yes do it', { hasHistory: true }), true)
  assert.equal(shouldUseIntentRouter('yes do it', { hasHistory: false }), false)
  assert.equal(shouldUseIntentRouter('play it', { hasHistory: true }), true)
  assert.equal(shouldUseIntentRouter('ditch yt and pull up my mail', { hasHistory: false }), true)
  assert.equal(shouldUseIntentRouter('what is quantum computing', { hasHistory: true }), false)

  const prompt = buildRoutePrompt('yes do it', {
    history: [
      { role: 'user', content: 'suggest a Punjabi song' },
      { role: 'assistant', content: 'I can\'t play audio here, but you can find "Kangana Tera Ni" in your music app.' },
    ],
    tabs: [{ title: 'YouTube', url: 'https://www.youtube.com/' }],
  })
  assert.match(prompt, /Kangana Tera Ni/)
  assert.match(prompt, /youtube\.com/)

  const parsed = parseRouterResult('{"route":"actions","steps":[{"tool":"youtube_play","query":"Kangana Tera Ni","newTab":false}]}')
  assert.equal(parsed.route, 'actions')
  assert.equal(parsed.steps[0].kind, 'youtube_play')
  assert.equal(parsed.steps[0].query, 'Kangana Tera Ni')

  // Rejects unsafe non-http URLs from router
  const bad = parseRouterResult('{"route":"actions","steps":[{"tool":"browser_open","url":"file:///C:/Windows"}]}')
  assert.equal(bad.route, 'chat')
})

test('handles new window/tab on play, ERR_ABORTED redirects, clean YT URLs, and player error fallback', async () => {
  const { planFastTask } = await loadPlanner()
  const winPlay = planFastTask('play ashke on new window', {
    browserOpen: true,
    tabs: [{ url: 'https://chatgpt.com/', title: 'ChatGPT' }],
  })
  assert.equal(winPlay.kind, 'youtube_play')
  assert.equal(winPlay.newWindow, true)
  assert.equal(winPlay.query, 'ashke')

  const tabPlay = planFastTask('play ashke in a new tab', {
    browserOpen: true,
    tabs: [{ url: 'https://chatgpt.com/', title: 'ChatGPT' }],
  })
  assert.equal(tabPlay.kind, 'youtube_play')
  assert.equal(tabPlay.newTab, true)
  assert.equal(tabPlay.newWindow, false)

  // Simulate ERR_ABORTED (-3) on themeRefresh redirect + first candidate player error -> falls back to second candidate
  const inapp = createInAppBrowser()
  let curUrl = 'https://chatgpt.com/'
  const loaded = []
  let failVideoCalls = 0
  const wc = {
    id: 42,
    isDestroyed: () => false,
    isLoadingMainFrame: () => false,
    getURL: () => curUrl,
    getTitle: () => 'YouTube',
    loadURL: async (u) => {
      loaded.push(u)
      curUrl = u
      if (u.includes('results?search_query=ashke')) {
        throw Error("ERR_ABORTED (-3) loading '" + u + "&themeRefresh=1'")
      }
    },
    once: () => {},
    removeListener: () => {},
    executeJavaScript: async (script) => {
      if (script.includes('siteError')) {
        return { url: curUrl, title: 'YouTube', siteError: 'Something went wrong. Refresh or try again later.', playing: false }
      }
      if (script.includes('ytd-video-renderer a#video-title, a#video-title-link')) {
        return {
          candidates: [
            { title: 'Broken Mix', href: 'https://www.youtube.com/watch?v=8LcIjpYhva8&list=RD8LcIjpYhva8&start_radio=1', score: 5 },
            { title: 'Ashke (Music Video) Karan Aujla', href: 'https://www.youtube.com/watch?v=Pd1yGW_g2T8&list=RD123', score: 4 },
          ],
        }
      }
      if (script.includes('.ytp-error-content-wrap-reason')) {
        if (curUrl.includes('8LcIjpYhva8')) {
          failVideoCalls++
          return { found: true, playing: false, error: 'Something went wrong. Refresh or try again later.' }
        }
        return { found: true, playing: true, error: '' }
      }
      return { ok: true }
    },
  }
  inapp.setWebview(wc)
  const res = await inapp.handle({ op: 'youtube_play', query: 'ashke', wcId: 42 })
  assert.equal(res.ok, true)
  assert.equal(res.playing, true)
  assert.equal(res.title, 'Ashke (Music Video) Karan Aujla')
  assert.equal(res.url, 'https://www.youtube.com/watch?v=Pd1yGW_g2T8')
  assert.equal(failVideoCalls, 2) // tried first video + 1 clean reload, then fell back
  assert.ok(loaded.includes('https://www.youtube.com/watch?v=8LcIjpYhva8'))
  assert.ok(loaded.includes('https://www.youtube.com/watch?v=Pd1yGW_g2T8'))
  assert.ok(loaded.every((u) => !u.includes('list=RD')))

  // Verify read_page exposes siteError
  const page = await inapp.handle({ op: 'read_page', wcId: 42 })
  assert.match(page.siteError, /Something went wrong/)
})

test('defaults built-in browser to Brave Search and keeps Edge (Bing) toggle', async () => {
  const { browserHomeUrl, searchUrlFor, planFastTask } = await loadPlanner()
  assert.equal(browserHomeUrl(), 'https://search.brave.com/')
  assert.equal(browserHomeUrl('Brave'), 'https://search.brave.com/')
  assert.equal(browserHomeUrl('Edge (Bing)'), 'https://www.bing.com/')
  assert.deepEqual(searchUrlFor('Brave', 'kai ai'), {
    label: 'Brave',
    url: 'https://search.brave.com/search?q=kai%20ai',
  })
  assert.equal(planFastTask('open browser').url, 'https://search.brave.com/')
  assert.equal(planFastTask('search for weather forecast').label, 'Brave')
  assert.equal(planFastTask('search for weather forecast').url, 'https://search.brave.com/search?q=weather%20forecast')
  assert.equal(planFastTask('open youtube on brave'), null)
})
