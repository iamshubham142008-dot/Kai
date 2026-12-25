// Fast-path goal planner + browser/screen agent utilities for Kai.
// Zero dependencies; imported by kai.js and directly testable in Node.

export const KAI_SITES = new Map([
  ["youtube", ["YouTube", "https://www.youtube.com/"]],
  ["you tube", ["YouTube", "https://www.youtube.com/"]],
  ["yt", ["YouTube", "https://www.youtube.com/"]],
  ["y t", ["YouTube", "https://www.youtube.com/"]],
  ["gmail", ["Gmail", "https://mail.google.com/"]],
  ["g mail", ["Gmail", "https://mail.google.com/"]],
  ["google mail", ["Gmail", "https://mail.google.com/"]],
  ["gm", ["Gmail", "https://mail.google.com/"]],
  ["google", ["Google", "https://www.google.com/"]],
  ["bing", ["Bing", "https://www.bing.com/"]],
  ["edge", ["Microsoft Edge (Bing)", "https://www.bing.com/"]],
  ["spotify", ["Spotify", "https://open.spotify.com/"]],
  ["spot ify", ["Spotify", "https://open.spotify.com/"]],
  ["spot", ["Spotify", "https://open.spotify.com/"]],
  ["wikipedia", ["Wikipedia", "https://www.wikipedia.org/"]],
  ["wiki pedia", ["Wikipedia", "https://www.wikipedia.org/"]],
  ["wiki", ["Wikipedia", "https://www.wikipedia.org/"]],
  ["github", ["GitHub", "https://github.com/"]],
  ["git hub", ["GitHub", "https://github.com/"]],
  ["gh", ["GitHub", "https://github.com/"]],
  ["reddit", ["Reddit", "https://www.reddit.com/"]],
  ["red dit", ["Reddit", "https://www.reddit.com/"]],
  ["discord", ["Discord", "https://discord.com/app"]],
  ["twitch", ["Twitch", "https://www.twitch.tv/"]],
  ["netflix", ["Netflix", "https://www.netflix.com/"]],
  ["net flix", ["Netflix", "https://www.netflix.com/"]],
  ["instagram", ["Instagram", "https://www.instagram.com/"]],
  ["insta gram", ["Instagram", "https://www.instagram.com/"]],
  ["insta", ["Instagram", "https://www.instagram.com/"]],
  ["ig", ["Instagram", "https://www.instagram.com/"]],
  ["facebook", ["Facebook", "https://www.facebook.com/"]],
  ["face book", ["Facebook", "https://www.facebook.com/"]],
  ["fb", ["Facebook", "https://www.facebook.com/"]],
  ["twitter", ["X", "https://x.com/"]],
  ["x", ["X", "https://x.com/"]],
  ["whatsapp", ["WhatsApp Web", "https://web.whatsapp.com/"]],
  ["whats app", ["WhatsApp Web", "https://web.whatsapp.com/"]],
  ["wa", ["WhatsApp Web", "https://web.whatsapp.com/"]],
  ["linkedin", ["LinkedIn", "https://www.linkedin.com/"]],
  ["link ed in", ["LinkedIn", "https://www.linkedin.com/"]],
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
  ["chatgpt", ["ChatGPT", "https://chatgpt.com/"]],
  ["chat gpt", ["ChatGPT", "https://chatgpt.com/"]],
  ["claude", ["Claude", "https://claude.ai/"]],
  ["gemini", ["Gemini", "https://gemini.google.com/"]],
]);

