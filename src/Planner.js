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
  ["brave", ["Brave", "https://search.brave.com/"]],
  ["brave search", ["Brave", "https://search.brave.com/"]],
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
  Brave: "search.brave.com",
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
  "brave",
  "brave browser",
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
  let host = "";
  try {
    host = new URL(url).hostname.toLowerCase();
  } catch {}
  const isDomain = /^[a-z0-9.-]+\.[a-z]{2,}$/i.test(needle);
  if (needle === "google.com") {
    return (host === "google.com" || host === "www.google.com") && !url.includes("mail.google.com");
  }
  if (isDomain) {
    if (host === needle || host.endsWith("." + needle)) return true;
    const label = resolved ? resolved.label.toLowerCase() : "";
    return label.length > 2 && title.includes(label);
  }
  const titleMatch = q.length > 2 && title.includes(q);
  return (host && (host === needle || host.includes(needle))) || (url.includes(needle) && !isDomain) || titleMatch;
}

export function browserHomeUrl(engine = "Brave") {
  return engine === "Edge (Bing)" ? "https://www.bing.com/" : "https://search.brave.com/";
}

export function searchUrlFor(engine, query) {
  const q = String(query || "").trim();
  const key = String(engine || "brave").toLowerCase().replace(/\s+/g, "");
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
  if (key === "google")
    return { label: "Google", url: "https://www.google.com/search?q=" + encodeURIComponent(q) };
  return { label: "Brave", url: "https://search.brave.com/search?q=" + encodeURIComponent(q) };
}

export function normalizeWebInput(input, engine = "Brave") {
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
    .replace(/^(?:(?:hey|hi|yo|bro|yaar|okay|ok)[,\s]+)?kai(?:\s*[,!:]\s*|\s+)/i, "")
    .replace(/^(?:(?:hey|yo|bro|yaar|boss|dude)[,\s]+)+/i, "")
    .replace(/^(?:please[,\s]+|pls[,\s]+|plz[,\s]+|(?:can|could|would|will)\s+(?:you|u)(?:\s+(?:please|pls|plz))?[,\s]+|just[,\s]+|gimme\s+)/i, "")
    .replace(/[.!?]+$/, "")
    .replace(/(?:,\s*|\s+)(?:please|pls|plz|for me|right now|now|bro|yaar)$/i, "")
    .trim();
  return unwrapQuotes(s).replace(/[.!?]+$/, "").trim();
}

