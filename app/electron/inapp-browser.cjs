// Trusted DOM, media, navigation, and screenshot controller for Kai's sandboxed <webview>.
// All dynamic values cross into the guest page via JSON.stringify; no arbitrary code strings are accepted.
const { webTarget } = require("./policy.cjs");

const SENSITIVE_ACTION = /\b(?:pay(?:ment)?|checkout|buy\s+now|place\s+order|purchase|transfer|send\s+money|delete\s+(?:account|forever|permanently)|close\s+account|deactivate)\b/i;
const AUTOMATION_WORLD_ID = 1001;

// This function runs in the guest's isolated world. Field content is never used as page text or a label.
function pageTextReader() {
  const fields = "input, textarea, select, option, datalist, output, [contenteditable]:not([contenteditable='false' i]), [role='textbox'], [role='searchbox'], [role='combobox'], [role='spinbutton']";
  const skipText = fields + ", script, style, template, noscript";
  const clean = (value, limit) => String(value || "").replace(/\s+/g, " ").trim().slice(0, limit);
  function text(element, limit) {
    if (!element || element.isContentEditable || element.closest(skipText)) return "";
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
      acceptNode(node) {
        if (node.nodeType === Node.TEXT_NODE) return NodeFilter.FILTER_ACCEPT;
        if (node.matches(skipText)) return NodeFilter.FILTER_REJECT;
        const style = getComputedStyle(node);
        if (style.display === "none" || style.visibility === "hidden" || style.visibility === "collapse") return NodeFilter.FILTER_REJECT;
        return NodeFilter.FILTER_SKIP;
      },
    });
    const parts = [];
    let length = 0;
    for (let node = walker.nextNode(); node && length < limit; node = walker.nextNode()) {
      const part = clean(node.data, limit - length);
      if (part) {
        parts.push(part);
        length += part.length + 1;
      }
    }
    return parts.join(" ");
  }
  function label(element, limit = 120) {
    return clean(element.getAttribute("aria-label"), limit) || text(element, limit) ||
      clean(element.getAttribute("title"), limit) || clean(element.getAttribute("placeholder"), limit);
  }
  return { text, label };
}

