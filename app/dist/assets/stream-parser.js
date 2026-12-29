// Incremental streaming action parser for Kai Live (`steps_first` JSON + NDJSON).
// Fires validated Action events the instant each step closes, before the model finishes replying.

const MAX_STREAM_BUFFER_BYTES = 256 * 1024;
const ALLOWED_OPS = new Set([
  "click", "dblclick", "rclick", "type", "key", "invoke", "setValue", "scroll",
  "toggle", "select", "annotate", "wait_for", "wait_gone", "watch_id",
  "open_url", "switch_tab", "open_app", "focus", "handoff", "done", "ask",
]);
const NAV_OPS = new Set(["open_url", "switch_tab", "open_app"]);
const CONSEQUENTIAL_OPS = new Set(["click", "dblclick", "rclick", "invoke", "toggle", "key", "setValue"]);

export function isNavigationAction(action) {
  return NAV_OPS.has(action?.op);
}

export function isConsequentialHint(action) {
  if (!action || !CONSEQUENTIAL_OPS.has(action.op)) return false;
  if (action.confirm === true) return true;
  if (action.op === "key" && /^(?:shift\+delete|alt\+f4|ctrl\+enter|cmd\+enter)$/i.test(String(action.key || ""))) {
    return true;
  }
  return false;
}

export function validateLiveAction(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { ok: false, reason: "Action must be a JSON object." };
  }
  const op = typeof raw.op === "string" ? raw.op : typeof raw.tool === "string" ? raw.tool : "";
  if (!ALLOWED_OPS.has(op)) {
    return { ok: false, reason: `Unsupported action op: ${op || "(empty)"}` };
  }
  const args = raw.args && typeof raw.args === "object" && !Array.isArray(raw.args)
    ? { ...raw.args, op }
    : { ...raw, op };
  delete args.tool;
  delete args.args;

  switch (op) {
    case "click":
    case "dblclick":
    case "rclick":
      if (typeof args.id !== "string" && !(Number.isFinite(args.x) && Number.isFinite(args.y))) {
        return { ok: false, reason: `${op} requires id or numeric x/y.` };
      }
      if (Number.isFinite(args.x) && (args.x < 0 || args.x > 1 || args.y < 0 || args.y > 1)) {
        return { ok: false, reason: "Click coordinates must be between 0 and 1." };
      }
      break;
    case "invoke":
    case "toggle":
    case "select":
      if (typeof args.id !== "string" || !args.id) return { ok: false, reason: `${op} requires control id.` };
      break;
    case "setValue":
      if (typeof args.id !== "string" || typeof args.text !== "string") {
        return { ok: false, reason: "setValue requires id and text." };
      }
      break;
    case "type":
      if (typeof args.text !== "string" || !args.text.length) return { ok: false, reason: "type requires non-empty text." };
      break;
    case "key":
      if (typeof args.key !== "string" || !args.key.trim()) return { ok: false, reason: "key requires key name." };
      break;
    case "scroll":
      if (args.direction !== "up" && args.direction !== "down") {
        return { ok: false, reason: "scroll requires direction 'up' or 'down'." };
      }
      break;
    case "open_url":
      if (typeof args.url !== "string" || !/^https?:\/\//i.test(args.url.trim())) {
        return { ok: false, reason: "open_url requires an http/https URL." };
      }
      break;
    case "wait_for":
    case "wait_gone":
      if (typeof args.pattern !== "string" || !args.pattern.trim()) {
        return { ok: false, reason: `${op} requires pattern.` };
      }
      break;
    case "watch_id":
      if (typeof args.id !== "string" || !args.id.trim()) return { ok: false, reason: "watch_id requires id." };
      break;
    default:
      break;
  }
  return { ok: true, action: args };
}