function explicitExternalBrowser(text) {
  const m = /\s+(?:in|on|using|with)\s+(?:brave(?:\s+browser)?|(?:external|google)\s+chrome|chrome(?:\s+browser)?|microsoft\s+edge)\s*$/i.exec(text);
  if (!m) return null;
  if (/brave/i.test(m[0])) return "brave";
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

function parseDurationSeconds(raw) {
  const s = String(raw || "").trim().toLowerCase();
  const colon = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(s);
  if (colon) {
    if (colon[3] !== undefined) return Number(colon[1]) * 3600 + Number(colon[2]) * 60 + Number(colon[3]);
    return Number(colon[1]) * 60 + Number(colon[2]);
  }
  let total = 0;
  let matched = false;
  for (const m of s.matchAll(/(\d+(?:\.\d+)?)\s*(h|hr|hrs|hour|hours|m|min|mins|minute|minutes|s|sec|secs|second|seconds)\b/g)) {
    matched = true;
    const n = Number(m[1]);
    if (m[2].startsWith("h")) total += n * 3600;
    else if (m[2].startsWith("m")) total += n * 60;
    else total += n;
  }
  if (matched) return Math.round(total);
  const plain = /^(\d+(?:\.\d+)?)$/.exec(s);
  return plain ? Math.round(Number(plain[1])) : null;
}

const ACTIVE_VIDEO_REF_RE =
  /^(?:this|that|it|the\s+(?:current\s+)?(?:video|song|track|music|clip|audio|one)|same\s+(?:video|song|track))(?:\s+(?:in|at|on|from|with|again|faster|slower|louder|quieter|normal))?\b/i;

const PLAYBACK_MODIFIER_ONLY_RE =
  /^(?:at|in)\s+\d+(?:\.\d+)?\s*(?:x|×)(?:\s+speed)?$|\b(?:playback\s+speed|double\s+speed|half\s+speed|normal\s+speed)\b|^(?:faster|slower|louder|quieter|again|over|from\s+(?:the\s+)?(?:start|beginning|\d+:\d+))\b/i;

// Context-aware 0 ms controls for the currently open/playing media tab (speed, like, seek, volume, captions, etc.)
export function parseMediaControl(rawText, { browserOpen = false, tabs = [], working = null } = {}) {
  const cmd = normalizeLead(rawText);
  if (!cmd) return null;
  const lower = cmd.toLowerCase();
  const hasMediaTab =
    browserOpen ||
    Boolean(working?.hasMedia || working?.mediaUrl) ||
    tabs.some((t) => siteMatchesTab("youtube", t) || siteMatchesTab("spotify", t));
  if (!hasMediaTab) return null;

  // Explicit YouTube Like / Dislike / Unlike (English + Hinglish)
  if (
    /^(?:please\s+)?like\s+(?:this|the|that|current)?\s*(?:video|song|track|music|one|it)?$/i.test(cmd) ||
    /^(?:thumbs\s*up|give\s+(?:this|it)\s+a\s+like)$/i.test(cmd) ||
    /^(?:is\s+|ye\s+|yeh\s+)?(?:video|gaana|song)\s+(?:ko\s+)?like\s+kar(?:\s*do|\s*de|\s*dena|o)?$/i.test(cmd)
  ) {
    return { kind: "browser_media", action: "like", goal: "Like current video on YouTube" };
  }
  if (/^(?:please\s+)?unlike\s+(?:this|the|that|current)?\s*(?:video|song|track|music|one|it)?$/i.test(cmd) || /^(?:remove\s+(?:the\s+)?like)$/i.test(cmd)) {
    return { kind: "browser_media", action: "unlike", goal: "Remove like from current video" };
  }
  if (/^(?:please\s+)?dislike\s+(?:this|the|that|current)?\s*(?:video|song|track|music|one|it)?$/i.test(cmd) || /^thumbs\s*down$/i.test(cmd)) {
    return { kind: "browser_media", action: "dislike", goal: "Dislike current video on YouTube" };
  }

  // Explicit playback speed (English + Hinglish: "video 2x kar do", "2x pe chalao", "speed badhao", "speed kam karo")
  const speedExact = /^(?:(?:play|set|change|put|watch|make|switch|speed)\s+)?(?:(?:this|the|that|it|current|is|ye)\s+)?(?:video|song|track|music|playback|audio|gaana)?\s*(?:(?:to|at|in|on|ko|pe|par)\s+)?(?:speed\s+(?:to|at|in)?\s*)?(\d+(?:\.\d+)?)\s*(?:x|×)(?:\s*(?:speed|pe|par|kar\s*do|kardo|chalao|karo))?$/i.exec(cmd)
    || /^(?:set\s+)?(?:playback\s+)?speed\s+(?:to\s+)?(\d+(?:\.\d+)?)\s*(?:x|×)?$/i.exec(cmd)
    || /^(\d+(?:\.\d+)?)\s*(?:x|×)\s+(?:pe|par|speed\s+pe)\s+(?:chalao|kar\s*do|kardo|karo|lagao)$/i.exec(cmd);
  if (speedExact) {
    const rate = Math.max(0.25, Math.min(4, Math.round(Number(speedExact[1]) * 100) / 100));
    if (Number.isFinite(rate)) {
      return { kind: "browser_media", action: "speed", value: rate, goal: `Set playback speed to ${rate}×` };
    }
  }
  if (/^(?:play\s+(?:this|the|it|video|song)\s+(?:at|in)\s+|set\s+(?:speed\s+to\s+)?)?(?:double|2x|twice)(?:\s+the)?\s*speed$/i.test(cmd) || /^play\s+(?:this|it|the\s+video)\s+twice\s+as\s+fast$/i.test(cmd)) {
    return { kind: "browser_media", action: "speed", value: 2, goal: "Set playback speed to 2×" };
  }
  if (/^(?:play\s+(?:this|the|it|video|song)\s+(?:at|in)\s+|set\s+(?:speed\s+to\s+)?)?half(?:\s+the)?\s*speed$/i.test(cmd)) {
    return { kind: "browser_media", action: "speed", value: 0.5, goal: "Set playback speed to 0.5×" };
  }
  if (/^(?:(?:set|reset|return)\s+(?:to\s+)?)?(?:normal|default|regular|original)\s+speed$|^reset\s+(?:playback\s+)?speed$|^speed\s+normal\s+kar(?:\s*do|o)?$/i.test(cmd)) {
    return { kind: "browser_media", action: "speed", value: 1, goal: "Reset playback speed to 1×" };
  }
  if (/^(?:speed\s+(?:it\s+|this\s+|the\s+video\s+)?up|play\s+(?:it\s+|this\s+|the\s+video\s+)?faster|make\s+(?:it|this)\s+faster|faster|increase\s+(?:the\s+)?speed|speed\s+badha(?:o|do|de)?|tez\s+kar(?:\s*do|o)?)$/i.test(cmd)) {
    return { kind: "browser_media", action: "speed_delta", value: 0.25, goal: "Increase playback speed (+0.25×)" };
  }
  if (/^(?:slow\s+(?:it\s+|this\s+|the\s+video\s+)?down|play\s+(?:it\s+|this\s+|the\s+video\s+)?slower|make\s+(?:it|this)\s+slower|slower|decrease\s+(?:the\s+)?speed|speed\s+kam\s+kar(?:\s*do|o|de)?|dheere\s+kar(?:\s*do|o)?)$/i.test(cmd)) {
    return { kind: "browser_media", action: "speed_delta", value: -0.25, goal: "Decrease playback speed (-0.25×)" };
  }

  // Hinglish pause / resume / mute / volume
  if (/^(?:(?:gaana|song|video|music)\s+)?(?:pause|rok|roko|band)\s*(?:kar\s*do|kardo|karo|kar\s*de)?$/i.test(cmd) && /\b(?:gaana|song|video|music|pause|rok|roko)\b/i.test(cmd)) {
    return { kind: "browser_media", action: "pause", goal: "Pause current media" };
  }
  if (/^(?:(?:gaana|song|video|music)\s+)?(?:resume|chalu|chalao)\s*(?:kar\s*do|kardo|karo|kar\s*de)?$/i.test(cmd) && /\b(?:gaana|song|video|music|resume|chalu|chalao)\b/i.test(cmd)) {
    return { kind: "browser_media", action: "play", goal: "Resume current media" };
  }
  if (/^(?:mute|awaaz\s+band)\s*(?:kar\s*do|kardo|karo|kar\s*de)?$/i.test(cmd)) {
    return { kind: "browser_media", action: "mute", goal: "Mute current media" };
  }
  if (/^(?:unmute)\s*(?:kar\s*do|kardo|karo|kar\s*de)?$/i.test(cmd)) {
    return { kind: "browser_media", action: "unmute", goal: "Unmute current media" };
  }
  if (/^(?:awaaz|awaz|volume)\s+(?:badha(?:o|do|de)|zyada\s+kar(?:\s*do|o)?|tez\s+kar(?:\s*do|o)?)$/i.test(cmd)) {
    return { kind: "browser_media", action: "volume_delta", value: 15, goal: "Increase player volume" };
  }
  if (/^(?:awaaz|awaz|volume)\s+(?:kam|dheere|kum)\s*(?:kar\s*do|kardo|karo|kar\s*de)?$/i.test(cmd)) {
    return { kind: "browser_media", action: "volume_delta", value: -15, goal: "Decrease player volume" };
  }

  // Seek / Skip / Rewind / Restart
  if (/^(?:restart|start\s+over|replay|play\s+(?:this|the|it|video|song)?\s*again|play\s+from\s+(?:the\s+)?(?:start|beginning))$/i.test(cmd) || /^(?:restart|replay)\s+(?:this|the|that)?\s*(?:video|song|track|music|it)$/i.test(cmd)) {
    return { kind: "browser_media", action: "restart", goal: "Restart current media from beginning" };
  }
  const seekTo = /^(?:seek|jump|skip|go|scrub|play(?:\s+(?:this|it|the\s+video))?)\s+(?:to|from)\s+(\d{1,2}:\d{2}(?::\d{2})?|\d+(?:\.\d+)?\s*(?:h|hr|m|min|s|sec)\w*(?:\s+\d+\s*(?:m|min|s|sec)\w*)?)$/i.exec(cmd);
  if (seekTo) {
    const secs = parseDurationSeconds(seekTo[1]);
    if (secs !== null) {
      return { kind: "browser_media", action: "seek", value: secs, goal: `Jump to ${seekTo[1].trim()}` };
    }
  }
  const seekFwd = /^(?:skip|jump|fast[\s-]*forward|forward|go\s+forward)\s+(?:ahead\s+|forward\s+)?(\d+(?:\.\d+)?\s*(?:h|hr|hrs|hour|hours|m|min|mins|minute|minutes|s|sec|secs|second|seconds))$/i.exec(cmd);
  if (seekFwd) {
    const secs = parseDurationSeconds(seekFwd[1]);
    if (secs !== null && secs > 0) {
      return { kind: "browser_media", action: "seek_delta", value: secs, goal: `Skip forward ${secs}s` };
    }
  }
  const seekBack = /^(?:rewind|go\s+back|skip\s+back|jump\s+back|back)\s+(\d+(?:\.\d+)?\s*(?:h|hr|hrs|hour|hours|m|min|mins|minute|minutes|s|sec|secs|second|seconds))$/i.exec(cmd);
  if (seekBack) {
    const secs = parseDurationSeconds(seekBack[1]);
    if (secs !== null && secs > 0) {
      return { kind: "browser_media", action: "seek_delta", value: -secs, goal: `Rewind ${secs}s` };
    }
  }

  // Volume (only when browser tab is actually open/playing so closed browser keeps system volume working)
  const volSet = /^(?:set\s+)?(?:video\s+|player\s+|media\s+)?volume\s+(?:to\s+)?(\d{1,3})\s*%?$/i.exec(cmd);
  if (volSet && (browserOpen || working?.hasMedia)) {
    const pct = Math.max(0, Math.min(100, Number(volSet[1])));
    return { kind: "browser_media", action: "volume", value: pct, goal: `Set player volume to ${pct}%` };
  }
  if (/^(?:turn\s+(?:it|the\s+volume|this)\s+up|louder|volume\s+up)$/i.test(cmd) && (browserOpen || working?.hasMedia)) {
    return { kind: "browser_media", action: "volume_delta", value: 15, goal: "Increase player volume" };
  }
  if (/^(?:turn\s+(?:it|the\s+volume|this)\s+down|quieter|softer|volume\s+down)$/i.test(cmd) && (browserOpen || working?.hasMedia)) {
    return { kind: "browser_media", action: "volume_delta", value: -15, goal: "Decrease player volume" };
  }

  // Captions / subtitles / loop / fullscreen / basic playback controls referring to current video
  if (/^(?:turn\s+on\s+|enable\s+)(?:captions|subtitles|cc)$/i.test(cmd)) {
    return { kind: "browser_media", action: "captions", value: true, goal: "Turn on captions" };
  }
  if (/^(?:turn\s+off\s+|disable\s+)(?:captions|subtitles|cc)$/i.test(cmd)) {
    return { kind: "browser_media", action: "captions", value: false, goal: "Turn off captions" };
  }
  if (/^(?:toggle\s+)?(?:captions|subtitles|cc)$/i.test(cmd)) {
    return { kind: "browser_media", action: "captions", goal: "Toggle captions" };
  }
  if (/^(?:turn\s+on\s+|enable\s+)?loop(?:\s+(?:this|the|it))?(?:\s+(?:video|song|track))?$/i.test(cmd)) {
    return { kind: "browser_media", action: "loop", value: true, goal: "Loop current video" };
  }
  if (/^(?:turn\s+off\s+|disable\s+|stop\s+)loop(?:ing)?$/i.test(cmd)) {
    return { kind: "browser_media", action: "loop", value: false, goal: "Stop looping current video" };
  }
  if (/^(?:exit|leave|close)\s+full\s*screen$/i.test(cmd)) {
    return { kind: "browser_media", action: "exit_fullscreen", goal: "Exit fullscreen" };
  }
  const activeSimple = {
    "pause this video": "pause", "pause this song": "pause", "pause this": "pause", "pause it": "pause",
    "pause video": "pause", "pause song": "pause", "pause music": "pause", "pause playback": "pause",
    "stop video": "pause", "stop song": "pause",
    "resume this video": "play", "resume this song": "play", "resume it": "play", "resume video": "play", "resume song": "play", "play this video": "play", "play video": "play", "resume": "play",
    "mute this video": "mute", "mute this": "mute", "mute it": "mute", "mute video": "mute",
    "unmute this video": "unmute", "unmute this": "unmute", "unmute it": "unmute", "unmute video": "unmute",
    "next video": "next", "skip video": "next", "next song": "next", "skip song": "next",
    "previous video": "previous", "prev video": "previous", "previous song": "previous",
    "fullscreen": "fullscreen", "fullscreen video": "fullscreen", "full screen": "fullscreen",
  };
  if (Object.hasOwn(activeSimple, lower)) {
    const act = activeSimple[lower];
    return { kind: "browser_media", action: act, goal: `Control media player (${act})` };
  }
  return null;
}

function splitTrailingSpeedModifier(rawTarget) {
  const m = /^(.+?)\s+(?:at|in)\s+(\d+(?:\.\d+)?)\s*(?:x|×)(?:\s+speed)?$/i.exec(rawTarget);
  if (!m) return null;
  const base = m[1].trim();
  const rate = Math.max(0.25, Math.min(4, Math.round(Number(m[2]) * 100) / 100));
  if (!base || ACTIVE_VIDEO_REF_RE.test(base) || !Number.isFinite(rate)) return null;
  return { query: base, speed: rate };
}

function parseSingleBrowserClause(rawClause, { browserOpen = false, defaultEngine = "Brave", tabs = [], working = null } = {}) {
  const cmd = normalizeLead(rawClause);
  if (!cmd) return null;
  const lower = cmd.toLowerCase();

  // Check active media controls BEFORE any search/play regex
  const mediaCtrl = parseMediaControl(cmd, { browserOpen, tabs, working });
  if (mediaCtrl) return mediaCtrl;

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
      label: defaultEngine === "Edge (Bing)" ? "Bing" : "Brave",
      newTab: true,
      goal: `Open a new tab (${defaultEngine})`,
    };
  }
  if (["open browser", "show browser", "built-in browser", "in-app browser", "kai browser"].includes(lower)) {
    return {
      kind: "browser_open",
      url: browserHomeUrl(defaultEngine),
      label: defaultEngine === "Edge (Bing)" ? "Bing" : "Brave",
      newTab: false,
      goal: `Open built-in browser (${defaultEngine})`,
    };
  }
  if (["new window", "open window", "open a new window", "open new window"].includes(lower)) {
    return {
      kind: "new_window",
      url: browserHomeUrl(defaultEngine),
      label: defaultEngine === "Edge (Bing)" ? "Bing" : "Brave",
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
      newWindow,
      goal: newWindow ? `Play "${q}" on YouTube in a new window` : `Play "${q}" on YouTube`,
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
      newWindow,
      goal: newWindow ? `Play "${q}" on Spotify in a new window` : `Play "${q}" on Spotify`,
    };
  }

  // Bare play / put on / listen to (no site specified): "play any karan aujhla song", "play kangana tera ni", "put on softly"
  const barePlay = /^(?:play|put\s+on|listen\s+to)\s+(.+)$/i.exec(body);
  if (barePlay) {
    const rawTarget = barePlay[1].trim();
    const rawLower = rawTarget.toLowerCase();
    // Never turn references to the currently playing video or playback modifiers into a YouTube search!
    if (ACTIVE_VIDEO_REF_RE.test(rawLower) || PLAYBACK_MODIFIER_ONLY_RE.test(rawLower)) {
      return null;
    }
    const speedTail = splitTrailingSpeedModifier(rawTarget);
    const searchTarget = speedTail ? speedTail.query : rawTarget;
    const hasSpotify = tabs.some((t) => siteMatchesTab("spotify", t));
    const hasYouTube = tabs.some((t) => siteMatchesTab("youtube", t));
    const mediaContext = browserOpen || newTab || newWindow || hasSpotify || hasYouTube || /\b(?:song|songs|music|track|album|playlist|video|lyrics|official|audio|remix|cover|ost|bgm|artist|singer)\b/i.test(rawLower);
    // Leave ordinary conversation and single-word playback toggles to chat/media/router
    if (mediaContext && !/^(?:music|video|song|songs|audio|playback|track|it|that|this|that\s+one|pause|or\s+pause|next|previous|the\s+video|the\s+song|the\s+music)$/i.test(searchTarget.toLowerCase()) && !/^(?:with|along|around|safe|fair|nice|dumb|dead|possum|the\s+game|a\s+game|chess|football|cricket|tennis|against)\b/i.test(searchTarget.toLowerCase())) {
      const q = cleanSongQuery(searchTarget);
      if (/^(?:music|song|songs|video|videos|audio|track|something|anything)$/i.test(q)) return null;
      const playStep = hasSpotify && !hasYouTube
        ? {
            kind: "spotify_play",
            query: q,
            url: searchUrlFor("spotify", q).url,
            newTab,
            newWindow,
            goal: newWindow ? `Play "${q}" on Spotify in a new window` : `Play "${q}" on Spotify`,
          }
        : {
            kind: "youtube_play",
            query: q,
            url: searchUrlFor("youtube", q).url,
            newTab,
            newWindow,
            goal: newWindow ? `Play "${q}" on YouTube in a new window` : `Play "${q}" on YouTube`,
          };
      if (speedTail) {
        return {
          kind: "sequence",
          steps: [
            playStep,
            { kind: "browser_media", action: "speed", value: speedTail.speed, goal: `Set playback speed to ${speedTail.speed}×` },
          ],
          goal: `${playStep.goal} at ${speedTail.speed}×`,
        };
      }
      return playStep;
    }
  }

  // Site search (single clause): "search yt for cats", "search cats on brave"
  const siteSearchLead = /^(?:search|look\s+up|find)\s+(?:(?:on|in)\s+)?(yt|y\s*t|you\s*tube|brave|google|bing|edge|wikipedia|wiki(?:\s*pedia)?|github|git\s*hub|gh|reddit|red\s*dit|amazon|flipkart|spotify|spot(?:\s*ify)?|stackoverflow|stack\s+overflow)\s+(?:for\s+)?(.+)$/i.exec(body);
  const siteSearchTail = /^(?:search(?:\s+for)?|look\s+up|find)\s+(.+?)\s+(?:on|in)\s+(yt|y\s*t|you\s*tube|brave|google|bing|edge|wikipedia|wiki(?:\s*pedia)?|github|git\s*hub|gh|reddit|red\s*dit|amazon|flipkart|spotify|spot(?:\s*ify)?|stackoverflow|stack\s+overflow)$/i.exec(body);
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

  // Generic web search: "search for weather forecast", "brave cats"
  const webSearch = /^(?:search(?:\s+the\s+web)?\s+for|brave|google|bing|look\s+up)\s+(.+)$/i.exec(body);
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