function createInAppBrowser({ requireInternet = () => {} } = {}) {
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
    if (wcId !== undefined && wcId !== null && wcId !== "") {
      const target = views.get(Number(wcId));
      if (target && !target.isDestroyed()) return target;
      throw Error("That Kai browser tab is no longer available.");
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

  async function safeExec(wc, script, userGesture = true) {
    requireInternet();
    const result = typeof wc.executeJavaScriptInIsolatedWorld === "function"
      ? await wc.executeJavaScriptInIsolatedWorld(AUTOMATION_WORLD_ID, [{ code: script }], userGesture)
      : await wc.executeJavaScript(script, userGesture);
    requireInternet();
    return result;
  }

  function wait(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  async function safeLoadURL(wc, url) {
    requireInternet();
    const target = webTarget(url);
    try {
      await wc.loadURL(target);
    } catch (err) {
      if (!/ERR_ABORTED|\(-3\)/i.test(String(err?.message || ""))) throw err;
    }
    requireInternet();
  }

  function normalizeYouTubeWatchUrl(rawHref) {
    const safe = webTarget(rawHref);
    try {
      const u = new URL(safe);
      if (u.hostname.includes("youtube.com") && u.pathname === "/watch") {
        const vid = u.searchParams.get("v");
        if (vid && /^[A-Za-z0-9_-]{6,20}$/.test(vid)) {
          return "https://www.youtube.com/watch?v=" + encodeURIComponent(vid);
        }
      }
    } catch {}
    return safe;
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
        const pageText = (${pageTextReader.toString()})();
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
          const label = pageText.label(el);
          if (!label && !["input", "textarea", "select"].includes(tag)) continue;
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
            const title = pageText.label(a);
            if (!title || seen.has(a.href)) continue;
            seen.add(a.href);
            videos.push({ title, href: a.href });
          }
        }
        const bodyText = pageText.text(document.body, 2600);
        const mediaEl = document.querySelector("video, audio");
        const isYouTube = location.hostname.includes("youtube.com");
        const videoTitle = isYouTube
          ? clean((pageText.text(document.querySelector("h1.ytd-watch-metadata, yt-formatted-string.ytd-watch-metadata"), 150) || document.title).replace(/\\s*-\\s*YouTube$/i, ""), 140)
          : clean(document.title, 140);
        let liked = null;
        if (isYouTube) {
          const likeBtn = document.querySelector("like-button-view-model button, ytd-segmented-like-dislike-button-renderer button[aria-label*='like' i], button[aria-label*='like this video' i]");
          if (likeBtn) {
            const pressed = likeBtn.getAttribute("aria-pressed");
            if (pressed === "true" || pressed === "false") liked = pressed === "true";
          }
        }
        const subBtn = isYouTube ? document.querySelector(".ytp-subtitles-button") : null;
        const captionsOn = subBtn ? subBtn.getAttribute("aria-pressed") === "true" : null;
        const ytErrEl = document.querySelector(".ytp-error-content-wrap-reason, .ytp-error");
        let siteError = pageText.text(ytErrEl, 220);
        if (!siteError && mediaEl?.error) {
          siteError = clean(mediaEl.error.message || ("Media playback error code " + mediaEl.error.code), 200);
        }
        if (!siteError && /something went wrong\.?\s*refresh or try again|this video is unavailable|an error occurred\.?\s*please try again/i.test(bodyText.slice(0, 1800))) {
          siteError = clean((bodyText.match(/(?:something went wrong[^.]{0,80}\.|this video is unavailable[^.]{0,60}|an error occurred[^.]{0,80})/i) || [""])[0], 220);
        }
        const captcha = /verify you are human|i'm not a robot|unusual traffic|recaptcha|hcaptcha|cloudflare/i.test(
          document.title + " " + bodyText.slice(0, 800)
        ) || Boolean(document.querySelector("iframe[src*='recaptcha'], iframe[src*='hcaptcha'], iframe[src*='turnstile']"));
        return {
          url: location.href,
          title: clean(document.title, 140),
          videoTitle,
          text: bodyText,
          elements,
          videos,
          captcha,
          siteError,
          hasMedia: Boolean(mediaEl),
          playing: Boolean(mediaEl && !mediaEl.paused && !mediaEl.ended),
          paused: Boolean(mediaEl && mediaEl.paused),
          muted: Boolean(mediaEl && mediaEl.muted),
          volume: mediaEl ? Math.round((mediaEl.volume ?? 1) * 100) : null,
          playbackRate: mediaEl ? Number((mediaEl.playbackRate || 1).toFixed(2)) : null,
          currentTime: mediaEl && Number.isFinite(mediaEl.currentTime) ? Math.floor(mediaEl.currentTime) : null,
          duration: mediaEl && Number.isFinite(mediaEl.duration) ? Math.floor(mediaEl.duration) : null,
          liked,
          captionsOn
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
        await safeLoadURL(wc, expectedSearch);
        await waitForLoad(wc, 9000);
      }
    }
    const deadline = Date.now() + 7500;
    let candidates = [];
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
          let rank = 0;
          for (const a of fallback) {
            const rawHref = a.href || "";
            if (!rawHref.includes("/watch?v=") || rawHref.includes("/shorts/")) continue;
            let vid = "";
            try { vid = new URL(rawHref).searchParams.get("v") || ""; } catch {}
            const key = vid || rawHref;
            if (seen.has(key)) continue;
            const title = String(a.getAttribute("title") || a.innerText || "").replace(/\\s+/g, " ").trim();
            if (!title || title.length < 3) continue;
            seen.add(key);
            const lower = title.toLowerCase();
            const renderer = a.closest("ytd-video-renderer");
            const channelText = String(renderer?.querySelector("ytd-channel-name, #channel-name")?.innerText || "").replace(/\\s+/g, " ").trim();
            const verified = Boolean(renderer?.querySelector("ytd-badge-supported-renderer .badge-style-type-verified, ytd-badge-supported-renderer .badge-style-type-verified-artist"));
            let score = Math.max(0, 4 - rank * 0.5);
            for (const w of words) if (lower.includes(w) || channelText.toLowerCase().includes(w)) score += 3;
            if (verified) score += 2.5;
            if (/music video|official audio|official video/i.test(lower)) score += 0.8;
            if (/^mix\s*[-–]/i.test(title) || /start_radio=1/i.test(rawHref)) score -= 8;
            if (/@[a-z0-9_.]+/i.test(title) || (title.match(/#/g) || []).length >= 1) score -= 2.5;
            items.push({ title, href: rawHref, score });
            rank++;
            if (items.length >= 12) break;
          }
          if (!items.length) return null;
          items.sort((a, b) => b.score - a.score);
          return { pick: items[0], candidates: items.slice(0, 5), count: items.length };
        })(${JSON.stringify(words)})`,
        false,
      );
      if (result?.captcha) {
        return { ok: false, captcha: true, url: wc.getURL(), reason: "YouTube asked for verification. Complete it in the browser panel." };
      }
      if (result?.candidates?.length) {
        candidates = result.candidates;
        break;
      }
      if (result?.pick) {
        candidates = [result.pick];
        break;
      }
      await wait(250);
    }
    if (!candidates.length) {
      return { ok: false, url: wc.getURL(), reason: "No YouTube video results loaded yet." };
    }

    let lastError = "";
    let lastTitle = candidates[0].title;
    let lastUrl = normalizeYouTubeWatchUrl(candidates[0].href);

    for (const picked of candidates) {
      if (wc.isDestroyed()) throw Error("Built-in browser closed.");
      const targetUrl = normalizeYouTubeWatchUrl(picked.href);
      lastTitle = picked.title;
      lastUrl = targetUrl;

      let playedOk = false;
      for (let attempt = 0; attempt < 2; attempt++) {
        await safeLoadURL(wc, targetUrl);
        await waitForLoad(wc, 9000);
        const playDeadline = Date.now() + 5500;
        let sawError = "";
        let playSince = 0;
        let playAttempted = false;
        while (Date.now() < playDeadline) {
          if (wc.isDestroyed()) break;
          const state = await safeExec(
            wc,
            `((shouldTryPlay) => {
              const clean = (s) => String(s || "").replace(/\\s+/g, " ").trim();
              const skip = document.querySelector(".ytp-skip-ad-button, .ytp-ad-skip-button");
              if (skip) skip.click();
              const errEl = document.querySelector(".ytp-error-content-wrap-reason, .ytp-error");
              const errText = errEl ? clean(errEl.innerText) : "";
              const bodyErr = !errText ? clean(((document.body?.innerText || "").slice(0, 1400).match(/something went wrong\\.?\\s*refresh or try again(?: later)?|this video is unavailable|playback error/i) || [""])[0]) : "";
              const v = document.querySelector("video");
              if (errText || bodyErr || v?.error) {
                return { found: Boolean(v), playing: false, error: errText || bodyErr || v?.error?.message || "YouTube player error." };
              }
              if (!v) return { found: false, playing: false, error: "" };
              v.muted = false;
              if (v.paused && shouldTryPlay) {
                const p = v.play();
                if (p && typeof p.catch === "function") {
                  p.catch(() => {
                    const bigBtn = document.querySelector(".ytp-large-play-button");
                    if (bigBtn) bigBtn.click();
                  });
                }
              }
              const ready = !v.paused && !v.ended && (v.readyState === undefined || v.readyState >= 2);
              return { found: true, playing: ready, error: "", title: document.title };
            })(${JSON.stringify(!playAttempted)})`,
            true,
          );
          playAttempted = true;
          if (state?.error) {
            sawError = state.error;
            break;
          }
          if (state?.playing) {
            if (!playSince) playSince = Date.now();
            // Confirm playback stays healthy briefly instead of reporting success right before a player error
            if (state.title === undefined || Date.now() - playSince >= 1100) {
              playedOk = true;
              break;
            }
          } else {
            playSince = 0;
            playAttempted = false;
          }
          await wait(300);
        }
        if (playedOk) {
          return {
            ok: true,
            title: picked.title,
            url: wc.getURL() || targetUrl,
            playing: true,
          };
        }
        if (sawError) {
          lastError = sawError;
          if (attempt === 0) continue; // reload once before trying next video
        } else {
          // Video loaded cleanly with no error but autoplay stayed paused
          return {
            ok: true,
            title: picked.title,
            url: wc.getURL() || targetUrl,
            playing: false,
          };
        }
        break;
      }
    }
    return {
      ok: false,
      error: lastError || "YouTube player returned an error.",
      reason: lastError || "YouTube player returned an error.",
      title: lastTitle,
      url: wc.getURL() || lastUrl,
    };
  }

  async function spotifyPickAndPlay(wc, query = "") {
    const q = String(query || "").trim();
    if (q) {
      const url = "https://open.spotify.com/search/" + encodeURIComponent(q);
      await safeLoadURL(wc, url);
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
        const pageText = (${pageTextReader.toString()})();
        const clean = (s) => String(s || "").replace(/\\s+/g, " ").trim();
        const buttonCaption = (node) => node.matches("input[type='submit'], input[type='button'], input[type='reset']")
          ? node.getAttribute("value") || "" : "";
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
            const label = clean(pageText.label(node) || buttonCaption(node)).toLowerCase();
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
        const label = pageText.label(el) || el.tagName.toLowerCase();
        if (${SENSITIVE_ACTION.toString()}.test(label + " " + buttonCaption(el))) {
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
        const pageText = (${pageTextReader.toString()})();
        const clean = (s) => String(s || "").replace(/\\s+/g, " ").trim().toLowerCase();
        const submitCaption = (button) => pageText.label(button) + " " +
          (button.matches("input[type='submit']") ? button.getAttribute("value") || "" : "");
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
        const auto = String(el.getAttribute("autocomplete") || "").toLowerCase();
        const fieldName = clean(
          [el.name || "", el.id || "", el.getAttribute("aria-label") || "", el.placeholder || ""].join(" ")
        );
        if (/cc-(?:number|exp|csc|name)|one-time-code/i.test(auto) || /card.?number|credit.?card|cc.?num|cvv|cvc|security.?code|expir|exp.?date|one.?time.?code/.test(fieldName)) {
          return { ok: false, sensitive: true, label: "payment or verification field", reason: "Paused before filling a sensitive field. Complete it directly in Kai Browser." };
        }
        if (submit) {
          const form = el.closest("form");
          const submitBtn = form ? form.querySelector("button[type='submit'], button:not([type]), input[type='submit'], [role='button']") : null;
          const buttons = form ? Array.from(form.querySelectorAll("button, input[type='submit']")) : [];
          const context = clean([
            form ? (form.getAttribute("action") || "") + " " + (form.id || "") + " " + (form.className || "") : "",
            submitBtn ? submitCaption(submitBtn) : "",
            ...buttons.map(submitCaption),
            el.getAttribute("aria-label") || "",
            el.placeholder || "",
            el.name || ""
          ].join(" "));
          if (${SENSITIVE_ACTION.toString()}.test(context)) {
            const label = (submitBtn && pageText.label(submitBtn)) || "this form";
            return { ok: false, sensitive: true, label, reason: "Paused before submitting \\u201c" + label + "\\u201d. Complete that step directly in Kai Browser." };
          }
        }
        const label = pageText.label(el) || "input";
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
        return { ok: true, submitted: Boolean(submit), label };
      })(${JSON.stringify(String(text || "").slice(0, 500))}, ${JSON.stringify(String(target || "").slice(0, 80))}, ${JSON.stringify(Boolean(submit))})`,
      true,
    );
  }

  async function readMediaState(wc) {
    return safeExec(
      wc,
      `(() => {
        const clean = (s, n = 140) => String(s || "").replace(/\\s+/g, " ").trim().slice(0, n);
        const m = document.querySelector("video, audio");
        const isYouTube = location.hostname.includes("youtube.com");
        const title = isYouTube
          ? clean((document.querySelector("h1.ytd-watch-metadata, yt-formatted-string.ytd-watch-metadata")?.innerText || document.title).replace(/\\s*-\\s*YouTube$/i, ""), 140)
          : clean(document.title, 140);
        let liked = null;
        if (isYouTube) {
          const likeBtn = document.querySelector("like-button-view-model button, ytd-segmented-like-dislike-button-renderer button[aria-label*='like' i], button[aria-label*='like this video' i]");
          if (likeBtn) {
            const pressed = likeBtn.getAttribute("aria-pressed");
            if (pressed === "true" || pressed === "false") liked = pressed === "true";
          }
        }
        const subBtn = isYouTube ? document.querySelector(".ytp-subtitles-button") : null;
        return {
          ok: true,
          url: location.href,
          title,
          isYouTube,
          hasMedia: Boolean(m),
          playing: Boolean(m && !m.paused && !m.ended),
          paused: Boolean(m && m.paused),
          muted: Boolean(m && m.muted),
          volume: m ? Math.round((m.volume ?? 1) * 100) : null,
          playbackRate: m ? Number((m.playbackRate || 1).toFixed(2)) : null,
          currentTime: m && Number.isFinite(m.currentTime) ? Math.floor(m.currentTime) : null,
          duration: m && Number.isFinite(m.duration) ? Math.floor(m.duration) : null,
          liked,
          captionsOn: subBtn ? subBtn.getAttribute("aria-pressed") === "true" : null
        };
      })()`,
      false,
    );
  }

  async function runMedia(wc, action, value) {
    return safeExec(
      wc,
      `((action, value) => {
        const clean = (s, n = 140) => String(s || "").replace(/\\s+/g, " ").trim().slice(0, n);
        const isYouTube = location.hostname.includes("youtube.com");
        const pageTitle = isYouTube
          ? clean((document.querySelector("h1.ytd-watch-metadata, yt-formatted-string.ytd-watch-metadata")?.innerText || document.title).replace(/\\s*-\\s*YouTube$/i, ""), 140)
          : clean(document.title, 140);
        const snap = (m, extra = {}) => ({
          ok: true,
          action,
          title: pageTitle,
          url: location.href,
          ...(m
            ? {
                paused: Boolean(m.paused),
                muted: Boolean(m.muted),
                volume: Math.round((m.volume ?? 1) * 100),
                playbackRate: Number((m.playbackRate || 1).toFixed(2)),
                currentTime: Number.isFinite(m.currentTime) ? Math.floor(m.currentTime) : null,
                duration: Number.isFinite(m.duration) ? Math.floor(m.duration) : null,
                loop: Boolean(m.loop),
              }
            : {}),
          ...extra,
        });
        if (action === "next") {
          const next = document.querySelector(".ytp-next-button, [data-testid='control-button-skip-forward']");
          if (next) { next.click(); return { ok: true, action: "next", title: pageTitle, url: location.href }; }
          return { ok: false, reason: "No next button found on this page." };
        }
        if (action === "previous" || action === "prev") {
          const prev = document.querySelector(".ytp-prev-button, [data-testid='control-button-skip-back']");
          if (prev) { prev.click(); return { ok: true, action: "previous", title: pageTitle, url: location.href }; }
          const m = document.querySelector("video, audio");
          if (m) { m.currentTime = 0; return snap(m, { restarted: true }); }
          return { ok: false, reason: "No previous button found on this page." };
        }
        if (action === "fullscreen" || action === "exit_fullscreen") {
          const fs = document.querySelector(".ytp-fullscreen-button");
          if (action === "exit_fullscreen" && document.fullscreenElement) {
            document.exitFullscreen?.().catch(() => {});
            return { ok: true, action: "exit_fullscreen", title: pageTitle, url: location.href };
          }
          if (fs) { fs.click(); return { ok: true, action, title: pageTitle, url: location.href }; }
          return { ok: false, reason: "No fullscreen control found on this page." };
        }
        if (action === "like" || action === "dislike" || action === "unlike") {
          if (!isYouTube) {
            return { ok: false, reason: "Like and dislike controls are currently supported on YouTube." };
          }
          const isLike = action !== "dislike";
          const btn = isLike
            ? document.querySelector("like-button-view-model button, ytd-segmented-like-dislike-button-renderer like-button-view-model button, button[aria-label*='like this video' i], button[aria-label*='Remove from Liked' i]")
            : document.querySelector("dislike-button-view-model button, ytd-segmented-like-dislike-button-renderer dislike-button-view-model button, button[aria-label*='dislike this video' i]");
          if (!btn) {
            return { ok: false, reason: "Could not find the " + (isLike ? "Like" : "Dislike") + " button on this YouTube page." };
          }
          const pressed = btn.getAttribute("aria-pressed") === "true";
          const wantPressed = action !== "unlike";
          if (wantPressed && pressed) {
            return { ok: true, action, already: true, liked: isLike, title: pageTitle, url: location.href };
          }
          if (!wantPressed && !pressed) {
            return { ok: true, action, already: true, liked: false, title: pageTitle, url: location.href };
          }
          btn.click();
          const signIn = document.querySelector("ytd-modal-with-title-and-button-renderer, tp-yt-paper-dialog a[href*='ServiceLogin'], a[href*='accounts.google.com/ServiceLogin']");
          const stillUnchanged = btn.getAttribute("aria-pressed") === String(pressed);
          if (stillUnchanged && signIn && signIn.getBoundingClientRect?.().height > 10) {
            return { ok: false, needsLogin: true, reason: "Sign in to YouTube inside Kai Browser to " + action + " videos." };
          }
          return { ok: true, action, liked: isLike && wantPressed, disliked: !isLike && wantPressed, title: pageTitle, url: location.href };
        }
        if (action === "captions") {
          const sub = document.querySelector(".ytp-subtitles-button");
          if (sub) {
            const was = sub.getAttribute("aria-pressed") === "true";
            if (typeof value === "boolean" && value === was) {
              return { ok: true, action: "captions", captionsOn: was, title: pageTitle, url: location.href };
            }
            sub.click();
            return { ok: true, action: "captions", captionsOn: !was, title: pageTitle, url: location.href };
          }
          const m = document.querySelector("video, audio");
          if (m?.textTracks?.length) {
            const nextMode = m.textTracks[0].mode === "showing" ? "hidden" : "showing";
            m.textTracks[0].mode = nextMode;
            return snap(m, { captionsOn: nextMode === "showing" });
          }
          return { ok: false, reason: "No captions control found on this page." };
        }
        const m = document.querySelector("video, audio");
        if (!m) return { ok: false, reason: "No audio or video player found on this page." };
        const num = Number(value);
        if (action === "play") { m.muted = false; m.play().catch(() => {}); }
        else if (action === "pause") m.pause();
        else if (action === "toggle") { if (m.paused) m.play().catch(() => {}); else m.pause(); }
        else if (action === "mute") m.muted = true;
        else if (action === "unmute") m.muted = false;
        else if (action === "speed") {
          if (!Number.isFinite(num)) return { ok: false, reason: "Provide a playback speed between 0.25 and 4." };
          m.playbackRate = Math.max(0.25, Math.min(4, Math.round(num * 100) / 100));
        } else if (action === "speed_delta") {
          const delta = Number.isFinite(num) ? num : 0.25;
          m.playbackRate = Math.max(0.25, Math.min(4, Math.round(((m.playbackRate || 1) + delta) * 100) / 100));
        } else if (action === "seek") {
          if (!Number.isFinite(num)) return { ok: false, reason: "Provide a target timestamp in seconds." };
          const max = Number.isFinite(m.duration) ? m.duration : num;
          m.currentTime = Math.max(0, Math.min(max, num));
        } else if (action === "seek_delta") {
          const delta = Number.isFinite(num) ? num : 10;
          const max = Number.isFinite(m.duration) ? m.duration : Math.max(0, (m.currentTime || 0) + delta);
          m.currentTime = Math.max(0, Math.min(max, (m.currentTime || 0) + delta));
        } else if (action === "volume") {
          if (!Number.isFinite(num)) return { ok: false, reason: "Provide a volume from 0 to 100." };
          const pct = Math.max(0, Math.min(100, Math.round(num)));
          m.volume = pct / 100;
          if (pct > 0) m.muted = false;
        } else if (action === "volume_delta") {
          const delta = Number.isFinite(num) ? num : 10;
          const pct = Math.max(0, Math.min(100, Math.round((m.volume ?? 1) * 100 + delta)));
          m.volume = pct / 100;
          if (pct > 0 && delta > 0) m.muted = false;
        } else if (action === "restart") {
          m.currentTime = 0;
          m.play().catch(() => {});
        } else if (action === "loop") {
          m.loop = typeof value === "boolean" ? value : !m.loop;
        } else {
          return { ok: false, reason: "Unsupported media control: " + action };
        }
        return snap(m);
      })(${JSON.stringify(String(action || "toggle"))}, ${JSON.stringify(value === undefined ? null : value)})`,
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
    requireInternet();
    if (img.isEmpty()) throw Error("Browser page screenshot unavailable.");
    const size = img.getSize();
    const target = size.width > 1024 ? img.resize({ width: 1024 }) : img;
    return target.toJPEG(72).toString("base64");
  }

  async function handle(args = {}) {
    requireInternet();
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
        if (args.action === "back" || args.action === "forward") {
          const history = wc.navigationHistory;
          const offset = args.action === "back" ? -1 : 1;
          const entry = history.getEntryAtIndex(history.getActiveIndex() + offset);
          if (entry) {
            if (entry.url !== "about:blank") webTarget(entry.url);
            history.goToOffset(offset);
          }
          return { ok: true, url: wc.getURL() };
        }
        if (args.action === "reload") {
          const currentUrl = wc.getURL();
          if (currentUrl && currentUrl !== "about:blank") webTarget(currentUrl);
          wc.reload();
          return { ok: true, url: wc.getURL() };
        }
        if (args.action === "stop") {
          wc.stop();
          return { ok: true, url: wc.getURL() };
        }
        if (args.action === "navigate") {
          await safeLoadURL(wc, args.url);
          await waitForLoad(wc, 8000);
          requireInternet();
          return { ok: true, url: wc.getURL(), title: wc.getTitle() };
        }
        throw Error("Unsupported browser navigation action.");
      }
      case "read_page":
        await waitForLoad(wc, 6000);
        return readPage(wc);
      case "media_state":
        return readMediaState(wc);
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
        return runMedia(wc, args.action, args.value);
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
