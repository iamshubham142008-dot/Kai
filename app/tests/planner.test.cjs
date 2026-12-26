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

test('handles screenshot bugs: play this video in 2x, like this video, speed/seek/volume/captions, and working memory', async () => {
  const {
    planFastTask,
    parseMediaControl,
    formatWorkingContext,
    summarizeDroppedTurns,
  } = await loadPlanner()
  const ytTabs = [{ url: 'https://www.youtube.com/watch?v=abc123', title: 'kangana tera ni (sped up) - YouTube' }]

  // Exact screenshot case 1: MUST change playback speed, NEVER search YouTube!
  const speed2x = planFastTask('play this video in 2x', { browserOpen: true, tabs: ytTabs })
  assert.equal(speed2x.kind, 'browser_media')
  assert.equal(speed2x.action, 'speed')
  assert.equal(speed2x.value, 2)

  // Works even if browser panel is hidden while YouTube tab is open in background
  const bgSpeed = planFastTask('play at 1.5x speed', { browserOpen: false, tabs: ytTabs })
  assert.equal(bgSpeed.kind, 'browser_media')
  assert.equal(bgSpeed.action, 'speed')
  assert.equal(bgSpeed.value, 1.5)

  assert.equal(planFastTask('double speed', { browserOpen: true, tabs: ytTabs }).value, 2)
  assert.equal(planFastTask('half speed', { browserOpen: true, tabs: ytTabs }).value, 0.5)
  assert.equal(planFastTask('normal speed', { browserOpen: true, tabs: ytTabs }).value, 1)
  assert.equal(planFastTask('faster', { browserOpen: true, tabs: ytTabs }).action, 'speed_delta')
  assert.equal(planFastTask('slow it down', { browserOpen: true, tabs: ytTabs }).value, -0.25)

  // Weird active-video wording must NOT fall back into YouTube search
  assert.equal(planFastTask('play this video a little faster', { browserOpen: true, tabs: ytTabs }), null)

  // "play kangana tera ni at 2x" splits cleanly into play + set speed
  const playAtSpeed = planFastTask('play kangana tera ni at 2x', { browserOpen: true, tabs: ytTabs })
  assert.equal(playAtSpeed.kind, 'sequence')
  assert.equal(playAtSpeed.steps[0].kind, 'youtube_play')
  assert.equal(playAtSpeed.steps[0].query, 'kangana tera ni')
  assert.equal(playAtSpeed.steps[1].kind, 'browser_media')
  assert.equal(playAtSpeed.steps[1].action, 'speed')
  assert.equal(playAtSpeed.steps[1].value, 2)

  // Exact screenshot case 2: "like this video" hits 0 ms browser_media action
  const like = planFastTask('like this video', { browserOpen: true, tabs: ytTabs })
  assert.equal(like.kind, 'browser_media')
  assert.equal(like.action, 'like')
  assert.equal(planFastTask('dislike this video', { browserOpen: true, tabs: ytTabs }).action, 'dislike')
  assert.equal(planFastTask('skip 10s', { browserOpen: true, tabs: ytTabs }).value, 10)
  assert.equal(planFastTask('rewind 15 seconds', { browserOpen: true, tabs: ytTabs }).value, -15)
  assert.equal(planFastTask('seek to 1:30', { browserOpen: true, tabs: ytTabs }).value, 90)
  assert.equal(planFastTask('restart this video', { browserOpen: true, tabs: ytTabs }).action, 'restart')
  assert.equal(planFastTask('turn on captions', { browserOpen: true, tabs: ytTabs }).action, 'captions')

  // When browser is closed with no media tabs, volume stays untouched for Windows system media controls
  assert.equal(parseMediaControl('volume 40', { browserOpen: false, tabs: [] }), null)
  const vol = parseMediaControl('volume 40', { browserOpen: true, tabs: ytTabs })
  assert.equal(vol.action, 'volume')
  assert.equal(vol.value, 40)

  // Working context & rolling summary
  const ctx = formatWorkingContext(
    { mediaTitle: 'kangana tera ni', paused: false, playbackRate: 2, liked: true, lastAction: 'media:speed' },
    ytTabs,
  )
  assert.match(ctx, /kangana tera ni/)
  assert.match(ctx, /2x/)
  assert.match(ctx, /liked/)

  const summary = summarizeDroppedTurns([
    { role: 'assistant', question: 'play kangana tera ni', content: 'Now playing kangana tera ni inside Kai Browser.' },
    { role: 'assistant', question: 'play this video in 2x', content: 'Set playback speed to 2x.' },
  ])
  assert.match(summary, /kangana tera ni/)
  assert.match(summary, /2x/)
})