// Live daily news & topic news detection (0 ms fast-path, works even if LLM is offline!)
export function parseNewsRequest(rawText) {
  const cmd = normalizeLead(rawText);
  if (!cmd || cmd.startsWith("/") || cmd.length > 160) return null;
  if (/\b(?:open|close|search\s+(?:yt|youtube|spotify|brave|google|github|reddit))\b/i.test(cmd)) return null;
  const lower = cmd.toLowerCase();
  // Exclude idioms & casual statements ("no news is good news", "news is bad")
  if (/\b(?:no\s+news\s+is\s+good\s+news|news\s+is\s+(?:good|bad|fake|old)|good\s+news|bad\s+news)\b/i.test(lower)) return null;
  const hinglishNews = /\b(?:taza\s+khabar|taaza\s+khabar|khabar\s+(?:batao|sunao|dikhao)|aaj\s+ki\s+(?:\d{1,2}\s+)?(?:news|khabar))\b/i.test(lower);
  if (!hinglishNews && !/\b(?:news|headlines?|top\s+stories|current\s+events|breaking\s+news)\b/i.test(lower)) return null;
  // Don't hijack "what is news" or writing an essay about news
  if (/^(?:what\s+is\s+(?:a\s+)?news|define|write\s+(?:a|an|me\s+a)\s+(?:story|essay|poem|article))/i.test(lower)) return null;
  const numMatch = /\b(\d{1,2})\b/.exec(cmd);
  const limit = numMatch ? Math.max(1, Math.min(20, Number(numMatch[1]))) : 10;
  let query = "";
  const aboutMatch = /\b(?:news|headlines?|top\s+stories|breaking\s+news)\s+(?:about|on|for|in|regarding|from|related\s+to)\s+(.+)$/i.exec(cmd);
  if (aboutMatch) {
    query = aboutMatch[1].replace(/\b(?:today|right\s+now|latest|daily|top|please|now|batao|sunao)\b/gi, "").replace(/\s+/g, " ").trim();
  } else if (!hinglishNews) {
    const topicBefore = /^(?:(?:tell|give|show|get|fetch|read|bring|list|find)(?:\s+me)?\s+)?(?:the\s+)?(?:top\s+|latest\s+|recent\s+|breaking\s+|daily\s+|dailys\s+|today'?s\s+)?(?:\d{1,2}\s+)?(?:daily\s+|dailys\s+|top\s+|latest\s+|recent\s+|breaking\s+|today'?s\s+)?([a-z0-9 &.-]{2,40}?)\s+(?:daily\s+|dailys\s+)?(?:news|headlines?|top\s+stories)(?:\s+(?:today|right\s+now|now|please|batao|sunao))?$/i.exec(cmd);
    if (topicBefore) {
      const candidate = topicBefore[1]
        .replace(/\b(?:tell|give|show|get|fetch|read|bring|list|find|me|some|the|a|an|today'?s|todays|daily|dailys|latest|top|recent|breaking|fresh|current|new|all|world)\b/gi, "")
        .replace(/\s+/g, " ")
        .trim();
      if (candidate.length >= 2) query = candidate;
    }
  }
  const label = query ? `Fetch ${limit} news items about "${query}"` : `Fetch ${limit} daily top news headlines`;
  return { kind: "news", query, limit, goal: label, goals: [label] };
}

const ORDINAL_MAP = {
  first: 1, "1st": 1, one: 1, second: 2, "2nd": 2, two: 2, third: 3, "3rd": 3, three: 3,
  fourth: 4, "4th": 4, four: 4, fifth: 5, "5th": 5, five: 5, sixth: 6, "6th": 6, six: 6,
  seventh: 7, "7th": 7, seven: 7, eighth: 8, "8th": 8, eight: 8, ninth: 9, "9th": 9, nine: 9,
  tenth: 10, "10th": 10, ten: 10,
};

// Resolve "open #3", "read the 2nd news", "summarize #1" against recent newsItems in working memory.
export function parseNewsItemRef(rawText, working = null) {
  const items = working?.newsItems;
  if (!Array.isArray(items) || !items.length) return null;
  const cmd = normalizeLead(rawText);
  if (!cmd || cmd.length > 120) return null;
  const m = /^(open|read|summarize|explain|check|show|tell\s+me\s+more\s+about)\s+(?:the\s+)?(?:(?:news|story|headline|article|item)\s+)?(?:#|number\s+|no\.?\s+|item\s+|news\s+|story\s+|headline\s+)?(\d{1,2}|first|1st|second|2nd|third|3rd|fourth|4th|fifth|5th|sixth|6th|seventh|7th|eighth|8th|ninth|9th|tenth|10th)(?:\s+(?:news|story|headline|article|one|item))?$/i.exec(cmd);
  if (!m) return null;
  const rawIdx = m[2].toLowerCase();
  const idx = /^\d+$/.test(rawIdx) ? Number(rawIdx) : ORDINAL_MAP[rawIdx];
  if (!idx || idx < 1 || idx > items.length) return null;
  const item = items.find((x) => Number(x.index) === idx) || items[idx - 1];
  if (!item?.link) return null;
  const verb = m[1].toLowerCase();
  const summarize = /^(?:read|summarize|explain|tell)/.test(verb);
  return {
    kind: "news_item",
    item,
    summarize,
    goal: `${summarize ? "Open and summarize" : "Open"} #${idx}: ${item.title.slice(0, 60)}`,
    goals: [`Open news #${idx} in Kai Browser`, ...(summarize ? ["Summarize article"] : [])],
  };
}

// Resolve "search in them and report me", "summarize all open tabs", "read all tabs" across open tabs in parallel.
export function parseMultiTabReport(rawText, tabs = []) {
  if (!Array.isArray(tabs) || !tabs.length) return null;
  const cmd = normalizeLead(rawText);
  if (!cmd || cmd.length > 180) return null;
  if (/^(?:search\s+in\s+them(?:\s+and\s+report(?:\s+(?:to\s+)?me)?)?|read\s+(?:all\s+)?(?:the\s+)?(?:open\s+)?tabs?(?:\s+and\s+(?:report|summarize)(?:\s+(?:to\s+)?me)?)?|summarize\s+(?:all\s+)?(?:the\s+)?(?:open\s+)?tabs?|check\s+(?:all\s+)?(?:the\s+|these\s+)?tabs?(?:\s+and\s+report(?:\s+(?:to\s+)?me)?)?|report\s+(?:what'?s\s+on\s+|from\s+)?(?:all\s+|these\s+|the\s+)?(?:open\s+)?tabs?|compare\s+(?:all\s+|these\s+|the\s+)?(?:open\s+)?tabs?)$/i.test(cmd)) {
    return {
      kind: "multi_tab_report",
      goal: `Read ${tabs.length} open tab${tabs.length === 1 ? "" : "s"} and report findings`,
      goals: tabs.slice(0, 5).map((t) => `Read ${t.title || t.url}`),
    };
  }
  return null;
}

// Resolve "open this in brave / chrome / edge / externally" for the currently open tab (e.g. YouTube codec fallback).
export function parseOpenCurrentExternally(rawText, tabs = []) {
  if (!Array.isArray(tabs) || !tabs.length) return null;
  const cmd = normalizeLead(rawText);
  const m = /^(?:open|play|watch|launch)\s+(?:this|it|this\s+(?:video|page|tab|song|site))\s+(?:in|on|with)\s+(brave(?:\s+browser)?|(?:google\s+)?chrome(?:\s+browser)?|microsoft\s+edge|edge|firefox|external(?:ly|\s+browser)?)$/i.exec(cmd)
    || /^open\s+externally$/i.exec(cmd);
  if (!m) return null;
  const rawBrowser = (m[1] || "default").toLowerCase();
  const browser = rawBrowser.includes("brave") ? "brave" : rawBrowser.includes("chrome") ? "chrome" : rawBrowser.includes("edge") ? "edge" : "default";
  return {
    kind: "open_external_current",
    browser,
    goal: `Open current tab in ${browser === "default" ? "your default browser" : browser}`,
    goals: [`Open current tab externally (${browser})`],
  };
}

// Fast-path goal planner: 0 ms, zero LLM wait.
export function planFastTask(rawText, { browserOpen = false, defaultEngine = "Brave", tabs = [], working = null } = {}) {
  const cmd = normalizeLead(rawText);
  if (!cmd || cmd.length > 600) return null;

  // Explicit /do or /agent forces AI multi-step planner
  if (/^\/(?:do|agent)\s+\S/i.test(cmd)) return null;

  // Open current tab in external browser ("open this video in brave", "open externally")
  const extCurrent = parseOpenCurrentExternally(cmd, tabs);
  if (extCurrent) return extCurrent;

  // External browser requests ("open youtube on google chrome") stay handled by external browser actions
  if (explicitExternalBrowser(cmd)) return null;

  // Email draft requests stay handled by KaiDraft
  if (/\b(?:write|draft|compose|prepare|email)\b.*\b(?:e-?mail|gmail|g\s+mail)\b/i.test(cmd)) return null;

  // Follow-up reference to a numbered headline MUST run BEFORE generic parseNewsRequest!
  const newsRef = parseNewsItemRef(cmd, working);
  if (newsRef) return newsRef;

  // Live news / daily headlines (0 ms RSS, works even when LLM is offline!)
  const newsReq = parseNewsRequest(cmd);
  if (newsReq) return newsReq;

  // Clear browser cache fast-path
  if (/^(?:clear|reset|wipe)\s+(?:the\s+)?(?:browser\s+)?cache$/i.test(cmd)) {
    return { kind: "clear_cache", goal: "Clear Kai Browser cache", goals: ["Clear Kai Browser cache"] };
  }

  // Hinglish tab & site shortcuts ("youtube khol do", "gmail kholo", "ye tab band kar do", "saare tab band karo", "google pe python search karo")
  if (/^(?:saare|sare|all|sab)\s+tabs?\s+band\s+(?:kar\s*do|kardo|karo|kar\s*de)$/i.test(cmd)) {
    return { kind: "close_all_tabs", goal: "Close all browser tabs", goals: ["Close all browser tabs"] };
  }
  if (/^(?:ye|yeh|is|this)\s+tab\s+band\s+(?:kar\s*do|kardo|karo|kar\s*de)$/i.test(cmd)) {
    return { kind: "close_current_tab", goal: "Close current browser tab", goals: ["Close current browser tab"] };
  }
  const hiSearch = /^(yt|y\s*t|you\s*tube|brave|google|bing|edge|wikipedia|wiki|github|reddit|amazon|flipkart|spotify)\s+(?:pe|par|mein|me)\s+(.+?)\s+(?:search|dhund|dhoond|find)\s*(?:kar\s*do|kardo|karo|kar\s*de)?$/i.exec(cmd);
  if (hiSearch) {
    const target = searchUrlFor(hiSearch[1], hiSearch[2].trim());
    return { kind: "browser_open", url: target.url, label: target.label, newTab: false, goal: `Search ${target.label} for "${hiSearch[2].trim()}"`, goals: [`Search ${target.label} for "${hiSearch[2].trim()}"`] };
  }
  const hiOpen = /^(.+?)\s+(?:khol\s*do|kholdo|kholo|khol\s*de|open\s+kar\s*do|open\s+karo)$/i.exec(cmd);
  if (hiOpen) {
    const site = lookupSite(hiOpen[1].trim());
    if (site) return { kind: "browser_open", url: site.url, label: site.label, newTab: false, match: site.match, goal: `Open ${site.label} in Kai Browser`, goals: [`Open ${site.label} in Kai Browser`] };
  }
  const hiClose = /^(.+?)\s+(?:band\s*kar\s*do|band\s*kardo|band\s*karo|band\s*kar\s*de)$/i.exec(cmd);
  if (hiClose) {
    const site = lookupSite(hiClose[1].trim());
    if (site) return { kind: "close_site", site: site.label, match: site.match, goal: `Close ${site.label}`, goals: [`Close ${site.label}`] };
  }

  // Parallel multi-tab inspection ("search in them and report me", "summarize all open tabs")
  const multiTab = parseMultiTabReport(cmd, tabs);
  if (multiTab) return multiTab;

  const lower = cmd.toLowerCase();

  // Summarize / read current page inside built-in browser
  if (browserOpen && /^(?:summarize|explain|read|what'?s on|what is on)\s+(?:this|the)\s+(?:page|site|article|tab|screen)$/i.test(lower)) {
    return {
      kind: "browser_summarize",
      goals: ["Read current page in Kai Browser", "Summarize key points"],
    };
  }

  // Context-aware media controls work whether browser panel is shown or playing in background
  const mediaFast = parseMediaControl(cmd, { browserOpen, tabs, working });
  if (mediaFast) {
    return { ...mediaFast, goals: [mediaFast.goal] };
  }

  // Active-tab click and type controls when browser is open
  if (browserOpen) {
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
  const siteSearch1 = /^(?:open|launch|go\s+to|visit)\s+(yt|y\s*t|you\s*tube|brave|google|bing|edge|wikipedia|wiki(?:\s*pedia)?|github|git\s*hub|gh|reddit|red\s*dit|amazon|flipkart|spotify|spot(?:\s*ify)?|stackoverflow|stack\s+overflow)\s*(?:,?\s*(?:and(?:\s+then)?|then)\s+|,\s*)(?:search(?:\s+for)?|look\s+up|find)\s+(.+)$/i.exec(body);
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
  const single = parseSingleBrowserClause(cmd, { browserOpen, defaultEngine, tabs, working });
  if (single && !(single.kind === "browser_open" && single.url.includes("search") && /\s+(?:and|then)\s+(?:play|open|click|summarize|tell\s+me|read|compare|close)\b/i.test(cmd))) {
    if (single.kind === "sequence" && Array.isArray(single.steps)) {
      return { ...single, goals: single.steps.map((s) => s.goal) };
    }
    return { ...single, goals: [single.goal] };
  }

  // Multi-step sequence chaining: "close yt and open gmail", "open github, gmail and reddit"
  const parts = cmd
    .split(/\s*(?:;\s*|,\s*(?:and\s+|then\s+)?|\s+(?:and\s+then|and\s+also|then|and)\s+)\s*/i)
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length >= 2 && parts.length <= 5) {
    const steps = [];
    let lastVerb = "";
    for (const part of parts) {
      let parsed = parseSingleBrowserClause(part, { browserOpen: true, defaultEngine, tabs, working });
      if (!parsed && lastVerb === "open" && lookupSite(part)) {
        parsed = parseSingleBrowserClause(`open ${part}`, { browserOpen: true, defaultEngine, tabs, working });
      }
      if (!parsed && lastVerb === "close" && lookupSite(part)) {
        parsed = parseSingleBrowserClause(`close ${part}`, { browserOpen: true, defaultEngine, tabs, working });
      }
      if (!parsed) return null;
      if (parsed.kind === "browser_open" || parsed.kind === "new_tab" || parsed.kind === "new_window") lastVerb = "open";
      else if (parsed.kind === "close_site") lastVerb = "close";
      if (parsed.kind === "sequence" && Array.isArray(parsed.steps)) {
        steps.push(...parsed.steps);
      } else {
        steps.push(parsed);
      }
    }
    const openCount = steps.filter((s) => s.kind === "browser_open").length;
    if (openCount >= 2 && !steps.some((s) => ["close_all_tabs", "close_current_tab", "close_site"].includes(s.kind))) {
      for (const s of steps) {
        if (s.kind === "browser_open") s.newTab = true;
      }
    }
    const parallel = canRunStepsInParallel(steps);
    return {
      kind: "sequence",
      steps,
      parallel,
      goals: steps.map((s) => s.goal),
    };
  }

  return null;
}

// Compact live snapshot fed to router, planner, and chat so pronouns ("this video", "it", "faster") always resolve cleanly.
export function formatWorkingContext(working, tabs = []) {
  const parts = [];
  if (working?.mediaTitle) {
    const state = [];
    if (working.paused === true) state.push("paused");
    else if (working.paused === false) state.push("playing");
    if (working.playbackRate && working.playbackRate !== 1) state.push(`${working.playbackRate}x`);
    if (working.muted) state.push("muted");
    if (working.liked === true) state.push("liked");
    parts.push(`Current media: "${working.mediaTitle}"${state.length ? ` (${state.join(", ")})` : ""}${working.mediaUrl ? ` [${working.mediaUrl}]` : ""}`);
  }
  if (working?.lastAction) {
    parts.push(`Last action: ${working.lastAction}${working.lastTarget ? ` -> ${working.lastTarget}` : ""}`);
  }
  if (working?.lastUserRequest) {
    parts.push(`Last user request: ${working.lastUserRequest}`);
  }
  if (working?.lastError) {
    parts.push(`Last issue: ${working.lastError}`);
  }
  if (Array.isArray(working?.newsItems) && working.newsItems.length) {
    parts.push(`Recent news list: ${working.newsItems.slice(0, 5).map((n) => `#${n.index} ${String(n.title || "").slice(0, 48)}`).join(" | ")}`);
  }
  if (Array.isArray(tabs) && tabs.length) {
    parts.push(`Open tabs (${tabs.length}): ${tabs.slice(0, 6).map((t) => `${t.title || t.url}${t.url && t.title ? ` (${t.url})` : ""}`).join(" | ")}`);
  }
  return parts.join("\n").slice(0, 900);
}

// Zero-latency deterministic rolling summary when a conversation grows beyond the active message window.
export function summarizeDroppedTurns(turns, existingSummary = "") {
  const lines = [];
  if (existingSummary && existingSummary.trim()) {
    lines.push(existingSummary.trim());
  }
  for (const t of turns || []) {
    const q = String(t?.question || (t?.role === "user" ? t.content : "") || "").replace(/\s+/g, " ").trim();
    const a = String(t?.role === "assistant" ? t.content : "").replace(/\s+/g, " ").trim();
    if (!q && !a) continue;
    const entry = q && a
      ? `- User: ${q.slice(0, 120)} -> Kai: ${a.slice(0, 160)}`
      : `- ${q ? "User: " + q.slice(0, 160) : "Kai: " + a.slice(0, 160)}`;
    if (!lines.some((l) => l === entry)) lines.push(entry);
  }
  while (lines.join("\n").length > 2200 && lines.length > 1) {
    lines.shift();
  }
  return lines.join("\n").slice(-2200);
}

export function canRunStepsInParallel(steps) {
  if (!Array.isArray(steps) || steps.length < 2) return false;
  const independentKinds = new Set([
    "new_window",
    "vitals",
    "weather",
    "memory_search",
    "summarize_tab",
    "ask",
  ]);
  const isParallelStep = (s) =>
    independentKinds.has(s?.kind) || (s?.kind === "browser_open" && s.newTab === true);
  // If 2+ steps are independent opens/fetches AND no step closes all tabs or mutates the same site concurrently
  const hasDestructive = steps.some((s) => ["close_all_tabs", "close_current_tab", "close_site"].includes(s?.kind));
  if (hasDestructive) return false;
  return steps.filter(isParallelStep).length >= 2 && steps.every(isParallelStep);
}

export function shouldUseParallelPlanner(rawText) {
  const cmd = normalizeLead(rawText);
  if (!cmd || cmd.startsWith("/") || cmd.length < 18 || cmd.length > 700) return false;
  if (/\bnotepad\b/i.test(cmd)) return false;
  if (/^(?:write|draft|compose|prepare|email)\b.*\b(?:e-?mail|gmail|g\s+mail)\b/i.test(cmd)) return false;
  // Require clear multi-part connectors + at least 2 distinct verb/topic tasks (never trigger on simple single requests!)
  const hasMultiVerb = /\b(?:and\s+(?:also\s+)?|;\s*|,\s*(?:and\s+)?|\bplus\b|\bas\s+well\s+as\b|\bwhile\b)/i.test(cmd);
  if (!hasMultiVerb) return false;
  const verbs = cmd.match(/\b(?:check|compare|summarize|search|find|open|fetch|tell\s+me|get|show|look\s+up|research|read|list|explain|recall|calculate)\b/gi) || [];
  const distinct = new Set(verbs.map((v) => v.toLowerCase()));
  // Parallel planner triggers for multi-branch info/research/mixed requests (weather + vitals + search, compare A and B, etc.)
  const hasMixedSources =
    (/\b(?:weather|forecast|temperature)\b/i.test(cmd) && /\b(?:vitals|cpu|ram|battery|disk|memory|note|notes|reminder|project|search|open|youtube|gmail|github|wiki)\b/i.test(cmd)) ||
    (/\b(?:vitals|cpu|ram|battery|disk)\b/i.test(cmd) && /\b(?:note|notes|reminder|project|search|open|summarize|weather)\b/i.test(cmd)) ||
    /\bcompare\b[\s\S]{3,}\b(?:and|vs\.?|versus)\b/i.test(cmd) ||
    (verbs.length >= 2 && (distinct.size >= 2 || /\b(?:both|all\s+tabs|multiple|each)\b/i.test(cmd)));
  // Do NOT hijack simple dependent media playback ("open yt and play song")
  if (/^(?:open|go\s+to|launch)\s+(?:yt|y\s*t|you\s*tube|spotify)\s+(?:and|then)\s+(?:play|search)\b/i.test(cmd) && verbs.length <= 2) {
    return false;
  }
  return hasMixedSources;
}

export function buildParallelPlanPrompt(goal, { working = null, summary = "", tabs = [], defaultEngine = "Brave", maxParallel = 3 } = {}) {
  const ctx = formatWorkingContext(working, tabs);
  return [
    `Decide if this user request benefits from splitting into 2-5 subtasks (with parallel independent branches) or should stay a single task.`,
    ctx ? `Live context:\n${ctx}` : "",
    summary ? `Earlier summary:\n${summary.slice(0, 600)}` : "",
    `User request: ${JSON.stringify(goal)}`,
    `Default search engine: ${defaultEngine}`,
    `Max parallel workers: ${maxParallel}`,
    `Allowed tools:`,
    `- {"id":"t1","label":"...","tool":"vitals","deps":[]}`,
    `- {"id":"t2","label":"...","tool":"weather","deps":[]}`,
    `- {"id":"t3","label":"...","tool":"memory_search","query":"keywords","deps":[]}`,
    `- {"id":"t4","label":"...","tool":"open_tab","url":"https://...","deps":[]}`,
    `- {"id":"t5","label":"...","tool":"search","engine":"brave|bing|google|youtube|wikipedia|github|reddit","query":"...","newTab":true,"deps":[]}`,
    `- {"id":"t6","label":"...","tool":"summarize_tab","site":"...","deps":[]}`,
    `- {"id":"t7","label":"...","tool":"ask","prompt":"focused sub-question","deps":[]}`,
    `- {"id":"t8","label":"Combine results","tool":"synthesize","prompt":"short instruction","deps":["t1","t2"]}`,
    `Rules:`,
    `- If the request is simple or strictly single-step, return {"parallel":false,"tasks":[]}.`,
    `- Only put tasks with NO dependency on each other in empty deps [].`,
    `- Never include desktop clicks, deletions, payments, or file writes.`,
    `Return JSON ONLY:`,
    `{"parallel":true|false,"tasks":[{"id":"t1","label":"...","tool":"...","deps":[]}]}`
  ]
    .filter(Boolean)
    .join("\n");
}

export function parseParallelPlan(raw, defaultEngine = "Brave") {
  const obj = parsePlannerJSON(raw);
  if (!obj || obj.parallel !== true || !Array.isArray(obj.tasks) || obj.tasks.length < 2) {
    return { parallel: false, tasks: [] };
  }
  const allowedTools = new Set(["vitals", "weather", "memory_search", "open_tab", "search", "summarize_tab", "ask", "synthesize"]);
  const seen = new Set();
  const tasks = [];
  for (const item of obj.tasks.slice(0, 5)) {
    if (!item || typeof item !== "object") continue;
    const tool = String(item.tool || "").trim();
    if (!allowedTools.has(tool)) continue;
    const id = String(item.id || `t${tasks.length + 1}`).replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 16) || `t${tasks.length + 1}`;
    if (seen.has(id)) continue;
    const label = String(item.label || tool).trim().slice(0, 90);
    const deps = Array.isArray(item.deps)
      ? item.deps.map((d) => String(d)).filter((d) => seen.has(d)) // only earlier IDs allowed => guaranteed DAG (zero cycles!)
      : [];
    const base = { id, label, tool, deps };
    if (tool === "open_tab") {
      const url = typeof item.url === "string" && /^https?:\/\//i.test(item.url) ? item.url : "";
      if (!url) continue;
      base.url = url;
      base.resource = "tab-open";
    } else if (tool === "search") {
      const q = String(item.query || "").trim().slice(0, 200);
      if (!q) continue;
      const target = searchUrlFor(item.engine || defaultEngine, q);
      base.url = target.url;
      base.query = q;
      base.engine = target.label;
      base.newTab = item.newTab !== false;
      base.resource = "tab-open";
    } else if (tool === "memory_search") {
      base.query = String(item.query || "").trim().slice(0, 200);
      base.resource = "local";
    } else if (tool === "summarize_tab") {
      base.site = String(item.site || "").trim().slice(0, 60);
      base.resource = "llm";
    } else if (tool === "ask" || tool === "synthesize") {
      base.prompt = String(item.prompt || label).trim().slice(0, 1000);
      base.resource = "llm";
    } else {
      base.resource = "local";
    }
    seen.add(id);
    tasks.push(base);
  }
  if (tasks.length < 2) return { parallel: false, tasks: [] };
  return { parallel: true, tasks };
}

// Dependency-aware parallel scheduler: caps total concurrency and LLM concurrency separately (e.g., 1 LLM on Ollama, 3 on cloud).
export async function executeTaskDAG(tasks, runTask, { maxConcurrency = 3, maxLlmConcurrency = 1, abort = { aborted: false }, onUpdate = () => {} } = {}) {
  const states = new Map(tasks.map((t) => [t.id, "pending"]));
  const results = new Map();
  let activeTotal = 0;
  let activeLlm = 0;

  const isLlm = (t) => t.resource === "llm" || t.tool === "ask" || t.tool === "summarize_tab" || t.tool === "synthesize";
  const emit = () => onUpdate(tasks.map((t) => ({ id: t.id, label: t.label, status: states.get(t.id), result: results.get(t.id) })));

  return new Promise((resolve) => {
    const finishIfDone = () => {
      const done = tasks.every((t) => states.get(t.id) === "done" || states.get(t.id) === "error");
      if (done) {
        resolve(tasks.map((t) => ({ task: t, status: states.get(t.id), result: results.get(t.id) })));
        return true;
      }
      return false;
    };

    const pump = () => {
      if (abort.aborted) {
        for (const t of tasks) {
          if (states.get(t.id) === "pending") {
            states.set(t.id, "error");
            results.set(t.id, { ok: false, message: "Stopped." });
          }
        }
        if (activeTotal === 0) {
          emit();
          finishIfDone();
        }
        return;
      }

      if (finishIfDone()) return;

      for (const task of tasks) {
        if (activeTotal >= maxConcurrency) break;
        if (states.get(task.id) !== "pending") continue;
        const deps = Array.isArray(task.deps) ? task.deps : [];
        const ready = deps.every((d) => states.get(d) === "done" || states.get(d) === "error");
        if (!ready) continue;
        const needsLlm = isLlm(task);
        if (needsLlm && activeLlm >= maxLlmConcurrency) continue;

        states.set(task.id, "active");
        activeTotal++;
        if (needsLlm) activeLlm++;
        emit();

        Promise.resolve()
          .then(() => {
            const depOutputs = Object.fromEntries(deps.map((d) => [d, results.get(d)]));
            return runTask(task, depOutputs);
          })
          .then((res) => {
            states.set(task.id, res?.ok === false ? "error" : "done");
            results.set(task.id, res);
          })
          .catch((err) => {
            states.set(task.id, "error");
            results.set(task.id, { ok: false, message: String(err?.message || err) });
          })
          .finally(() => {
            activeTotal--;
            if (needsLlm) activeLlm--;
            emit();
            pump();
          });
      }
    };

    pump();
  });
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

// Detect natural follow-ups ("yes do it", "play it") or actionable requests that should pass through Kai's fast JSON intent router.
export function shouldUseIntentRouter(rawText, { hasHistory = false } = {}) {
  const cmd = normalizeLead(rawText);
  if (!cmd || cmd.startsWith("/") || cmd.length > 400) return false;
  if (/\bnotepad\b/i.test(cmd)) return false;
  if (/^(?:write|draft|compose|prepare|email)\b.*\b(?:e-?mail|gmail|g\s+mail)\b/i.test(cmd)) return false;

  // Follow-up confirmations referencing the previous turn ("yes do it", "play it", "go ahead")
  if (hasHistory && /^(?:yes(?:\s+(?:please|do\s+it|go\s+ahead|open\s+it|play\s+it|search\s+it|try\s+it|do\s+that|sure))?|yeah(?:\s+do\s+it)?|yep(?:\s+do\s+it)?|ok(?:ay)?\s+(?:do\s+it|go\s+ahead|play\s+it|open\s+it)|sure(?:\s+do\s+it)?|do\s+it|do\s+that|go\s+ahead|please\s+do|play\s+it|play\s+that|play\s+the\s+first\s+one|open\s+it|open\s+that|search\s+(?:for\s+)?it|try\s+it|find\s+it|start\s+it|that\s+one|first\s+one)$/i.test(cmd)) {
    return true;
  }

  // Exclude common idioms & non-browser conversational phrases so they skip router overhead!
  if (
    /^(?:open\s+(?:my|your|the)\s+(?:mind|eyes|heart|door)|close\s+(?:the\s+)?(?:door|deal|book|eyes|gap)|play\s+(?:chess|football|cricket|tennis|cards|safe|fair|along|around|dumb|dead|a\s+game|the\s+game)|go\s+back\s+to\s+(?:sleep|bed|work)|switch\s+(?:to\s+)?(?:dark|light)\s+mode)\b/i.test(cmd) ||
    /\b(?:shut\s*down|restart|reboot|lock|sleep)\s+(?:my\s+)?(?:pc|computer|laptop|windows|system)\b/i.test(cmd)
  ) {
    return false;
  }

  // Pure knowledge questions skip router overhead unless they reference the open page/screen
  if (
    (/^(?:what(?:'s|s|\s+is|\s+are)|who(?:'s|\s+is|\s+are)|why(?:\s+is|\s+does|\s+do|\s+are)|how(?:\s+does|\s+do|\s+is|\s+can\s+i)|when\s+(?:is|was|did)|where\s+is|define|explain|difference\s+between|tell\s+me\s+about|show\s+me\s+how|write\s+(?:a|an|me\s+a)\s+(?:poem|story|essay|code|script|function))\b/i.test(cmd) ||
    /^(?:find|calculate|compute|solve|evaluate)\s+(?:the\s+)?(?:derivative|integral|limit|value|area|volume|sum|product|mean|median|mode|probability|roots?|zeros?|answer|solution)\b/i.test(cmd)) &&
    !/\b(?:this\s+page|current\s+(?:page|tab)|my\s+screen|open\s+tab)\b/i.test(cmd)
  ) {
    return false;
  }

  return /\b(?:play|listen|song|songs|music|track|video|watch|open|close|shut|ditch|kill|switch|pull\s+up|bring\s+up|tab|tabs|window|search|find|look\s+up|click|press|scroll|pause|resume|mute|unmute|skip|next|reload|refresh|go\s+back|go\s+forward|youtube|yt|spotify|gmail|g\s+mail|inbox|mail|whatsapp|github|wikipedia|reddit|instagram|facebook|browser|brave|edge|google|bing|screen|summarize|this\s+page|current\s+page|read\s+(?:the|this)\s+page)\b/i.test(cmd);
}

export function buildRoutePrompt(rawText, { history = [], tabs = [], defaultEngine = "Brave", working = null, summary = "" } = {}) {
  const recent = history
    .slice(-12)
    .map((m) => `${m.role === "assistant" ? "Kai" : "User"}: ${String(m.content || "").slice(0, 500)}`)
    .join("\n");
  const ctx = formatWorkingContext(working, tabs);
  return [
    `Decide if the user's latest message is a browser/media/app action request (including follow-ups like "yes do it", "play it", "like this video", "play this video in 2x", "slower", "open that" that refer to the active video/tab or recent conversation), or just normal chat.`,
    ctx ? `Live workspace state:\n${ctx}` : "",
    summary ? `Earlier conversation summary:\n${summary.slice(0, 800)}` : "",
    recent ? `Recent conversation:\n${recent}` : "",
    `Default search engine: ${defaultEngine}`,
    `Latest user message: ${JSON.stringify(rawText)}`,
    `Available step tools (choose 1-4):`,
    `- {"tool":"youtube_play","query":"song or artist name","newTab":false}`,
    `- {"tool":"spotify_play","query":"song or artist name","newTab":false}`,
    `- {"tool":"browser_open","site":"gmail|youtube|google|...","url":"https://...","newTab":false}`,
    `- {"tool":"new_window","site":"gmail|youtube|...","url":"https://..."}`,
    `- {"tool":"close_site","site":"youtube|gmail|..."}`,
    `- {"tool":"close_current_tab"}`,
    `- {"tool":"close_all_tabs"}`,
    `- {"tool":"switch_site","site":"youtube|gmail|..."}`,
    `- {"tool":"media_site","site":"youtube|spotify","action":"play|pause|mute|unmute"}`,
    `- {"tool":"browser_media","action":"play|pause|toggle|mute|unmute|next|previous|fullscreen|exit_fullscreen|speed|speed_delta|seek|seek_delta|volume|volume_delta|restart|loop|captions|like|dislike|unlike","value":2}`,
    `- {"tool":"browser_scroll","action":"down|up|top|bottom"}`,
    `- {"tool":"browser_go","action":"back|forward|reload"}`,
    `- {"tool":"browser_click","text":"visible button/link text"}`,
    `- {"tool":"browser_type","text":"text to type"}`,
    `- {"tool":"browser_summarize"}`,
    `IMPORTANT: If a video/song is already open and the user asks to change speed (e.g. "2x", "faster", "slower"), skip/rewind, like/dislike, loop, restart, mute, or adjust volume, ALWAYS use "browser_media" on the current player — NEVER search YouTube for "this video in 2x"!`,
    `Return JSON ONLY with exact keys:`,
    `{"route":"actions"|"agent"|"chat","steps":[...]}`,
    `Use "actions" when you can map the request directly to the steps above. Use "agent" only for complex multi-step reading/browsing or screen tasks. Use "chat" for normal conversation or questions.`,
  ]
    .filter(Boolean)
    .join("\n");
}

export function parseRouterResult(raw, defaultEngine = "Brave") {
  const obj = parsePlannerJSON(raw);
  if (!obj || typeof obj.route !== "string") return { route: "chat", steps: [], goals: [] };
  if (obj.route === "agent") return { route: "agent", steps: [], goals: [] };
  if (obj.route !== "actions" || !Array.isArray(obj.steps) || !obj.steps.length) {
    return { route: "chat", steps: [], goals: [] };
  }
  const steps = [];
  for (const s of obj.steps.slice(0, 5)) {
    if (!s || typeof s !== "object") continue;
    const tool = String(s.tool || "");
    if (tool === "youtube_play" && s.query) {
      const q = cleanSongQuery(s.query);
      steps.push({
        kind: "youtube_play",
        query: q,
        newTab: Boolean(s.newTab),
        url: searchUrlFor("youtube", q).url,
        goal: `Play "${q}" on YouTube`,
      });
    } else if (tool === "spotify_play" && s.query) {
      const q = cleanSongQuery(s.query);
      steps.push({
        kind: "spotify_play",
        query: q,
        newTab: Boolean(s.newTab),
        url: searchUrlFor("spotify", q).url,
        goal: `Play "${q}" on Spotify`,
      });
    } else if (tool === "browser_open" || tool === "new_window") {
      const resolved = s.site ? lookupSite(s.site) : null;
      const explicit = typeof s.url === "string" && /^https?:\/\//i.test(s.url) ? s.url : "";
      const rawUrl = explicit || resolved?.url || (s.site ? normalizeWebInput(s.site, defaultEngine) : "");
      if (!rawUrl || !/^https?:\/\//i.test(rawUrl)) continue;
      let label = !explicit ? resolved?.label : "";
      if (!label) {
        try { label = new URL(rawUrl).hostname; } catch { label = "page"; }
      }
      if (tool === "new_window") {
        steps.push({ kind: "new_window", url: rawUrl, label, goal: `Open ${label} in a new Kai browser window` });
      } else {
        steps.push({ kind: "browser_open", url: rawUrl, label, newTab: Boolean(s.newTab), match: explicit ? "" : resolved?.match || "", goal: s.newTab ? `Open ${label} in a new tab` : `Open ${label} in Kai Browser` });
      }
    } else if (tool === "close_site" && s.site) {
      const resolved = lookupSite(s.site);
      steps.push({
        kind: "close_site",
        site: resolved?.label || String(s.site).slice(0, 40),
        match: resolved?.match || String(s.site).toLowerCase().slice(0, 40),
        goal: `Close ${resolved?.label || s.site}`,
      });
    } else if (tool === "close_current_tab") {
      steps.push({ kind: "close_current_tab", goal: "Close current browser tab" });
    } else if (tool === "close_all_tabs") {
      steps.push({ kind: "close_all_tabs", goal: "Close all browser tabs" });
    } else if (tool === "switch_site" && s.site) {
      const resolved = lookupSite(s.site);
      if (resolved) steps.push({ kind: "switch_site", site: resolved.label, url: resolved.url, match: resolved.match, goal: `Switch to ${resolved.label}` });
    } else if (tool === "media_site" && s.site && ["play", "pause", "mute", "unmute"].includes(String(s.action))) {
      const resolved = lookupSite(s.site);
      if (resolved) steps.push({ kind: "media_site", action: String(s.action), site: resolved.label, match: resolved.match, goal: `${String(s.action)} ${resolved.label}` });
    } else if (
      tool === "browser_media" &&
      [
        "play", "pause", "toggle", "mute", "unmute", "next", "previous", "prev",
        "fullscreen", "exit_fullscreen", "speed", "speed_delta", "seek",
        "seek_delta", "volume", "volume_delta", "restart", "loop", "captions",
        "like", "dislike", "unlike",
      ].includes(String(s.action))
    ) {
      const action = String(s.action) === "prev" ? "previous" : String(s.action);
      const val = typeof s.value === "number" && Number.isFinite(s.value) ? s.value : typeof s.value === "boolean" ? s.value : undefined;
      steps.push({
        kind: "browser_media",
        action,
        ...(val !== undefined ? { value: val } : {}),
        goal: action === "speed" && val !== undefined ? `Set playback speed to ${val}×` : `Control media (${action})`,
      });
    } else if (tool === "browser_scroll" && ["down", "up", "top", "bottom"].includes(String(s.action))) {
      steps.push({ kind: "browser_scroll", dir: String(s.action), goal: `Scroll ${s.action}` });
    } else if (tool === "browser_go" && ["back", "forward", "reload"].includes(String(s.action))) {
      steps.push({ kind: "browser_go", action: String(s.action), goal: `Browser ${s.action}` });
    } else if (tool === "browser_click" && s.text) {
      steps.push({ kind: "browser_click", text: String(s.text).slice(0, 80), goal: `Click "${String(s.text).slice(0, 60)}"` });
    } else if (tool === "browser_type" && s.text) {
      steps.push({ kind: "browser_type", text: String(s.text).slice(0, 200), goal: "Type text in Kai Browser" });
    } else if (tool === "browser_summarize") {
      steps.push({ kind: "browser_summarize", goal: "Summarize current page" });
    }
  }
  if (!steps.length) return { route: "chat", steps: [], goals: [] };
  return { route: "actions", steps, goals: steps.map((st) => st.goal) };
}

export function buildPlanPrompt(goal, { browserOpen, browserUrl, defaultEngine, tabs = [], history = [], working = null, summary = "" }) {
  const openTabs = tabs.length
    ? tabs.map((t) => `"${t.title || t.url}" (${t.url})`).join(", ")
    : "none";
  const recent = history
    .slice(-8)
    .map((m) => `${m.role === "assistant" ? "Kai" : "User"}: ${String(m.content || "").slice(0, 280)}`)
    .join("\n");
  const ctx = formatWorkingContext(working, tabs);
  return [
    `Break this user task into 2-5 short concrete goals and choose mode.`,
    ctx ? `Live workspace state:\n${ctx}` : "",
    summary ? `Earlier conversation summary:\n${summary.slice(0, 500)}` : "",
    recent ? `Recent conversation:\n${recent}` : "",
    `User task: ${JSON.stringify(goal)}`,
    `Context: in-app browser is ${browserOpen ? "open at " + browserUrl : "closed"}; open tabs: ${openTabs}; default search engine is ${defaultEngine}.`,
    `Prefer mode "browser" for ANY web, YouTube, Gmail, tab, window, music, search, reading, or site task. Use "screen" ONLY if the task requires looking at or controlling an external desktop app outside the browser. Use "chat" if it is just a question or general info request.`,
    `Return JSON ONLY with exact keys (goals MUST be an array of plain strings, NOT objects):`,
    `{"mode":"browser"|"screen"|"chat","goals":["Open Wikipedia","Search for Mars","Summarize article"],"startUrl":"https://... or empty string"}`,
  ]
    .filter(Boolean)
    .join("\n");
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
    `{"tool":"search","engine":"brave"|"bing"|"google"|"youtube"|"spotify"|"wikipedia","query":"...","doneGoal":0,"note":"..."}`,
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
    `{"tool":"open_app","name":"brave|chrome|edge|firefox|vs code|calculator|notepad|terminal|spotify|explorer|discord","doneGoal":0,"note":"..."}`,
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