const SITE_MATCH_KEY = {
  YouTube: "youtube",
  Gmail: "mail.google.com",
  Google: "google.com",
  Bing: "bing.com",
  "Microsoft Edge (Bing)": "bing.com",
  Spotify: "spotify.com",
  Wikipedia: "wikipedia.org",
  GitHub: "github.com",
  Reddit: "reddit.com",
  Discord: "discord.com",
  Twitch: "twitch.tv",
  Netflix: "netflix.com",
  Instagram: "instagram.com",
  Facebook: "facebook.com",
  X: "x.com",
  "WhatsApp Web": "whatsapp.com",
  LinkedIn: "linkedin.com",
  "Google Maps": "maps.google.com",
  "Google Drive": "drive.google.com",
  "Google Calendar": "calendar.google.com",
  "Google Docs": "docs.google.com",
  Outlook: "outlook.com",
  Amazon: "amazon.com",
  Flipkart: "flipkart.com",
  "Stack Overflow": "stackoverflow.com",
  ChatGPT: "chatgpt.com",
  Claude: "claude.ai",
  Gemini: "gemini.google.com",
};

const DESKTOP_APPS = new Set([
  "notepad",
  "calculator",
  "vs code",
  "vscode",
  "visual studio code",
  "terminal",
  "windows terminal",
  "explorer",
  "file explorer",
  "firefox",
  "chrome",
  "google chrome",
  "microsoft edge",
  "documents",
  "downloads",
  "pictures",
  "desktop",
  "music",
]);

export function lookupSite(raw) {
  const base = String(raw || "").trim().toLowerCase().replace(/\s+/g, " ");
  if (!base) return null;
  for (const candidate of [
    base,
    base.replace(/[\s-]+/g, ""),
    base.replace(/^the\s+|\s+(?:website|site|page|app|tab)$/gi, "").trim(),
    base.replace(/^the\s+|\s+(?:website|site|page|app|tab)$/gi, "").trim().replace(/[\s-]+/g, ""),
  ]) {
    if (candidate && KAI_SITES.has(candidate)) {
      const [label, url] = KAI_SITES.get(candidate);
      return { label, url, match: SITE_MATCH_KEY[label] || new URL(url).hostname };
    }
  }
  return null;
}

export function siteMatchesTab(siteQuery, tab) {
  if (!siteQuery || !tab) return false;
  const q = String(siteQuery).toLowerCase().trim();
  const url = String(tab.url || "").toLowerCase();
  const title = String(tab.title || "").toLowerCase();
  const resolved = lookupSite(q);
  const needle = resolved ? resolved.match.toLowerCase() : q;
  if (needle === "google.com") {
    return /^https?:\/\/(?:www\.)?google\.com(?:\/|$)/i.test(url) && !url.includes("mail.google.com");
  }
  return url.includes(needle) || title.includes(q) || (resolved ? title.includes(resolved.label.toLowerCase()) : false);
}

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
  const site = lookupSite(raw);
  if (site) return site.url;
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
    .replace(/\s+(?:please|for me|right now|on\s+(?:yt|y\s*t|you\s*tube|spotify))$/i, "")
    .trim();
  return q || String(raw || "").trim();
}

function unwrapQuotes(value) {
  let s = String(value || "").trim();
  const pairs = { '"': '"', "'": "'", "“": "”", "‘": "’" };
  while (s.length > 1 && pairs[s[0]] && pairs[s[0]] === s.at(-1)) {
    s = s.slice(1, -1).trim();
  }
  return s;
}

function normalizeLead(text) {
  let s = unwrapQuotes(text);
  s = s
    .replace(/^(?:(?:hey|okay|ok)[,\s]+)?kai(?:\s*[,!:]\s*|\s+)/i, "")
    .replace(/^(?:please[,\s]+|(?:can|could|would|will)\s+you[,\s]+|just\s+)+/i, "")
    .replace(/[.!?]+$/, "")
    .replace(/(?:,\s*|\s+)(?:please|for me|right now|now)$/i, "")
    .trim();
  return unwrapQuotes(s).replace(/[.!?]+$/, "").trim();
}

function explicitExternalBrowser(text) {
  const m = /\s+(?:in|on|using|with)\s+(?:(?:external|google)\s+chrome|chrome(?:\s+browser)?|microsoft\s+edge)\s*$/i.exec(text);
  if (!m) return null;
  if (/chrome/i.test(m[0])) return "chrome";
  if (/microsoft\s+edge/i.test(m[0])) return "edge";
  return null;
}

