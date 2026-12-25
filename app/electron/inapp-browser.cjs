// Trusted DOM, media, navigation, and screenshot controller for Kai's sandboxed <webview>.
// All dynamic values cross into the guest page via JSON.stringify; no arbitrary code strings are accepted.
const { webTarget } = require("./policy.cjs");

const SENSITIVE_ACTION = /\b(?:pay(?:ment)?|checkout|buy\s+now|place\s+order|purchase|transfer|send\s+money|delete\s+(?:account|forever|permanently)|close\s+account|deactivate)\b/i;

function createInAppBrowser() {
  const views = new Map();
  let activeId = null;

  function setWebview(wc) {
    if (!wc || wc.isDestroyed()) return;
    views.set(wc.id, wc);
    if (activeId === null || !views.has(activeId)) activeId = wc.id;
    wc.once("destroyed", () => {
      views.delete(wc.id);
      if (activeId === wc.id) {
        const remaining = [...views.keys()];
        activeId = remaining.length ? remaining[remaining.length - 1] : null;
      }
    });
  }

  function setActive(wcId) {
    const id = Number(wcId);
    if (views.has(id) && !views.get(id).isDestroyed()) {
      activeId = id;
      return true;
    }
    return false;
  }

  function getWebview(wcId) {
    if (wcId !== undefined && wcId !== null) {
      const target = views.get(Number(wcId));
      if (target && !target.isDestroyed()) return target;
    }
    if (activeId !== null) {
      const current = views.get(activeId);
      if (current && !current.isDestroyed()) return current;
    }
    for (const [id, wc] of views) {
      if (!wc.isDestroyed()) {
        activeId = id;
        return wc;
      }
      views.delete(id);
    }
    throw Error("Open Kai's built-in browser first.");
  }

  function safeExec(wc, script, userGesture = true) {
    return wc.executeJavaScript(script, userGesture);
  }

  function wait(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  async function waitForLoad(wc, timeoutMs = 8000) {
    if (!wc.isLoadingMainFrame()) return;
    await new Promise((resolve) => {
      const done = () => {
        clearTimeout(timer);
        wc.removeListener("did-stop-loading", done);
        wc.removeListener("did-fail-load", done);
        wc.removeListener("destroyed", done);
        resolve();
      };
      const timer = setTimeout(done, timeoutMs);
      wc.once("did-stop-loading", done);
      wc.once("did-fail-load", done);
      wc.once("destroyed", done);
    });
  }

  async function readPage(wc) {
    return safeExec(
      wc,
      `(() => {
        const clean = (s, n = 120) => String(s || "").replace(/\\s+/g, " ").trim().slice(0, n);
        const visible = (el) => {
          const r = el.getBoundingClientRect();
          if (r.width < 4 || r.height < 4) return false;
          const st = getComputedStyle(el);
          return st.visibility !== "hidden" && st.display !== "none" && Number(st.opacity) !== 0;
        };
        document.querySelectorAll("[data-kai-idx]").forEach((el) => el.removeAttribute("data-kai-idx"));
        const elements = [];
        const candidates = document.querySelectorAll("a[href], button, [role='button'], input:not([type='hidden']), textarea, select");
        let idx = 1;
        for (const el of candidates) {
          if (elements.length >= 30) break;
          if (!visible(el)) continue;
          const tag = el.tagName.toLowerCase();
          const label = clean(
            el.getAttribute("aria-label") ||
              el.innerText ||
              el.value ||
              el.getAttribute("title") ||
              el.getAttribute("placeholder") ||
              ""
          );
          if (!label && tag !== "input" && tag !== "textarea") continue;
          el.setAttribute("data-kai-idx", String(idx));
          elements.push({
            index: idx,
            tag,
            type: el.getAttribute("type") || "",
            text: label,
            placeholder: clean(el.getAttribute("placeholder") || "", 60),
            href: tag === "a" ? clean(el.href, 180) : ""
          });
          idx++;
        }
        const videos = [];
        if (location.hostname.includes("youtube.com")) {
          const nodes = document.querySelectorAll("ytd-video-renderer a#video-title, a#video-title-link, a[href*='/watch?v=']");
          const seen = new Set();
          for (const a of nodes) {
            if (videos.length >= 8) break;
            if (!a.href || !a.href.includes("/watch?v=")) continue;
            const title = clean(a.getAttribute("title") || a.innerText || "", 120);
            if (!title || seen.has(a.href)) continue;
            seen.add(a.href);
            videos.push({ title, href: a.href });
          }
        }
        const bodyText = clean(document.body?.innerText || "", 2600);
        const mediaEl = document.querySelector("video, audio");
        const captcha = /verify you are human|i'm not a robot|unusual traffic|recaptcha|hcaptcha|cloudflare/i.test(
          document.title + " " + bodyText.slice(0, 800)
        ) || Boolean(document.querySelector("iframe[src*='recaptcha'], iframe[src*='hcaptcha'], iframe[src*='turnstile']"));
        return {
          url: location.href,
          title: clean(document.title, 140),
          text: bodyText,
          elements,
          videos,
          captcha,
          hasMedia: Boolean(mediaEl),
          playing: Boolean(mediaEl && !mediaEl.paused && !mediaEl.ended)
        };
      })()`,
      false,
    );
  }

  async function youtubePickAndPlay(wc, query = "") {
    const q = String(query || "").trim();
    const expectedSearch = "https://www.youtube.com/results?search_query=" + encodeURIComponent(q);
    if (q) {
      let currentQuery = "";
      try {
        const cur = new URL(wc.getURL());
        if (cur.hostname.includes("youtube.com") && cur.pathname === "/results") {
          currentQuery = (cur.searchParams.get("search_query") || "").trim().toLowerCase();
        }
      } catch {}
      if (currentQuery !== q.toLowerCase()) {
        await wc.loadURL(expectedSearch);
        await waitForLoad(wc, 9000);
      }
    }
    const deadline = Date.now() + 7000;
    let picked = null;
    const words = q
      .toLowerCase()
      .split(/\s+/)
      .filter((w) => w.length > 1 && !["song", "songs", "music", "video", "videos", "any", "the", "a", "an", "by", "play", "on", "yt", "youtube"].includes(w));
    while (Date.now() < deadline) {
      if (wc.isDestroyed()) throw Error("Built-in browser closed.");
      const result = await safeExec(
        wc,
        `((words) => {
          const text = (document.body?.innerText || "").slice(0, 1000);
          if (/unusual traffic|verify you are human|recaptcha/i.test(document.title + " " + text)) {
            return { captcha: true };
          }
          const links = Array.from(document.querySelectorAll("ytd-video-renderer a#video-title, a#video-title-link"));
          const fallback = links.length ? links : Array.from(document.querySelectorAll("a[href*='/watch?v=']"));
          const seen = new Set();
          const items = [];
          for (const a of fallback) {
            const href = a.href || "";
            if (!href.includes("/watch?v=") || href.includes("/shorts/") || seen.has(href)) continue;
            const title = String(a.getAttribute("title") || a.innerText || "").replace(/\\s+/g, " ").trim();
            if (!title || title.length < 3) continue;
            seen.add(href);
            const lower = title.toLowerCase();
            let score = 0;
            for (const w of words) if (lower.includes(w)) score += 3;
            if (/official|audio|music video|lyric/i.test(lower)) score += 1;
            items.push({ title, href, score });
            if (items.length >= 12) break;
          }
          if (!items.length) return null;
          items.sort((a, b) => b.score - a.score);
          return { pick: items[0], count: items.length };
        })(${JSON.stringify(words)})`,
        false,
      );
      if (result?.captcha) {
        return { ok: false, captcha: true, url: wc.getURL(), reason: "YouTube asked for verification. Complete it in the browser panel." };
      }
      if (result?.pick) {
        picked = result.pick;
        break;
      }
      await wait(250);
    }
    if (!picked) {
      return { ok: false, url: wc.getURL(), reason: "No YouTube video results loaded yet." };
    }
    const targetUrl = webTarget(picked.href);
    await wc.loadURL(targetUrl);
    await waitForLoad(wc, 9000);
    let playing = false;
    const playDeadline = Date.now() + 4500;
    while (Date.now() < playDeadline) {
      if (wc.isDestroyed()) break;
      const state = await safeExec(
        wc,
        `(() => {
          const skip = document.querySelector(".ytp-skip-ad-button, .ytp-ad-skip-button");
          if (skip) skip.click();
          const v = document.querySelector("video");
          if (!v) return { found: false, playing: false };
          v.muted = false;
          if (v.paused) {
            const p = v.play();
            if (p && typeof p.catch === "function") p.catch(() => {});
          }
          const btn = document.querySelector(".ytp-play-button");
          return { found: true, playing: !v.paused && !v.ended, hasPlayBtn: Boolean(btn), title: document.title };
        })()`,
        true,
      );
      if (state?.playing) {
        playing = true;
        break;
      }
      await wait(300);
    }
    return {
      ok: true,
      title: picked.title,
      url: wc.getURL() || targetUrl,
      playing,
    };
  }

  async function spotifyPickAndPlay(wc, query = "") {
    const q = String(query || "").trim();
    if (q) {
      const url = "https://open.spotify.com/search/" + encodeURIComponent(q);
      await wc.loadURL(url);
      await waitForLoad(wc, 9000);
    }
    const deadline = Date.now() + 5000;
    while (Date.now() < deadline) {
      if (wc.isDestroyed()) throw Error("Built-in browser closed.");
      const res = await safeExec(
        wc,
        `(() => {
          const loginBtn = document.querySelector("button[data-testid='login-button']");
          const playBtn = document.querySelector("button[data-testid='play-button'], [data-testid='top-result-card'] button[aria-label^='Play']");
          if (playBtn) {
            playBtn.click();
            const title = document.querySelector("[data-testid='top-result-card'] a, a[data-testid='internal-track-link']")?.innerText || document.title;
            return { ok: true, clicked: true, title: String(title).trim().slice(0, 120), needsLogin: Boolean(loginBtn) };
          }
          return null;
        })()`,
        true,
      );
      if (res) return { ...res, url: wc.getURL() };
      await wait(300);
    }
    return {
      ok: true,
      clicked: false,
      needsLogin: true,
      url: wc.getURL(),
      title: wc.getTitle(),
      reason: "Opened Spotify search results. Sign in and press Play in the browser panel if required.",
    };
  }

  async function clickTarget(wc, { index, text }) {
    const res = await safeExec(
      wc,
      `((index, text) => {
        const clean = (s) => String(s || "").replace(/\\s+/g, " ").trim();
        let el = null;
        if (index) {
          el = document.querySelector("[data-kai-idx='" + String(Number(index)) + "']");
        } else if (text) {
          const q = clean(text).toLowerCase();
          const all = Array.from(document.querySelectorAll("a[href], button, [role='button'], input[type='submit'], [aria-label]"));
          let best = null, bestScore = 0;
          for (const node of all) {
            const r = node.getBoundingClientRect();
            if (r.width < 4 || r.height < 4) continue;
            const st = getComputedStyle(node);
            if (st.visibility === "hidden" || st.display === "none") continue;
            const label = clean(node.getAttribute("aria-label") || node.innerText || node.value || node.getAttribute("title") || "").toLowerCase();
            if (!label) continue;
            let score = 0;
            if (label === q) score = 100;
            else if (label.startsWith(q)) score = 70;
            else if (label.includes(q)) score = 40;
            if (score > bestScore) { bestScore = score; best = node; }
          }
          el = best;
        }
        if (!el) return { ok: false, reason: "Matching element not found on this page." };
        const label = clean(el.getAttribute("aria-label") || el.innerText || el.value || el.getAttribute("title") || el.tagName);
        if (${SENSITIVE_ACTION.toString()}.test(label)) {
          return { ok: false, sensitive: true, label };
        }
        el.scrollIntoView({ block: "center", behavior: "instant" });
        el.click();
        return { ok: true, label: label.slice(0, 120), url: location.href };
      })(${JSON.stringify(index || 0)}, ${JSON.stringify(String(text || ""))})`,
      true,
    );
    return res;
  }

  async function typeText(wc, { text, target = "", submit = true }) {
    return safeExec(
      wc,
      `((text, target, submit) => {
        const clean = (s) => String(s || "").replace(/\\s+/g, " ").trim().toLowerCase();
        const visible = (el) => {
          const r = el.getBoundingClientRect();
          if (r.width < 20 || r.height < 12) return false;
          const st = getComputedStyle(el);
          return st.visibility !== "hidden" && st.display !== "none";
        };
        const fields = Array.from(document.querySelectorAll("input, textarea")).filter((el) => {
          const type = (el.type || "text").toLowerCase();
          return !["hidden", "checkbox", "radio", "submit", "button", "file"].includes(type) && visible(el);
        });
        let el = null;
        if (target) {
          const q = clean(target);
          el = fields.find((f) =>
            clean(f.getAttribute("aria-label")).includes(q) ||
            clean(f.getAttribute("placeholder")).includes(q) ||
            clean(f.getAttribute("name")).includes(q)
          );
        }
        if (!el) {
          el = fields.find((f) => f.type === "search" || /search|query/i.test(f.name + " " + (f.getAttribute("aria-label") || "") + " " + (f.placeholder || ""))) ||
               (document.activeElement && fields.includes(document.activeElement) ? document.activeElement : fields[0]);
        }
        if (!el) return { ok: false, reason: "No text box found on this page." };
        if ((el.type || "").toLowerCase() === "password") {
          return { ok: false, blocked: "password", reason: "Enter passwords directly in the browser panel." };
        }
        el.focus();
        const proto = el.tagName === "TEXTAREA" ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
        const setter = Object.getOwnPropertyDescriptor(proto, "value")?.set;
        if (setter) setter.call(el, text);
        else el.value = text;
        el.dispatchEvent(new Event("input", { bubbles: true }));
        el.dispatchEvent(new Event("change", { bubbles: true }));
        if (submit) {
          const form = el.closest("form");
          if (form && typeof form.requestSubmit === "function") form.requestSubmit();
          else if (form) form.submit();
          else {
            el.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", code: "Enter", keyCode: 13, which: 13, bubbles: true }));
            el.dispatchEvent(new KeyboardEvent("keyup", { key: "Enter", code: "Enter", keyCode: 13, which: 13, bubbles: true }));
          }
        }
        return { ok: true, submitted: Boolean(submit), label: el.getAttribute("aria-label") || el.placeholder || el.name || "input" };
      })(${JSON.stringify(String(text || "").slice(0, 500))}, ${JSON.stringify(String(target || "").slice(0, 80))}, ${JSON.stringify(Boolean(submit))})`,
      true,
    );
  }

  async function runMedia(wc, action) {
    return safeExec(
      wc,
      `((action) => {
        if (action === "next") {
          const next = document.querySelector(".ytp-next-button, [data-testid='control-button-skip-forward']");
          if (next) { next.click(); return { ok: true, action: "next" }; }
        }
        if (action === "fullscreen") {
          const fs = document.querySelector(".ytp-fullscreen-button");
          if (fs) { fs.click(); return { ok: true, action: "fullscreen" }; }
        }
        const m = document.querySelector("video, audio");
        if (!m) return { ok: false, reason: "No audio or video player found on this page." };
        if (action === "play") { m.muted = false; m.play().catch(() => {}); }
        else if (action === "pause") m.pause();
        else if (action === "toggle") { if (m.paused) m.play().catch(() => {}); else m.pause(); }
        else if (action === "mute") m.muted = true;
        else if (action === "unmute") m.muted = false;
        return { ok: true, paused: m.paused, muted: m.muted, title: document.title };
      })(${JSON.stringify(String(action || "toggle"))})`,
      true,
    );
  }

  async function scroll(wc, dir) {
    return safeExec(
      wc,
      `((dir) => {
        if (dir === "top") window.scrollTo({ top: 0, behavior: "smooth" });
        else if (dir === "bottom") window.scrollTo({ top: document.body.scrollHeight, behavior: "smooth" });
        else window.scrollBy({ top: (dir === "up" ? -1 : 1) * Math.round(window.innerHeight * 0.78), behavior: "smooth" });
        return { ok: true, dir };
      })(${JSON.stringify(String(dir || "down"))})`,
      true,
    );
  }

  async function capture(wc) {
    const img = await wc.capturePage();
    if (img.isEmpty()) throw Error("Browser page screenshot unavailable.");
    const size = img.getSize();
    const target = size.width > 1024 ? img.resize({ width: 1024 }) : img;
    return target.toJPEG(72).toString("base64");
  }

  async function handle(args = {}) {
    const op = args.op;
    if (op === "activate") {
      return { ok: setActive(args.wcId) };
    }
    if (op === "list") {
      return [...views.values()]
        .filter((w) => !w.isDestroyed())
        .map((w) => ({ id: w.id, url: w.getURL(), title: w.getTitle() }));
    }
    const wc = getWebview(args.wcId);
    switch (op) {
      case "go": {
        if (args.action === "back") {
          if (wc.navigationHistory?.canGoBack?.() || wc.canGoBack()) wc.goBack();
          return { ok: true, url: wc.getURL() };
        }
        if (args.action === "forward") {
          if (wc.navigationHistory?.canGoForward?.() || wc.canGoForward()) wc.goForward();
          return { ok: true, url: wc.getURL() };
        }
        if (args.action === "reload") {
          wc.reload();
          return { ok: true, url: wc.getURL() };
        }
        if (args.action === "stop") {
          wc.stop();
          return { ok: true, url: wc.getURL() };
        }
        if (args.action === "navigate") {
          const url = webTarget(args.url);
          await wc.loadURL(url);
          await waitForLoad(wc, 8000);
          return { ok: true, url: wc.getURL(), title: wc.getTitle() };
        }
        throw Error("Unsupported browser navigation action.");
      }
      case "read_page":
        await waitForLoad(wc, 6000);
        return readPage(wc);
      case "youtube_play":
        return youtubePickAndPlay(wc, args.query);
      case "spotify_play":
        return spotifyPickAndPlay(wc, args.query);
      case "click_index":
      case "click_text":
        return clickTarget(wc, { index: op === "click_index" ? args.index : 0, text: op === "click_text" ? args.text : "" });
      case "type_text":
        return typeText(wc, { text: args.text, target: args.target, submit: args.submit !== false });
      case "media":
        return runMedia(wc, args.action);
      case "scroll":
        return scroll(wc, args.dir);
      case "screenshot":
        return capture(wc);
      default:
        throw Error("Unsupported in-app browser command.");
    }
  }

  return { setWebview, setActive, handle };
}

module.exports = { createInAppBrowser };