function findMatchingBrace(text, startIdx) {
  let depth = 0;
  let inStr = false;
  let escaped = false;
  for (let i = startIdx; i < text.length; i++) {
    const ch = text[i];
    if (inStr) {
      if (escaped) escaped = false;
      else if (ch === "\\") escaped = true;
      else if (ch === '"') inStr = false;
      continue;
    }
    if (ch === '"') inStr = true;
    else if (ch === "{") depth += 1;
    else if (ch === "}") {
      depth -= 1;
      if (depth === 0) return i;
    }
  }
  return -1;
}

export class StreamingActionParser {
  constructor({ stepsFirst = false } = {}) {
    this.stepsFirst = stepsFirst;
    this.buffer = "";
    this.mode = "undecided";
    this.scanPos = 0;
    this.inStepsArray = false;
    this.lastSeq = 0;
    this.nextImplicitSeq = 1;
    this.terminalSeen = false;
    this.thoughtEmitted = stepsFirst;
    this.failed = false;
  }

  pushChunk(chunk) {
    if (this.failed || !chunk) return [];
    const text = String(chunk);
    if (this.terminalSeen) {
      const cleaned = text.trim();
      if (cleaned && !/^[}\]"`,;\s]*$/.test(cleaned) && cleaned !== "```") {
        this.failed = true;
        return [{ type: "rejected", reason: "Unexpected trailing text after terminal action." }];
      }
      return [];
    }
    if (this.buffer.length + text.length > MAX_STREAM_BUFFER_BYTES) {
      this.failed = true;
      return [{ type: "rejected", reason: "Stream buffer exceeded safety limit." }];
    }
    this.buffer += text;
    return this._drain(false);
  }

  finish() {
    if (this.failed) return [];
    return this._drain(true);
  }

  _emitActionObj(raw, events) {
    const explicitSeq = Number.isInteger(raw?.seq) && raw.seq > 0 ? raw.seq : null;
    const seq = explicitSeq ?? this.nextImplicitSeq;
    if (seq <= this.lastSeq) {
      this.failed = true;
      events.push({ type: "rejected", reason: `Non-monotonic action seq ${seq}.` });
      return;
    }
    const check = validateLiveAction(raw);
    if (!check.ok) {
      this.failed = true;
      events.push({ type: "rejected", reason: check.reason });
      return;
    }
    this.lastSeq = seq;
    this.nextImplicitSeq = Math.max(this.nextImplicitSeq + 1, seq + 1);
    const action = check.action;
    if (action.op === "done" || action.op === "ask" || action.op === "handoff") {
      this.terminalSeen = true;
      events.push({ type: "terminal", seq, action });
      return;
    }
    events.push({
      type: "action",
      seq,
      action,
      invalidatesElements: isNavigationAction(action),
      isConsequentialHint: isConsequentialHint(action),
    });
  }

  _drain(flush) {
    const events = [];
    // Decide mode on first non-whitespace token.
    if (this.mode === "undecided") {
      let start = 0;
      while (start < this.buffer.length && /\s/.test(this.buffer[start])) start += 1;
      if (start >= this.buffer.length) return events;
      if (this.buffer.startsWith("```", start)) {
        const nl = this.buffer.indexOf("\n", start);
        if (nl === -1 && !flush) return events;
        this.scanPos = nl === -1 ? start + 3 : nl + 1;
        this.mode = "envelope";
      } else if (this.buffer[start] === "{") {
        // Peek whether it's an envelope with `"steps"` / `"thought"` or a single NDJSON object.
        const head = this.buffer.slice(start, start + 64);
        if (/"(?:steps|thought)"\s*:/.test(head)) {
          this.mode = "envelope";
          this.scanPos = start;
        } else {
          const end = findMatchingBrace(this.buffer, start);
          if (end === -1) return events;
          let obj;
          try { obj = JSON.parse(this.buffer.slice(start, end + 1)); } catch {
            if (!flush) return events;
            this.failed = true;
            events.push({ type: "rejected", reason: "Malformed JSON object." });
            return events;
          }
          if (Array.isArray(obj?.steps)) {
            this.mode = "envelope";
            this.scanPos = start;
          } else if (this.stepsFirst) {
            this.scanPos = end + 1;
            this._emitActionObj(obj, events);
            this.mode = "ndjson";
          } else {
            this.scanPos = end + 1;
            this._emitActionObj(obj, events);
            this.mode = "ndjson";
          }
        }
      } else {
        if (!flush) return events;
        this.failed = true;
        events.push({ type: "rejected", reason: "Expected JSON action stream." });
        return events;
      }
    }