test('selective parallel task planner & DAG executor run independent tasks concurrently with LLM cap', async () => {
  const {
    planFastTask,
    canRunStepsInParallel,
    shouldUseParallelPlanner,
    parseParallelPlan,
    executeTaskDAG,
  } = await loadPlanner()

  // Independent multi-tab opens run in parallel; destructive closes stay sequential
  const multiOpen = planFastTask('open github in a new tab and open gmail in a new tab and open reddit in a new tab')
  assert.equal(multiOpen.kind, 'sequence')
  assert.equal(multiOpen.parallel, true)
  assert.equal(canRunStepsInParallel(planFastTask('close yt and open gmail').steps), false)

  // Only genuinely multi-part requests trigger parallel planning
  assert.equal(shouldUseParallelPlanner('check weather and vitals and open github'), true)
  assert.equal(shouldUseParallelPlanner('compare React and Vue and summarize key differences'), true)
  assert.equal(shouldUseParallelPlanner('open yt and play any weeknd song'), false)
  assert.equal(shouldUseParallelPlanner('play this video in 2x'), false)
  assert.equal(shouldUseParallelPlanner('what is photosynthesis'), false)

  // Rejects forward deps / unsafe URLs
  const parsed = parseParallelPlan(JSON.stringify({
    parallel: true,
    tasks: [
      { id: 't1', label: 'Vitals', tool: 'vitals', deps: ['t2'] },
      { id: 't2', label: 'Bad URL', tool: 'open_tab', url: 'file:///C:/secret', deps: [] },
      { id: 't3', label: 'Weather', tool: 'weather', deps: [] },
      { id: 't4', label: 'Combine', tool: 'synthesize', prompt: 'merge', deps: ['t1', 't3'] },
    ],
  }))
  assert.equal(parsed.parallel, true)
  assert.equal(parsed.tasks.length, 3)
  assert.deepEqual(parsed.tasks[0].deps, []) // forward ref dropped (cycle-free)
  assert.deepEqual(parsed.tasks[2].deps, ['t1', 't3'])

  // Prove concurrency & maxLlmConcurrency=1 cap & fault tolerance
  let llmActive = 0
  let maxLlmSeen = 0
  let ioActive = 0
  let maxIoSeen = 0
  const order = []
  const dagTasks = [
    { id: 'a', label: 'IO A', tool: 'vitals', resource: 'local', deps: [] },
    { id: 'b', label: 'IO B', tool: 'weather', resource: 'local', deps: [] },
    { id: 'c', label: 'LLM C', tool: 'ask', resource: 'llm', deps: [] },
    { id: 'd', label: 'LLM D', tool: 'ask', resource: 'llm', deps: [] },
    { id: 's', label: 'Synth', tool: 'synthesize', resource: 'llm', deps: ['a', 'b', 'c', 'd'] },
  ]
  const results = await executeTaskDAG(
    dagTasks,
    async (task) => {
      if (task.resource === 'llm') {
        llmActive++
        maxLlmSeen = Math.max(maxLlmSeen, llmActive)
        await new Promise((r) => setTimeout(r, 25))
        llmActive--
      } else {
        ioActive++
        maxIoSeen = Math.max(maxIoSeen, ioActive)
        await new Promise((r) => setTimeout(r, 25))
        ioActive--
      }
      order.push(task.id)
      if (task.id === 'b') throw new Error('no weather')
      return { ok: true, message: task.id }
    },
    { maxConcurrency: 3, maxLlmConcurrency: 1 },
  )
  assert.equal(maxIoSeen, 2) // IO A and IO B overlapped in parallel!
  assert.equal(maxLlmSeen, 1) // LLM cap enforced strictly!
  assert.equal(order.at(-1), 's') // synthesize ran last after all deps settled
  assert.equal(results.find((r) => r.task.id === 'b').status, 'error')
  assert.equal(results.find((r) => r.task.id === 's').status, 'done')
})