function extractWindowTarget(cmd) {
  let mode = ""; // "", "newTab", "newWindow"
  let body = cmd.trim();
  const tailWin = /\s+(?:in|into|on)\s+(?:a\s+|an\s+)?new\s+(window|tab)$/i.exec(body);
  if (tailWin) {
    mode = tailWin[1].toLowerCase() === "window" ? "newWindow" : "newTab";
    body = body.slice(0, tailWin.index).trim();
  }
  return { mode, body };
}

function isDomain(raw) {
  return /^(?:https?:\/\/)?(?:[a-z\d](?:[a-z\d-]{0,61}[a-z\d])?\.)+(?:[a-z]{2,63}|xn--[a-z\d-]{2,59})(?:[/?#:\d]\S*)?$/i.test(raw);
}

function parseSingleBrowserClause(rawClause, { browserOpen = false, defaultEngine = "Google" } = {}) {
  const cmd = normalizeLead(rawClause);
  if (!cmd) return null;
  const lower = cmd.toLowerCase();

  // Direct tab/window visibility commands
  if (["close browser", "hide browser", "minimize browser"].includes(lower)) {
    return { kind: "hide_browser", goal: "Hide built-in browser" };
  }
  if (["close all tabs", "close all pages", "close everything"].includes(lower)) {
    return { kind: "close_all_tabs", goal: "Close all browser tabs" };
  }
  if (["close tab", "close this tab", "close current tab", "close page", "close this page", "close it"].includes(lower)) {
    return { kind: "close_current_tab", goal: "Close current browser tab" };
  }
  if (["new tab", "open tab", "open a new tab", "open new tab"].includes(lower)) {
    return {
      kind: "browser_open",
      url: browserHomeUrl(defaultEngine),
      label: defaultEngine === "Edge (Bing)" ? "Bing" : "Google",
      newTab: true,
      goal: `Open a new tab (${defaultEngine})`,
    };
  }
  if (["open browser", "show browser", "built-in browser", "in-app browser", "kai browser"].includes(lower)) {
    return {
      kind: "browser_open",
      url: browserHomeUrl(defaultEngine),
      label: defaultEngine === "Edge (Bing)" ? "Bing" : "Google",
      newTab: false,
      goal: `Open built-in browser (${defaultEngine})`,
    };
  }
  if (["new window", "open window", "open a new window", "open new window"].includes(lower)) {
    return {
      kind: "new_window",
      url: browserHomeUrl(defaultEngine),
      label: defaultEngine === "Edge (Bing)" ? "Bing" : "Google",
      goal: `Open a new Kai browser window (${defaultEngine})`,
    };
  }
  if (["go back", "browser back", "previous page", "back"].includes(lower) && browserOpen) {
    return { kind: "browser_go", action: "back", goal: "Go back in Kai Browser" };
  }
  if (["go forward", "browser forward", "next page", "forward"].includes(lower) && browserOpen) {
    return { kind: "browser_go", action: "forward", goal: "Go forward in Kai Browser" };
  }
  if (["reload page", "refresh page", "reload browser", "refresh browser", "reload", "refresh"].includes(lower) && (browserOpen || /page|browser/.test(lower))) {
    return { kind: "browser_go", action: "reload", goal: "Reload current page" };
  }
  if (["scroll down", "page down"].includes(lower)) {
    return { kind: "browser_scroll", dir: "down", goal: "Scroll down" };
  }
  if (["scroll up", "page up"].includes(lower)) {
    return { kind: "browser_scroll", dir: "up", goal: "Scroll up" };
  }
  if (["scroll to top", "go to top"].includes(lower)) {
    return { kind: "browser_scroll", dir: "top", goal: "Scroll to top" };
  }
  if (["scroll to bottom", "go to bottom"].includes(lower)) {
    return { kind: "browser_scroll", dir: "bottom", goal: "Scroll to bottom" };
  }

  // Close a specific site tab / window: "close yt", "close youtube", "close g mail", "close spotify tab"
  const closeMatch = /^(?:close|exit|shut|quit|kill)\s+(?:the\s+)?(.+?)(?:\s+(?:tab|window|page))?$/i.exec(cmd);
  if (closeMatch) {
    const rawTarget = closeMatch[1].trim();
    const cleanedTarget = rawTarget.replace(/\s+(?:tab|window|page)$/i, "").trim();
    if (!DESKTOP_APPS.has(cleanedTarget.toLowerCase())) {
      const site = lookupSite(cleanedTarget);
      if (site) {
        return {
          kind: "close_site",
          site: site.label,
          match: site.match,
          goal: `Close ${site.label}`,
        };
      }
    }
    return null;
  }

  // Targeted tab media controls: "pause yt", "mute youtube", "resume yt"
  const targetedMedia = /^(pause|stop|mute|unmute|resume|play)\s+(?:the\s+)?(yt|y\s*t|you\s*tube|spotify|spot(?:\s*ify)?)(?:\s+(?:video|song|music|audio|tab))?$/i.exec(cmd);
  if (targetedMedia) {
    const verb = targetedMedia[1].toLowerCase();
    const action = verb === "stop" ? "pause" : verb === "resume" ? "play" : verb;
    const site = lookupSite(targetedMedia[2]);
    if (site) {
      return {
        kind: "media_site",
        action,
        site: site.label,
        match: site.match,
        goal: `${action[0].toUpperCase() + action.slice(1)} ${site.label}`,
      };
    }
  }

  // Switch to open tab: "switch to yt", "go to youtube tab", "show gmail"
  const switchMatch = /^(?:switch\s+to|focus|show)\s+(?:the\s+)?(.+?)(?:\s+tab)?$/i.exec(cmd);
  if (switchMatch) {
    const site = lookupSite(switchMatch[1]);
    if (site) {
      return {
        kind: "switch_site",
        site: site.label,
        url: site.url,
        match: site.match,
        goal: `Switch to ${site.label}`,
      };
    }
  }

  // Check optional "in a new tab" / "in a new window" suffix
  const { mode, body } = extractWindowTarget(cmd);
  const newTab = mode === "newTab";
  const newWindow = mode === "newWindow";

  // YouTube play (single clause): "play blinding lights on yt"
  const ytPlay = /^(?:play|put\s+on|listen\s+to)\s+(.+?)\s+(?:on|in|from)\s+(?:yt|y\s*t|you\s*tube)$/i.exec(body);
  if (ytPlay) {
    const q = cleanSongQuery(ytPlay[1]);
    return {
      kind: "youtube_play",
      query: q,
      url: searchUrlFor("youtube", q).url,
      newTab,
      goal: `Play "${q}" on YouTube`,
    };
  }

  // Spotify play (single clause): "play morning jazz on spotify"
  const spPlay = /^(?:play|put\s+on)\s+(.+?)\s+(?:on|in)\s+(?:spotify|spot\s*ify|spot)$/i.exec(body);
  if (spPlay) {
    const q = cleanSongQuery(spPlay[1]);
    return {
      kind: "spotify_play",
      query: q,
      url: searchUrlFor("spotify", q).url,
      newTab,
      goal: `Play "${q}" on Spotify`,
    };
  }

  // Site search (single clause): "search yt for cats", "search cats on google"
  const siteSearchLead = /^(?:search|look\s+up|find)\s+(?:(?:on|in)\s+)?(yt|y\s*t|you\s*tube|google|bing|edge|wikipedia|wiki(?:\s*pedia)?|github|git\s*hub|gh|reddit|red\s*dit|amazon|flipkart|spotify|spot(?:\s*ify)?|stackoverflow|stack\s+overflow)\s+(?:for\s+)?(.+)$/i.exec(body);
  const siteSearchTail = /^(?:search(?:\s+for)?|look\s+up|find)\s+(.+?)\s+(?:on|in)\s+(yt|y\s*t|you\s*tube|google|bing|edge|wikipedia|wiki(?:\s*pedia)?|github|git\s*hub|gh|reddit|red\s*dit|amazon|flipkart|spotify|spot(?:\s*ify)?|stackoverflow|stack\s+overflow)$/i.exec(body);
  if (siteSearchLead || siteSearchTail) {
    const engineRaw = siteSearchTail ? siteSearchTail[2] : siteSearchLead[1];
    const queryRaw = unwrapQuotes(siteSearchTail ? siteSearchTail[1] : siteSearchLead[2]);
    if (queryRaw) {
      const target = searchUrlFor(engineRaw, queryRaw);
      if (newWindow) {
        return { kind: "new_window", url: target.url, label: target.label, goal: `Search ${target.label} for "${queryRaw}" in a new window` };
      }
      return { kind: "browser_open", url: target.url, label: target.label, newTab, goal: `Search ${target.label} for "${queryRaw}"` };
    }
  }

  // Generic web search: "search for weather forecast", "google cats"
  const webSearch = /^(?:search(?:\s+the\s+web)?\s+for|google|bing|look\s+up)\s+(.+)$/i.exec(body);
  if (webSearch) {
    const q = unwrapQuotes(webSearch[1]);
    if (q) {
      const target = searchUrlFor(defaultEngine, q);
      if (newWindow) {
        return { kind: "new_window", url: target.url, label: target.label, goal: `Search ${target.label} for "${q}" in a new window` };
      }
      return { kind: "browser_open", url: target.url, label: target.label, newTab, goal: `Search ${target.label} for "${q}"` };
    }
  }

  // Open site / URL: "open g mail in a new window", "open yt", "open github.com"
  const openOnly = /^(?:open(?:\s+up)?|go\s+to|visit|launch|navigate\s+to|take\s+me\s+to)\s+(.+)$/i.exec(body);
  if (openOnly) {
    const rawTarget = openOnly[1].trim();
    const cleaned = rawTarget.replace(/^the\s+|\s+(?:website|site|page)$/gi, "").toLowerCase().replace(/\s+/g, " ");
    if (!newWindow && !newTab && DESKTOP_APPS.has(cleaned)) return null;
    if (DESKTOP_APPS.has(cleaned) && !lookupSite(cleaned)) return null;
    const site = lookupSite(rawTarget);
    if (site) {
      if (newWindow) {
        return { kind: "new_window", url: site.url, label: site.label, goal: `Open ${site.label} in a new Kai browser window` };
      }
      return { kind: "browser_open", url: site.url, label: site.label, newTab, match: site.match, goal: newTab ? `Open ${site.label} in a new tab` : `Open ${site.label} in Kai Browser` };
    }
    if (isDomain(rawTarget)) {
      const url = normalizeWebInput(rawTarget, defaultEngine);
      const label = new URL(url).hostname;
      if (newWindow) {
        return { kind: "new_window", url, label, goal: `Open ${label} in a new Kai browser window` };
      }
      return { kind: "browser_open", url, label, newTab, goal: newTab ? `Open ${label} in a new tab` : `Open ${label} in Kai Browser` };
    }
  }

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

  // Email draft requests stay handled by KaiDraft
  if (/\b(?:write|draft|compose|prepare|email)\b.*\b(?:e-?mail|gmail|g\s+mail)\b/i.test(cmd)) return null;

  const lower = cmd.toLowerCase();

  // Summarize / read current page inside built-in browser
  if (browserOpen && /^(?:summarize|explain|read|what'?s on|what is on)\s+(?:this|the)\s+(?:page|site|article|tab|screen)$/i.test(lower)) {
    return {
      kind: "browser_summarize",
      goals: ["Read current page in Kai Browser", "Summarize key points"],
    };
  }

  // Active-tab media, click, type controls when browser is open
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
    const clickMatch = /^(?:click|press|tap|select)\s+(?:the\s+)?(?:button\s+|link\s+)?["'“‘]?([^"'”’]{1,80})["'”’]?$/i.exec(cmd);
    if (clickMatch) {
      return {
        kind: "browser_click",
        text: clickMatch[1].trim(),
        goals: [`Find "${clickMatch[1].trim()}" on page`, "Click it in Kai Browser"],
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

  // Check optional "in a new tab" / "in a new window" wrapper for multi-clause YouTube/Spotify/search
  const { mode, body } = extractWindowTarget(cmd);
  const newTab = mode === "newTab";

  // YouTube compound: "open yt and play any weeknd song" / "open youtube, search lofi beats and play it"
  const ytPlay1 = /^(?:open|launch|go\s+to|visit)\s+(?:yt|y\s*t|you\s*tube)\s*(?:,?\s*(?:and(?:\s+then)?|then)\s+|,\s*|\s+to\s+)(?:(?:play|put\s+on|listen\s+to|find\s+and\s+play)(?:\s+(.+))?|search\s+(?:for\s+)?(.+?)\s+and\s+play(?:\s+it|\s+the\s+first\s+(?:one|song|video|result))?)$/i.exec(body);
  if (ytPlay1) {
    const rawQ = (ytPlay1[1] || ytPlay1[2] || "").trim();
    if (rawQ) {
      const q = cleanSongQuery(rawQ);
      return {
        kind: "youtube_play",
        query: q,
        newTab,
        url: searchUrlFor("youtube", q).url,
        goals: [
          newTab ? "Open YouTube in a new tab" : "Open YouTube in Kai Browser",
          `Search YouTube for "${q}"`,
          "Pick the best matching video result",
          "Start playing inside Kai",
        ],
      };
    }
  }

  // Spotify compound: "open spotify and play X"
  const spPlay1 = /^(?:open|launch|go\s+to)\s+(?:spotify|spot\s*ify|spot)\s*(?:,?\s*(?:and(?:\s+then)?|then)\s+|,\s*)(?:play|put\s+on)\s+(.+)$/i.exec(body);
  if (spPlay1) {
    const q = cleanSongQuery(spPlay1[1]);
    return {
      kind: "spotify_play",
      query: q,
      newTab,
      url: searchUrlFor("spotify", q).url,
      goals: [
        newTab ? "Open Spotify in a new tab" : "Open Spotify in Kai Browser",
        `Search Spotify for "${q}"`,
        "Start playback or show results",
      ],
    };
  }

  // Site + search compound: "open yt and search for X"
  const siteSearch1 = /^(?:open|launch|go\s+to|visit)\s+(yt|y\s*t|you\s*tube|google|bing|edge|wikipedia|wiki(?:\s*pedia)?|github|git\s*hub|gh|reddit|red\s*dit|amazon|flipkart|spotify|spot(?:\s*ify)?|stackoverflow|stack\s+overflow)\s*(?:,?\s*(?:and(?:\s+then)?|then)\s+|,\s*)(?:search(?:\s+for)?|look\s+up|find)\s+(.+)$/i.exec(body);
  if (siteSearch1) {
    const queryRaw = unwrapQuotes(siteSearch1[2]);
    if (queryRaw && !/\s+(?:and|then)\s+(?:play|open|click|summarize|tell\s+me|read|compare|find\s+out|download|close)\b/i.test(queryRaw)) {
      const target = searchUrlFor(siteSearch1[1], queryRaw);
      if (mode === "newWindow") {
        return {
          kind: "new_window",
          url: target.url,
          label: target.label,
          goals: [`Open ${target.label} search for "${queryRaw}" in a new window`],
        };
      }
      return {
        kind: "browser_open",
        url: target.url,
        label: target.label,
        newTab,
        goals: [
          newTab ? `Open ${target.label} in a new tab` : `Open ${target.label} in Kai Browser`,
          `Search for "${queryRaw}"`,
        ],
      };
    }
  }

  // Single-clause check (must NOT contain another chained action after "and"/"then"/";" for simple searches)
  const single = parseSingleBrowserClause(cmd, { browserOpen, defaultEngine });
  if (single && !(single.kind === "browser_open" && single.url.includes("search") && /\s+(?:and|then)\s+(?:play|open|click|summarize|tell\s+me|read|compare|close)\b/i.test(cmd))) {
    return { ...single, goals: [single.goal] };
  }

  // Multi-step sequence chaining: "close yt and open gmail", "pause yt and open g mail", "open yt in a new tab and open gmail in a new tab"
  const parts = cmd
    .split(/\s*(?:;\s*|,\s*(?:and\s+|then\s+)?|\s+(?:and\s+then|and\s+also|then|and)\s+)\s*/i)
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length >= 2 && parts.length <= 5) {
    const steps = [];
    for (const part of parts) {
      const parsed = parseSingleBrowserClause(part, { browserOpen: true, defaultEngine });
      if (!parsed) return null;
      steps.push(parsed);
    }
    return {
      kind: "sequence",
      steps,
      goals: steps.map((s) => s.goal),
    };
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
  if (/^(?:write|draft|compose|prepare|email)\b.*\b(?:e-?mail|gmail|g\s+mail)\b/i.test(cmd)) return false;
  if (/\bnotepad\b/i.test(cmd)) return false;
  // Screen-inspection / screen-control requests
  if (/\b(?:take\s+access\s+of\s+(?:my\s+)?screen|control\s+(?:my\s+)?screen|look\s+at\s+(?:my\s+)?screen\s+(?:and|then|to)|on\s+(?:my\s+)?screen\s+(?:and|click|open|find|press))\b/i.test(cmd)) {
    return true;
  }
  // Multi-step browser / web / tab / task requests
  if (/\b(?:open|go\s+to|visit|launch|search|find|check|look\s+up|play|watch|browse|close|switch|mute|unmute|pause|resume)\b[\s\S]+\b(?:and|then|after\s+that|,)\s*(?:then\s+)?(?:play|search|click|open|scroll|read|summarize|tell\s+me|find|pick|select|watch|close|pause|resume|mute|type|press|download|copy|switch)\b/i.test(cmd)) {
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

export function buildPlanPrompt(goal, { browserOpen, browserUrl, defaultEngine, tabs = [] }) {
  const openTabs = tabs.length
    ? tabs.map((t) => `"${t.title || t.url}" (${t.url})`).join(", ")
    : "none";
  return [
    `Break this user task into 2-5 short concrete goals and choose mode.`,
    `User task: ${JSON.stringify(goal)}`,
    `Context: in-app browser is ${browserOpen ? "open at " + browserUrl : "closed"}; open tabs: ${openTabs}; default search engine is ${defaultEngine}.`,
    `Prefer mode "browser" for ANY web, YouTube, Gmail, tab, window, music, search, reading, or site task. Use "screen" ONLY if the task requires looking at or controlling an external desktop app outside the browser. Use "chat" if it is just a question.`,
    `Return JSON ONLY with exact keys (goals MUST be an array of plain strings, NOT objects):`,
    `{"mode":"browser"|"screen"|"chat","goals":["Open Wikipedia","Search for Mars","Summarize article"],"startUrl":"https://... or empty string"}`,
  ].join("\n");
}

export function buildBrowserStepPrompt(goal, goals, page, history, defaultEngine, tabs = []) {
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
    tabs.length ? `Open tabs: ${tabs.map((t) => `${t.title || t.url} (${t.url})`).join(" | ")}` : "",
    `Current page: ${page.url || "(blank)"} | Title: ${page.title || ""} | Media playing: ${Boolean(page.playing)}`,
    page.captcha ? "WARNING: CAPTCHA/verification detected. Use ask_user immediately." : "",
    vids ? `Videos:\n${vids}` : "",
    els ? `Interactive elements:\n${els}` : "",
    page.text ? `Page excerpt: ${page.text.slice(0, 900)}` : "",
    history.length ? `Done so far: ${history.slice(-5).join(" -> ")}` : "",
    `Choose ONE next tool as JSON ONLY:`,
    `{"tool":"navigate","url":"https://...","doneGoal":0,"note":"..."}`,
    `{"tool":"open_tab","url":"https://...","doneGoal":0,"note":"..."}`,
    `{"tool":"new_window","url":"https://...","doneGoal":0,"note":"..."}`,
    `{"tool":"close_site","site":"youtube|gmail|...","doneGoal":0,"note":"..."}`,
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
