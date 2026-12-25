// Fast-path goal planner + browser/screen agent utilities for Kai.
// Zero dependencies; imported by kai.js and directly testable in Node.

export const KAI_SITES = new Map([
  ["youtube", ["YouTube", "https://www.youtube.com/"]],
  ["you tube", ["YouTube", "https://www.youtube.com/"]],
  ["yt", ["YouTube", "https://www.youtube.com/"]],
  ["gmail", ["Gmail", "https://mail.google.com/"]],
  ["google mail", ["Gmail", "https://mail.google.com/"]],
  ["gm", ["Gmail", "https://mail.google.com/"]],
  ["google", ["Google", "https://www.google.com/"]],
  ["bing", ["Bing", "https://www.bing.com/"]],
  ["edge", ["Microsoft Edge (Bing)", "https://www.bing.com/"]],
  ["spotify", ["Spotify", "https://open.spotify.com/"]],
  ["spot", ["Spotify", "https://open.spotify.com/"]],
  ["wikipedia", ["Wikipedia", "https://www.wikipedia.org/"]],
  ["wiki", ["Wikipedia", "https://www.wikipedia.org/"]],
  ["github", ["GitHub", "https://github.com/"]],
  ["gh", ["GitHub", "https://github.com/"]],
  ["reddit", ["Reddit", "https://www.reddit.com/"]],
  ["discord", ["Discord", "https://discord.com/app"]],
  ["twitch", ["Twitch", "https://www.twitch.tv/"]],
  ["netflix", ["Netflix", "https://www.netflix.com/"]],
  ["instagram", ["Instagram", "https://www.instagram.com/"]],
  ["ig", ["Instagram", "https://www.instagram.com/"]],
  ["twitter", ["X", "https://x.com/"]],
  ["x", ["X", "https://x.com/"]],
  ["whatsapp", ["WhatsApp Web", "https://web.whatsapp.com/"]],
  ["wa", ["WhatsApp Web", "https://web.whatsapp.com/"]],
  ["google maps", ["Google Maps", "https://maps.google.com/"]],
  ["maps", ["Google Maps", "https://maps.google.com/"]],
  ["google drive", ["Google Drive", "https://drive.google.com/"]],
  ["drive", ["Google Drive", "https://drive.google.com/"]],
  ["google calendar", ["Google Calendar", "https://calendar.google.com/"]],
  ["calendar", ["Google Calendar", "https://calendar.google.com/"]],
  ["google docs", ["Google Docs", "https://docs.google.com/"]],
  ["docs", ["Google Docs", "https://docs.google.com/"]],
  ["outlook", ["Outlook", "https://outlook.com/"]],
  ["amazon", ["Amazon", "https://www.amazon.com/"]],
  ["flipkart", ["Flipkart", "https://www.flipkart.com/"]],
  ["stackoverflow", ["Stack Overflow", "https://stackoverflow.com/"]],
  ["stack overflow", ["Stack Overflow", "https://stackoverflow.com/"]],
]);

export function browserHomeUrl(engine = "Google") {
  return engine === "Edge (Bing)" ? "https://www.bing.com/" : "https://www.google.com/";
}

export function searchUrlFor(engine, query) {
  const q = String(query || "").trim();
  const key = String(engine || "google").toLowerCase().replace(/\s+/g, "");
  if (key === "youtube" || key === "yt")
    return { label: "YouTube", url: "https://www.youtube.com/results?search_query=" + encodeURIComponent(q) };
  if (key === "spotify" || key === "spot")
    return { label: "Spotify", url: "https://open.spotify.com/search/" + encodeURIComponent(q) };
  if (key === "wikipedia" || key === "wiki")
    return { label: "Wikipedia", url: "https://en.wikipedia.org/w/index.php?search=" + encodeURIComponent(q) };
  if (key === "github" || key === "gh")
    return { label: "GitHub", url: "https://github.com/search?q=" + encodeURIComponent(q) };
  if (key === "reddit")
    return { label: "Reddit", url: "https://www.reddit.com/search/?q=" + encodeURIComponent(q) };
  if (key === "amazon")
    return { label: "Amazon", url: "https://www.amazon.com/s?k=" + encodeURIComponent(q) };
  if (key === "flipkart")
    return { label: "Flipkart", url: "https://www.flipkart.com/search?q=" + encodeURIComponent(q) };
  if (key === "stackoverflow")
    return { label: "Stack Overflow", url: "https://stackoverflow.com/search?q=" + encodeURIComponent(q) };
  if (key === "bing" || key === "edge" || key === "edge(bing)")
    return { label: "Bing", url: "https://www.bing.com/search?q=" + encodeURIComponent(q) };
  return { label: "Google", url: "https://www.google.com/search?q=" + encodeURIComponent(q) };
}