test('inapp-browser media controls support speed, seek, volume, captions, restart, and idempotent YouTube like', async () => {
  const inapp = createInAppBrowser()
  const executed = []
  const wc = {
    id: 99,
    isDestroyed: () => false,
    isLoadingMainFrame: () => false,
    getURL: () => 'https://www.youtube.com/watch?v=test123',
    getTitle: () => 'kangana tera ni - YouTube',
    once: () => {},
    removeListener: () => {},
    executeJavaScript: async (script) => {
      executed.push(script)
      if (script.trim().endsWith('("speed", 2)')) return { ok: true, action: 'speed', playbackRate: 2, title: 'kangana tera ni' }
      if (script.trim().endsWith('("like", null)')) return { ok: true, action: 'like', already: true, liked: true, title: 'kangana tera ni' }
      return { ok: true, hasMedia: true, playbackRate: 2, paused: false, muted: false }
    },
  }
  inapp.setWebview(wc)
  const sp = await inapp.handle({ op: 'media', action: 'speed', value: 2, wcId: 99 })
  assert.equal(sp.ok, true)
  assert.equal(sp.playbackRate, 2)
  assert.ok(executed[0].includes('m.playbackRate'))
  const lk = await inapp.handle({ op: 'media', action: 'like', wcId: 99 })
  assert.equal(lk.ok, true)
  assert.equal(lk.already, true)
  const ms = await inapp.handle({ op: 'media_state', wcId: 99 })
  assert.equal(ms.playbackRate, 2)
})

test('live news fast-path, headline follow-ups, multi-tab report, external handoff, and context-aware plan prompt', async () => {
  const {
    planFastTask,
    parseNewsRequest,
    parseNewsItemRef,
    parseMultiTabReport,
    parseOpenCurrentExternally,
    buildPlanPrompt,
  } = await loadPlanner()

  const daily = planFastTask('tell me 10 daily news')
  assert.equal(daily.kind, 'news')
  assert.equal(daily.limit, 10)
  assert.equal(daily.query, '')

  const tech = parseNewsRequest('top 5 AI news today')
  assert.equal(tech.kind, 'news')
  assert.equal(tech.limit, 5)
  assert.match(tech.query, /^AI$/i)

  const working = {
    newsItems: [
      { index: 1, title: 'Headline One', source: 'BBC', link: 'https://example.com/1' },
      { index: 2, title: 'Headline Two', source: 'Hindu', link: 'https://example.com/2' },
      { index: 3, title: 'Headline Three', source: 'Reuters', link: 'https://example.com/3' },
    ],
  }
  const ref = parseNewsItemRef('summarize the 3rd news', working)
  assert.equal(ref.kind, 'news_item')
  assert.equal(ref.item.index, 3)
  assert.equal(ref.summarize, true)
  assert.equal(parseNewsItemRef('open #2', working).item.link, 'https://example.com/2')

  const tabs = [
    { title: 'Tab A', url: 'https://example.com/a' },
    { title: 'Tab B', url: 'https://example.com/b' },
  ]
  assert.equal(parseMultiTabReport('search in them and report me', tabs).kind, 'multi_tab_report')
  assert.equal(parseMultiTabReport('summarize all open tabs', tabs).kind, 'multi_tab_report')
  assert.equal(parseOpenCurrentExternally('open this video in brave', tabs).browser, 'brave')

  const planPrompt = buildPlanPrompt('search in them and report me', {
    browserOpen: true,
    browserUrl: 'https://example.com/a',
    defaultEngine: 'Brave',
    tabs,
    history: [{ role: 'user', content: 'find top AI blogs' }],
    working: { lastUserRequest: 'open top AI blogs', ...working },
    summary: 'User was researching AI blogs',
  })
  assert.match(planPrompt, /find top AI blogs/)
  assert.match(planPrompt, /Headline One/)
  assert.match(planPrompt, /researching AI blogs/)
})

