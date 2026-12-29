// Concurrent Speculative Thought-Stream Engine for Kai Live.
// Tier A (Always ON, zero OS side effects): pre-glides preview reticle & click-through cursor
// toward referenced UIA control IDs (`c12`/`e12`) or unique quoted labels while the model thinks.
// Tier B (Opt-in, strictly reversible nav only): dispatches `open_url` / `switch_tab` once a
// non-hedged sentence completes — never clicks, typing, toggles, or hotkeys.

const HEDGE_RE = /\b(?:maybe|might|perhaps|possibly|could|should i|wait|instead|or |alternatively|if |unless|not sure|let me check|maybe not)\b/i;

export class ThoughtSpeculator {
  constructor({ allowReversibleNav = false } = {}) {
    this.allowReversibleNav = Boolean(allowReversibleNav);
    this.buf = "";
    this.lastPreGlideId = null;
    this.navDispatched = false;
    this.scannedNavPos = 0;
  }

  reset() {
    this.buf = "";
    this.lastPreGlideId = null;
    this.navDispatched = false;
    this.scannedNavPos = 0;
  }

  pushThought(chunk, observation) {
    if (!chunk || this.buf.length > 8192) return [];
    this.buf += String(chunk);
    const out = [];

    if (observation && Array.isArray(observation.controls) && observation.controls.length) {
      const hint = this._findPreGlide(observation.controls);
      if (hint && hint.id !== this.lastPreGlideId) {
        this.lastPreGlideId = hint.id;
        out.push(hint);
      }
    }

    if (this.allowReversibleNav && !this.navDispatched) {
      const nav = this._scanReversibleNav();
      if (nav) {
        this.navDispatched = true;
        out.push(nav);
      }
    }
    return out;
  }

  _findPreGlide(controls) {
    // 1. Most recent explicit control ID token (`c12` / `e12`).
    const idMatches = [...this.buf.matchAll(/(?:^|[^A-Za-z0-9])([ce]\d{1,3})(?![A-Za-z0-9])/gi)];
    for (let i = idMatches.length - 1; i >= 0; i--) {
      const cand = idMatches[i][1];
      const match = controls.find((c) => String(c.id).toLowerCase() === cand.toLowerCase());
      if (match && Number.isFinite(match.x) && Number.isFinite(match.y)) {
        return {
          type: "preGlide",
          id: match.id,
          name: match.name || match.role || match.id,
          x: match.x,
          y: match.y,
        };
      }
    }

    // 2. Fallback: unique quoted interactive control label (`"Search"`, `"Save"`).
    const quoted = [...this.buf.matchAll(/"([^"]{2,48})"/g)];
    for (let i = quoted.length - 1; i >= 0; i--) {
      const needle = quoted[i][1].trim().toLowerCase();
      if (!needle) continue;
      const matches = controls.filter((c) => String(c.name || "").trim().toLowerCase() === needle);
      if (matches.length === 1 && Number.isFinite(matches[0].x) && Number.isFinite(matches[0].y)) {
        return {
          type: "preGlide",
          id: matches[0].id,
          name: matches[0].name || needle,
          x: matches[0].x,
          y: matches[0].y,
        };
      }
    }
    return null;
  }

  _scanReversibleNav() {
    while (this.scannedNavPos < this.buf.length) {
      const slice = this.buf.slice(this.scannedNavPos);
      // Match sentence terminator followed by whitespace or end-of-buffer (not dots inside URLs like example.com).
      const endMatch = slice.match(/^([\s\S]*?(?:[.!?](?:\s|$)|\n))/);
      if (!endMatch) return null;
      const sentence = endMatch[1].trim();
      this.scannedNavPos += endMatch[1].length;
      if (!sentence || HEDGE_RE.test(sentence)) continue;

      const urlMatch = sentence.match(/\b(?:open|navigate to|go to|visit)\s+(https?:\/\/[^\s"'<>)]+)/i);
      if (urlMatch) {
        const url = urlMatch[1].replace(/[.,;:!?]+$/, "");
        return {
          type: "reversibleNav",
          dedupKey: `open_url:${url.toLowerCase()}`,
          action: { op: "open_url", url },
        };
      }

      const tabMatch = sentence.match(/\bswitch to (?:the )?["']?([A-Za-z0-9 .-]{2,40})["']?\s+tab\b/i);
      if (tabMatch) {
        const target = tabMatch[1].trim();
        return {
          type: "reversibleNav",
          dedupKey: `switch_tab:${target.toLowerCase()}`,
          action: { op: "switch_tab", target },
        };
      }
    }
    return null;
  }
}