export function normalizeWebInput(input, engine = "Google") {
  const raw = String(input || "").trim();
  if (!raw) return browserHomeUrl(engine);
  const site = KAI_SITES.get(raw.toLowerCase());
  if (site) return site[1];
  if (/^https?:\/\/\S+$/i.test(raw)) return raw;
  if (/^(?:[a-z\d](?:[a-z\d-]{0,61}[a-z\d])?\.)+(?:[a-z]{2,63}|xn--[a-z\d-]{2,59})(?:[/?#:\d]\S*)?$/i.test(raw)) {
    return "https://" + raw;
  }
  return searchUrlFor(engine, raw).url;
}

function cleanSongQuery(raw) {
  let q = String(raw || "")
    .trim()
    .replace(/^["'“‘]+|["'”’]+$/g, "")
    .replace(/^(?:any|some|a|an|random|the\s+best|one)\s+/i, "")
    .replace(/^(?:song|track|music|video)\s+(?:by|of|from)\s+/i, "")
    .replace(/\s+(?:please|for me|right now|on\s+(?:yt|youtube|spotify))$/i, "")
    .trim();
  return q || String(raw || "").trim();
}

function normalizeLead(text) {
  return String(text || "")
    .trim()
    .replace(/^(?:(?:hey|okay|ok)[,\s]+)?kai(?:\s*[,!:]\s*|\s+)/i, "")
    .replace(/^(?:please[,\s]+|(?:can|could|would|will)\s+you[,\s]+)+/i, "")
    .replace(/[.!?]+$/, "")
    .replace(/(?:,\s*|\s+)please$/i, "")
    .trim();
}

function explicitExternalBrowser(text) {
  const m = /\s+(?:in|on|using|with)\s+(?:(?:external|google)\s+chrome|chrome(?:\s+browser)?|microsoft\s+edge)\s*$/i.exec(text);
  if (!m) return null;
  if (/chrome/i.test(m[0])) return "chrome";
  if (/microsoft\s+edge/i.test(m[0])) return "edge";
  return null;
}

// Fast-path goal planner: 0 ms, zero LLM wait.
export function planFastTask(rawText, { browserOpen = false, defaultEngine = "Google" } = {}) {
  const cmd = normalizeLead(rawText);
  if (!cmd || cmd.length > 600) return null;

  // Explicit /do or /agent forces AI multi-step planner
  if (/^\/(?:do|agent)\s+\S/i.test(cmd)) return null;

  // External browser requests ("open youtube on google chrome") stay handled by external browser actions
  if (explicitExternalBrowser(cmd)) return null;

  const lower = cmd.toLowerCase();

  // 1. Live in-app browser visibility / navigation controls
  if (["close browser", "hide browser", "minimize browser"].includes(lower)) {
    return { kind: "ui", action: "hideBrowser", goals: ["Hide built-in browser"] };
  }
  if (["open browser", "show browser", "built-in browser", "in-app browser", "kai browser"].includes(lower)) {
    return {
      kind: "browser_open",
      url: browserHomeUrl(defaultEngine),
      label: defaultEngine === "Edge (Bing)" ? "Bing" : "Google",
      goals: ["Open built-in browser (" + defaultEngine + ")"],
    };
  }
  if (["go back", "browser back", "previous page"].includes(lower)) {
    return { kind: "browser_go", action: "back", goals: ["Go back in built-in browser"] };
  }
  if (["go forward", "browser forward", "next page"].includes(lower)) {
    return { kind: "browser_go", action: "forward", goals: ["Go forward in built-in browser"] };
  }
  if (["reload page", "refresh page", "reload browser", "refresh browser"].includes(lower)) {
    return { kind: "browser_go", action: "reload", goals: ["Reload current page"] };
  }
  if (["scroll down", "page down"].includes(lower)) {
    return { kind: "browser_scroll", dir: "down", goals: ["Scroll down on the page"] };
  }
  if (["scroll up", "page up"].includes(lower)) {
    return { kind: "browser_scroll", dir: "up", goals: ["Scroll up on the page"] };
  }
  if (["scroll to top", "go to top"].includes(lower)) {
    return { kind: "browser_scroll", dir: "top", goals: ["Scroll to top of page"] };
  }
  if (["scroll to bottom", "go to bottom"].includes(lower)) {
    return { kind: "browser_scroll", dir: "bottom", goals: ["Scroll to bottom of page"] };
  }

  // 2. Summarize / read current page inside built-in browser
  if (browserOpen && /^(?:summarize|explain|read|what'?s on|what is on)\s+(?:this|the)\s+(?:page|site|article|tab|screen)$/i.test(lower)) {
    return {
      kind: "browser_summarize",
      goals: ["Read current page in Kai Browser", "Summarize key points"],
    };
  }

  // 3. In-page media controls when browser is open
  if (browserOpen) {
    const mediaMap = {
      "pause video": "pause",
      "pause song": "pause",
      "pause music": "pause",
      "pause playback": "pause",
      "stop video": "pause",
      "stop song": "pause",
      "resume video": "play",
      "resume song": "play",
      "play video": "play",
      "resume": "play",
      "mute video": "mute",
      "unmute video": "unmute",
      "next video": "next",
      "skip video": "next",
      "fullscreen": "fullscreen",
      "fullscreen video": "fullscreen",
    };
    if (Object.hasOwn(mediaMap, lower)) {
      return {
        kind: "browser_media",
        action: mediaMap[lower],
        goals: ["Control media player (" + mediaMap[lower] + ")"],
      };
    }
    const clickMatch = /^(?:click|press|tap|select|open)\s+(?:the\s+)?(?:button\s+|link\s+)?["'“‘]?([^"'”’]{1,80})["'”’]?$/i.exec(cmd);
    if (clickMatch && !KAI_SITES.has(clickMatch[1].trim().toLowerCase()) && !/^(?:notepad|chrome|edge|firefox|discord|calculator|terminal|explorer|spotify|vs\s*code|documents|downloads|pictures|desktop|music|gmail)$/i.test(clickMatch[1].trim()) && /^click|press|tap|select/i.test(cmd)) {
      return {
        kind: "browser_click",
        text: clickMatch[1].trim(),
        goals: ["Find \"" + clickMatch[1].trim() + "\" on page", "Click it in Kai Browser"],
      };
    }
    const typeMatch = /^(?:type|enter)\s+["'“‘]?([\s\S]{1,200})["'”’]?$/i.exec(cmd);
    if (typeMatch) {
      return {
        kind: "browser_type",
        text: typeMatch[1].trim(),
        goals: ["Locate input box on page", "Type text and submit"],
      };
    }
  }

  // 4. YouTube: "open yt and play any weeknd song" / "play weeknd on yt" / "open youtube, search X and play"
  const ytPlay1 = /^(?:open|launch|go\s+to|visit)\s+(?:yt|you\s*tube)\s*(?:,?\s*(?:and(?:\s+then)?|then)\s+|,\s*|\s+to\s+)(?:(?:play|put\s+on|listen\s+to|find\s+and\s+play)(?:\s+(.+))?|search\s+(?:for\s+)?(.+?)\s+and\s+play(?:\s+it|\s+the\s+first\s+(?:one|song|video|result))?)$/i.exec(cmd);
  if (ytPlay1) {
    const rawQ = (ytPlay1[1] || ytPlay1[2] || "").trim();
    if (rawQ) {
      const q = cleanSongQuery(rawQ);
      return {
        kind: "youtube_play",
        query: q,
        url: searchUrlFor("youtube", q).url,
        goals: [
          "Open YouTube in Kai Browser",
          `Search YouTube for "${q}"`,
          "Pick the best matching video result",
          "Start playing inside Kai",
        ],
      };
    }
  }
  const ytPlay2 = /^(?:play|put\s+on|listen\s+to)\s+(.+?)\s+(?:on|in|from)\s+(?:yt|you\s*tube)$/i.exec(cmd);
  if (ytPlay2) {
    const q = cleanSongQuery(ytPlay2[1]);
    return {
      kind: "youtube_play",
      query: q,
      url: searchUrlFor("youtube", q).url,
      goals: [
        "Open YouTube in Kai Browser",
        `Search YouTube for "${q}"`,
        "Pick the best matching video result",
        "Start playing inside Kai",
      ],
    };
  }

  // 5. Spotify in-app: "open spotify and play X" / "play X on spotify"
  const spPlay1 = /^(?:open|launch|go\s+to)\s+(?:spotify|spot)\s*(?:,?\s*(?:and(?:\s+then)?|then)\s+|,\s*)(?:play|put\s+on)\s+(.+)$/i.exec(cmd);
  const spPlay2 = /^(?:play|put\s+on)\s+(.+?)\s+(?:on|in)\s+(?:spotify|spot)$/i.exec(cmd);
  if (spPlay1 || spPlay2) {
    const q = cleanSongQuery((spPlay1 || spPlay2)[1]);
    return {
      kind: "spotify_play",
      query: q,
      url: searchUrlFor("spotify", q).url,
      goals: [
        "Open Spotify in Kai Browser",
        `Search Spotify for "${q}"`,
        "Start playback or show results",
      ],
    };
  }

  // 6. Site + search: "open yt and search for X", "open google and search X", "search yt for X"
  const siteSearch1 = /^(?:open|launch|go\s+to|visit)\s+(yt|you\s*tube|google|bing|edge|wikipedia|wiki|github|gh|reddit|amazon|flipkart|spotify|spot|stackoverflow|stack\s+overflow)\s*(?:,?\s*(?:and(?:\s+then)?|then)\s+|,\s*)(?:search(?:\s+for)?|look\s+up|find)\s+(.+)$/i.exec(cmd);
  const siteSearch2 = /^(?:search|look\s+up|find)\s+(?:(?:on|in)\s+)?(yt|you\s*tube|google|bing|edge|wikipedia|wiki|github|gh|reddit|amazon|flipkart|spotify|spot|stackoverflow|stack\s+overflow)\s+(?:for\s+)?(.+)$/i.exec(cmd);
  const siteSearch3 = /^(?:search(?:\s+for)?|look\s+up|find)\s+(.+?)\s+(?:on|in)\s+(yt|you\s*tube|google|bing|edge|wikipedia|wiki|github|gh|reddit|amazon|flipkart|spotify|spot|stackoverflow|stack\s+overflow)$/i.exec(cmd);
  if (siteSearch1 || siteSearch2 || siteSearch3) {
    const engineRaw = siteSearch3 ? siteSearch3[2] : (siteSearch1 || siteSearch2)[1];
    const queryRaw = (siteSearch3 ? siteSearch3[1] : (siteSearch1 || siteSearch2)[2]).trim().replace(/^["'“‘]+|["'”’]+$/g, "");
    // Avoid hijacking "search google for X and summarize" (let AI agent handle multi-step!)
    if (queryRaw && !/\s+(?:and|then)\s+(?:play|open|click|summarize|tell\s+me|read|compare|find\s+out|download)\b/i.test(queryRaw)) {
      const target = searchUrlFor(engineRaw, queryRaw);
      return {
        kind: "browser_open",
        url: target.url,
        label: target.label,
        goals: [
          `Open ${target.label} in Kai Browser`,
          `Search for "${queryRaw}"`,
        ],
      };
    }
  }

  // 7. Generic web search: "search the web for X", "search for X"
  const webSearch = /^(?:search(?:\s+the\s+web)?\s+for|google|bing|look\s+up)\s+(.+)$/i.exec(cmd);
  if (webSearch) {
    const q = webSearch[1].trim();
    if (q && !/\s+(?:and|then)\s+(?:play|open|click|summarize|tell\s+me|read|compare)\b/i.test(q)) {
      const target = searchUrlFor(defaultEngine, q);
      return {
        kind: "browser_open",
        url: target.url,
        label: target.label,
        goals: [`Search ${target.label} for "${q}"`, "Display results in Kai Browser"],
      };
    }
  }

  // 8. Simple open site / URL inside Kai Browser ("open yt", "open google", "open edge", "open github.com")
  // Keep single-word desktop apps (notepad, calculator, chrome, vs code, terminal, explorer, discord, firefox) handled locally!
  const openOnly = /^(?:open(?:\s+up)?|go\s+to|visit|launch|navigate\s+to|take\s+me\s+to)\s+(.+)$/i.exec(cmd);
  if (openOnly) {
    const rawTarget = openOnly[1].trim();
    if (!/\s+(?:and|then)\s+/i.test(rawTarget)) {
      const cleanName = rawTarget.replace(/^the\s+|\s+website$/gi, "").toLowerCase().replace(/\s+/g, " ");
      // Do not hijack desktop app launches except google/edge/yt/etc. (spotify/discord apps still available via explicit app command? Open Spotify web in-app if "open spotify"?)
      if (["notepad", "calculator", "vs code", "vscode", "visual studio code", "terminal", "windows terminal", "explorer", "file explorer", "firefox", "chrome", "google chrome", "microsoft edge", "documents", "downloads", "pictures", "desktop", "music"].includes(cleanName)) {
        return null;
      }
      const site = KAI_SITES.get(cleanName);
      if (site) {
        return {
          kind: "browser_open",
          url: site[1],
          label: site[0],
          goals: [`Open ${site[0]} inside Kai Browser`],
        };
      }
      if (/^(?:https?:\/\/)?(?:[a-z\d](?:[a-z\d-]{0,61}[a-z\d])?\.)+(?:[a-z]{2,63}|xn--[a-z\d-]{2,59})(?:[/?#:\d]\S*)?$/i.test(rawTarget)) {
        const url = normalizeWebInput(rawTarget, defaultEngine);
        return {
          kind: "browser_open",
          url,
          label: new URL(url).hostname,
          goals: [`Open ${new URL(url).hostname} inside Kai Browser`],
        };
      }
    }
  }

  return null;
}

// Detect requests that should run Kai's AI Goal-Planner + Observe-Act loop.
export function shouldUseAgentPlanner(rawText) {
  const cmd = normalizeLead(rawText);
  if (!cmd) return false;
  if (/^\/(?:do|agent)\s+\S/i.test(cmd)) return true;
  if (cmd.startsWith("/")) return false;
  // Don't intercept pure email drafts or notepad writes
  if (/^(?:write|draft|compose|prepare|email)\b.*\b(?:e-?mail|gmail)\b/i.test(cmd)) return false;
  if (/\bnotepad\b/i.test(cmd)) return false;
  // Screen-inspection / screen-control requests
  if (/\b(?:take\s+access\s+of\s+(?:my\s+)?screen|control\s+(?:my\s+)?screen|look\s+at\s+(?:my\s+)?screen\s+(?:and|then|to)|on\s+(?:my\s+)?screen\s+(?:and|click|open|find|press))\b/i.test(cmd)) {
    return true;
  }
  // Multi-step browser / web / task requests ("open X and Y", "go to X, search Y, and summarize", "find ... on the web and ...")
  if (/\b(?:open|go\s+to|visit|launch|search|find|check|look\s+up|play|watch|browse)\b[\s\S]+\b(?:and|then|after\s+that|,)\s*(?:then\s+)?(?:play|search|click|open|scroll|read|summarize|tell\s+me|find|pick|select|watch|close|pause|type|press|download|copy)\b/i.test(cmd)) {
    return true;
  }
  return false;
}

export function stripAgentPrefix(rawText) {
  return String(rawText || "").trim().replace(/^\/(?:do|agent)\s+/i, "").trim();
}

export function parsePlannerJSON(raw) {
  if (typeof raw !== "string" || !raw.trim()) return null;
  const cleaned = raw
    .trim()
    .replace(/^```(?:json)?\s*|\s*```$/gi, "")
    .trim();
  const candidates = [cleaned];
  const first = cleaned.indexOf("{");
  const last = cleaned.lastIndexOf("}");
  if (first >= 0 && last > first) candidates.push(cleaned.slice(first, last + 1));
  for (const s of candidates) {
    try {
      const obj = JSON.parse(s);
      if (obj && typeof obj === "object" && !Array.isArray(obj)) return obj;
    } catch {}
  }
  return null;
}

export function buildPlanPrompt(goal, { browserOpen, browserUrl, defaultEngine }) {
  return [
    `Break this user task into 2-5 short concrete goals and choose mode.`,
    `User task: ${JSON.stringify(goal)}`,
    `Context: in-app browser is ${browserOpen ? "open at " + browserUrl : "closed"}; default search engine is ${defaultEngine}.`,
    `Prefer mode "browser" for ANY web, YouTube, music, search, reading, or site task. Use "screen" ONLY if the task requires looking at or controlling an external desktop app outside the browser. Use "chat" if it is just a question.`,
    `Return JSON ONLY with exact keys (goals MUST be an array of plain strings, NOT objects):`,
    `{"mode":"browser"|"screen"|"chat","goals":["Open Wikipedia","Search for Mars","Summarize article"],"startUrl":"https://... or empty string"}`,
  ].join("\n");
}

export function buildBrowserStepPrompt(goal, goals, page, history, defaultEngine) {
  const els = (page.elements || [])
    .slice(0, 22)
    .map((e) => `[${e.index}] ${e.tag}${e.type ? ":" + e.type : ""} "${e.text}"`)
    .join("\n");
  const vids = (page.videos || [])
    .slice(0, 6)
    .map((v, i) => `(${i + 1}) ${v.title}`)
    .join("\n");
  return [
    `Goal: ${goal}`,
    `Checklist: ${JSON.stringify(goals)}`,
    `Current page: ${page.url || "(blank)"} | Title: ${page.title || ""} | Media playing: ${Boolean(page.playing)}`,
    page.captcha ? "WARNING: CAPTCHA/verification detected. Use ask_user immediately." : "",
    vids ? `Videos:\n${vids}` : "",
    els ? `Interactive elements:\n${els}` : "",
    page.text ? `Page excerpt: ${page.text.slice(0, 900)}` : "",
    history.length ? `Done so far: ${history.slice(-5).join(" -> ")}` : "",
    `Choose ONE next tool as JSON ONLY:`,
    `{"tool":"navigate","url":"https://...","doneGoal":0,"note":"..."}`,
    `{"tool":"search","engine":"google"|"bing"|"youtube"|"spotify"|"wikipedia","query":"...","doneGoal":0,"note":"..."}`,
    `{"tool":"youtube_play","query":"...","doneGoal":1,"note":"..."}`,
    `{"tool":"spotify_play","query":"...","doneGoal":1,"note":"..."}`,
    `{"tool":"click_index","index":1,"doneGoal":1,"note":"..."}`,
    `{"tool":"click_text","text":"...","doneGoal":1,"note":"..."}`,
    `{"tool":"type_text","text":"...","target":"","submit":true,"doneGoal":1,"note":"..."}`,
    `{"tool":"media","action":"play"|"pause"|"mute"|"unmute"|"next","doneGoal":2,"note":"..."}`,
    `{"tool":"scroll","dir":"down"|"up","doneGoal":1,"note":"..."}`,
    `{"tool":"done","summary":"short result for user"}`,
    `{"tool":"ask_user","summary":"what the user needs to do (login/CAPTCHA/confirmation)"}`,
    `Default search engine: ${defaultEngine}.`,
  ]
    .filter(Boolean)
    .join("\n");
}

export function buildScreenStepPrompt(goal, goals, history) {
  return [
    `You are looking at a screenshot of the user's primary Windows display.`,
    `Task: ${goal}`,
    `Checklist: ${JSON.stringify(goals)}`,
    history.length ? `Done so far: ${history.slice(-5).join(" -> ")}` : "",
    `Choose ONE next safe action as JSON ONLY (normalized screen coords 0..1 where 0,0 is top-left):`,
    `{"tool":"open_app","name":"chrome|edge|firefox|vs code|calculator|notepad|terminal|spotify|explorer|discord","doneGoal":0,"note":"..."}`,
    `{"tool":"open_url","url":"https://...","doneGoal":0,"note":"..."}`,
    `{"tool":"click_xy","x":0.5,"y":0.5,"doneGoal":1,"note":"..."}`,
    `{"tool":"double_click_xy","x":0.5,"y":0.5,"doneGoal":1,"note":"..."}`,
    `{"tool":"type_text","text":"...","doneGoal":1,"note":"..."}`,
    `{"tool":"press_key","key":"enter|escape|tab|space|backspace|up|down|left|right|playpause|ctrl+l|ctrl+t|ctrl+w|ctrl+f|ctrl+a|ctrl+c|ctrl+v|alt+tab","doneGoal":1,"note":"..."}`,
    `{"tool":"scroll","dir":"down"|"up","doneGoal":1,"note":"..."}`,
    `{"tool":"media","action":"play|next|previous|mute|unmute","doneGoal":1,"note":"..."}`,
    `{"tool":"done","summary":"short result for user"}`,
    `{"tool":"ask_user","summary":"why user input is needed (login, CAPTCHA, payment, or unclear screen)"}`,
  ]
    .filter(Boolean)
    .join("\n");
}