    if (this.mode === "ndjson") {
      while (!this.failed && !this.terminalSeen) {
        while (this.scanPos < this.buffer.length && /[\s,]/.test(this.buffer[this.scanPos])) this.scanPos += 1;
        if (this.scanPos >= this.buffer.length) break;
        if (this.buffer.startsWith("```", this.scanPos)) {
          this.scanPos = this.buffer.length;
          break;
        }
        if (this.buffer[this.scanPos] !== "{") {
          this.failed = true;
          events.push({ type: "rejected", reason: "Unexpected token in NDJSON action stream." });
          break;
        }
        const end = findMatchingBrace(this.buffer, this.scanPos);
        if (end === -1) break;
        let obj;
        try {
          obj = JSON.parse(this.buffer.slice(this.scanPos, end + 1));
        } catch {
          this.failed = true;
          events.push({ type: "rejected", reason: "Invalid NDJSON object." });
          break;
        }
        this.scanPos = end + 1;
        this._emitActionObj(obj, events);
      }
      return events;
    }

    // Envelope mode: {"thought":"...", "steps":[ {...}, {...} ]}
    if (!this.thoughtEmitted) {
      const m = this.buffer.slice(this.scanPos).match(/"thought"\s*:\s*("(?:[^"\\]|\\.)*")/);
      if (m) {
        try {
          events.push({ type: "thought", text: JSON.parse(m[1]) });
          this.thoughtEmitted = true;
        } catch {}
      }
    }
    if (!this.inStepsArray) {
      const stepsIdx = this.buffer.indexOf('"steps"', this.scanPos);
      if (stepsIdx === -1) {
        if (flush && !this.terminalSeen) {
          // Single-object fallback inside envelope fence.
          const firstBrace = this.buffer.indexOf("{", this.scanPos);
          if (firstBrace !== -1) {
            const end = findMatchingBrace(this.buffer, firstBrace);
            if (end !== -1) {
              try {
                const obj = JSON.parse(this.buffer.slice(firstBrace, end + 1));
                if (obj.op || obj.tool) {
                  this._emitActionObj(obj, events);
                  this.scanPos = end + 1;
                }
              } catch {}
            }
          }
        }
        return events;
      }
      const bracketIdx = this.buffer.indexOf("[", stepsIdx);
      if (bracketIdx === -1) return events;
      this.inStepsArray = true;
      this.scanPos = bracketIdx + 1;
    }

    while (!this.failed && !this.terminalSeen) {
      while (this.scanPos < this.buffer.length && /[\s,]/.test(this.buffer[this.scanPos])) this.scanPos += 1;
      if (this.scanPos >= this.buffer.length) break;
      const ch = this.buffer[this.scanPos];
      if (ch === "]") {
        this.scanPos = this.buffer.length;
        break;
      }
      if (ch !== "{") {
        this.failed = true;
        events.push({ type: "rejected", reason: "Expected step object inside steps array." });
        break;
      }
      const end = findMatchingBrace(this.buffer, this.scanPos);
      if (end === -1) break;
      let obj;
      try {
        obj = JSON.parse(this.buffer.slice(this.scanPos, end + 1));
      } catch {
        this.failed = true;
        events.push({ type: "rejected", reason: "Malformed step JSON inside steps array." });
        break;
      }
      this.scanPos = end + 1;
      this._emitActionObj(obj, events);
    }
    return events;
  }
}