test('1.4.0 Hinglish routing, news idiom guards, item-ref priority, and intent-router exclusions', async () => {
  const { planFastTask, parseNewsRequest, shouldUseIntentRouter } = await loadPlanner()
  const working = {
    newsItems: [
      { index: 1, title: 'Top story', source: 'BBC', link: 'https://example.com/1' },
      { index: 2, title: 'Second story', source: 'Reuters', link: 'https://example.com/2' },
    ],
  }

  // Hinglish media controls
  assert.equal(planFastTask('video 2x kar do', { browserOpen: true }).action, 'speed')
  assert.equal(planFastTask('video 2x kar do', { browserOpen: true }).value, 2)
  assert.equal(planFastTask('is video ko like kar do', { browserOpen: true }).action, 'like')
  assert.equal(planFastTask('gaana pause karo', { browserOpen: true }).action, 'pause')
  assert.equal(planFastTask('awaaz badhao', { browserOpen: true }).action, 'volume_delta')
  assert.equal(planFastTask('mute kar do', { browserOpen: true }).action, 'mute')

  // Hinglish browser shortcuts & clear cache
  assert.equal(planFastTask('youtube khol do').url, 'https://www.youtube.com/')
  assert.equal(planFastTask('ye tab band kar do', { browserOpen: true, tabs: [{ title: 'YT', url: 'https://www.youtube.com/' }] }).kind, 'close_current_tab')
  assert.equal(planFastTask('saare tab band karo', { browserOpen: true, tabs: [{ title: 'YT', url: 'https://www.youtube.com/' }] }).kind, 'close_all_tabs')
  assert.equal(planFastTask('clear browser cache').kind, 'clear_cache')

  // Hinglish news + idiom guards + dailys typo
  assert.equal(parseNewsRequest('taza khabar sunao').limit, 10)
  assert.equal(parseNewsRequest('aaj ki 5 news batao').limit, 5)
  assert.equal(parseNewsRequest('tell me 10 dailys news').limit, 10)
  assert.equal(parseNewsRequest('no news is good news'), null)
  assert.equal(parseNewsRequest('good news'), null)
  assert.equal(parseNewsRequest('bad news'), null)

  // parseNewsItemRef takes priority over parseNewsRequest
  const item = planFastTask('summarize news #2', { working })
  assert.equal(item.kind, 'news_item')
  assert.equal(item.item.index, 2)

  // Intent router excludes everyday idioms and UI/power phrases
  for (const text of [
    'open my mind',
    'close the door',
    'play chess with me',
    'go back to sleep',
    'switch to dark mode',
    'shut down my pc',
  ]) {
    assert.equal(shouldUseIntentRouter(text), false, text)
  }

  // Inherited verb on multi-site open/close chains ("open github and wikipedia")
  const multiOpen = planFastTask('open github and wikipedia')
  assert.equal(multiOpen.kind, 'sequence')
  assert.equal(multiOpen.steps.length, 2)
  assert.equal(multiOpen.parallel, true)
  const multiThree = planFastTask('open github, gmail and reddit')
  assert.equal(multiThree.kind, 'sequence')
  assert.equal(multiThree.steps.length, 3)
  assert.equal(multiThree.parallel, true)
  const multiClose = planFastTask('close github and wikipedia', { browserOpen: true })
  assert.equal(multiClose.kind, 'sequence')
  assert.equal(multiClose.steps.length, 2)
})
