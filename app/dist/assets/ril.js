// Compact RIL v2 (Real-time Interaction Language) dialect, streaming parser & GBNF grammar.
// Example: «click!c12>type!"hello">key!enter» | «wait_speech!» | «escalate!vision,"canvas"»

import { isConsequentialHint, isNavigationAction, validateLiveAction } from "./stream-parser.js";

export const REFLEX_SYSTEM_PROMPT =
  "RIL desktop reflex. Emit ONLY one «...» command. Never think or explain.\n" +
  "Verbs: click!id|x,y | dbl!id | rclick!id | toggle!id | select!id | annotate!id|x,y | " +
  "type!\"txt\" | key!combo | scroll!dir,n[,id] | open!\"url\" | app!\"name\" | switch!\"target\" | " +
  "focus!\"win\" | find!\"visual\" | confirm!act | wait_speech! | noop! | stop! | " +
  "escalate!vision|plan,\"why\" | done!\"msg\"";

export const REFLEX_RIL_GBNF = String.raw`
root        ::= action (">" action){0,7} "»"
action      ::= click | dbl | rclick | toggle | select | annotate | type-act | key-act | scroll | open-act | app-act | switch-act | focus-act | find-act | confirm | wait-speech | noop | stop-act | escalate | done-act
click       ::= "click!" target
dbl         ::= "dbl!" target
rclick      ::= "rclick!" target
toggle      ::= "toggle!" eid
select      ::= "select!" eid
annotate    ::= "annotate!" target
type-act    ::= "type!" qstr
key-act     ::= "key!" keycombo
scroll      ::= "scroll!" dir "," num ("," eid)?
open-act    ::= "open!" qstr
app-act     ::= "app!" qstr
switch-act  ::= "switch!" qstr
focus-act   ::= "focus!" qstr
find-act    ::= "find!" qstr
confirm     ::= "confirm!" ("click," target | "dbl," target | "toggle," eid | "key," keycombo)
wait-speech ::= "wait_speech!"
noop        ::= "noop!"
stop-act    ::= "stop!"
escalate    ::= "escalate!" ("vision" | "plan") "," qstr
done-act    ::= "done!" qstr
target      ::= eid | num "," num
eid         ::= [ce] [0-9]{1,3}
dir         ::= "up" | "down" | "left" | "right"
num         ::= [0-9]{1,4}
keycombo    ::= [a-zA-Z0-9+_]{1,32}
qstr        ::= "\"" ([^"\\»\n\r] | "\\" ["\\nt>»]){0,240} "\""
`;

function unquote(token) {
  const s = String(token || "").trim();
  if (!s.startsWith('"') || !s.endsWith('"') || s.length < 2) return null;
  try { return JSON.parse(s); } catch {
    return s.slice(1, -1).replace(/\\n/g, "\n").replace(/\\t/g, "\t").replace(/\\"/g, '"').replace(/\\\\/g, "\\");
  }
}

function parseTarget(raw) {
  const t = String(raw || "").trim();
  if (/^[ce]\d{1,3}$/i.test(t)) return { id: t };
  const m = t.match(/^(\d{1,4}),(\d{1,4})$/);
  if (m) {
    const x = Math.min(1000, Number(m[1])) / 1000;
    const y = Math.min(1000, Number(m[2])) / 1000;
    return { x, y };
  }
  return null;
}

const KEY_MAP = {
  return: "Enter", enter: "Enter", tab: "Tab", space: "Space", backspace: "Backspace",
  delete: "Delete", del: "Delete", home: "Home", end: "End",
  pageup: "PageUp", pagedown: "PageDown",
  up: "ArrowUp", down: "ArrowDown", left: "ArrowLeft", right: "ArrowRight",
  arrowup: "ArrowUp", arrowdown: "ArrowDown", arrowleft: "ArrowLeft", arrowright: "ArrowRight",
};

function normalizeKey(raw) {
  const parts = String(raw || "").trim().split("+").map((p) => {
    const low = p.trim().toLowerCase();
    return KEY_MAP[low] || (p.trim().length === 1 ? p.trim().toUpperCase() : p.trim());
  });
  return parts.filter(Boolean).join("+");
}

export function parseRilToken(token) {
  const s = String(token || "").trim();
  if (!s) return { kind: "empty" };
  const bang = s.indexOf("!");
  if (bang <= 0) return { kind: "error", reason: `Invalid RIL token: ${s}` };
  const verb = s.slice(0, bang).trim().toLowerCase();
  const arg = s.slice(bang + 1).trim();

  if (verb === "wait_speech") return { kind: "wait_speech" };
  if (verb === "noop") return { kind: "noop" };
  if (verb === "stop") return { kind: "stop" };
  if (verb === "done") return { kind: "done", summary: unquote(arg) ?? arg };
  if (verb === "find") return { kind: "find", query: unquote(arg) ?? arg };
  if (verb === "escalate") {
    const m = arg.match(/^(vision|plan)\s*,\s*(.+)$/i);
    if (!m) return { kind: "error", reason: "Invalid escalate syntax." };
    return { kind: "escalate", target: m[1].toLowerCase(), reason: unquote(m[2]) ?? m[2] };
  }
  if (verb === "confirm") {
    const comma = arg.indexOf(",");
    if (comma <= 0) return { kind: "error", reason: "Invalid confirm syntax." };
    const subVerb = arg.slice(0, comma).trim().toLowerCase();
    const rest = arg.slice(comma + 1).trim();
    const parsed = parseRilToken(`${subVerb}!${rest}`);
    if (parsed.kind !== "action") return parsed;
    return { kind: "action", action: { ...parsed.action, confirm: true }, confirm: true };
  }

  let candidate = null;
  switch (verb) {
    case "click":
    case "dbl":
    case "rclick":
    case "annotate": {
      const target = parseTarget(arg);
      if (!target) return { kind: "error", reason: `Invalid ${verb} target: ${arg}` };
      const op = verb === "dbl" ? "dblclick" : verb;
      candidate = { op, ...target };
      break;
    }
    case "toggle":
    case "select": {
      if (!/^[ce]\d{1,3}$/i.test(arg)) return { kind: "error", reason: `${verb} requires control id.` };
      candidate = { op: verb, id: arg };
      break;
    }
    case "type": {
      const text = unquote(arg);
      if (text === null) return { kind: "error", reason: "type requires a quoted string." };
      candidate = { op: "type", text };
      break;
    }
    case "key": {
      candidate = { op: "key", key: normalizeKey(arg) };
      break;
    }
    case "scroll": {
      const parts = arg.split(",").map((x) => x.trim());
      if (!["up", "down"].includes(parts[0]?.toLowerCase())) {
        return { kind: "error", reason: "scroll requires up or down." };
      }
      candidate = {
        op: "scroll",
        direction: parts[0].toLowerCase(),
        ...(parts[1] && Number.isFinite(Number(parts[1])) ? { amount: Number(parts[1]) } : {}),
        ...(parts[2] && /^[ce]\d{1,3}$/i.test(parts[2]) ? { id: parts[2] } : {}),
      };
      break;
    }
    case "open": {
      const url = unquote(arg);
      if (!url) return { kind: "error", reason: "open requires quoted url." };
      candidate = { op: "open_url", url };
      break;
    }
    case "app": {
      const name = unquote(arg);
      if (!name) return { kind: "error", reason: "app requires quoted name." };
      candidate = { op: "open_app", name };
      break;
    }
    case "switch": {
      const target = unquote(arg);
      if (!target) return { kind: "error", reason: "switch requires quoted target." };
      candidate = { op: "switch_tab", target };
      break;
    }
    case "focus": {
      const win = unquote(arg);
      if (!win) return { kind: "error", reason: "focus requires quoted window." };
      candidate = { op: "focus", title: win };
      break;
    }
    default:
      return { kind: "error", reason: `Unknown RIL verb: ${verb}` };
  }

  const checked = validateLiveAction(candidate);
  if (!checked.ok) return { kind: "error", reason: checked.reason };
  return { kind: "action", action: checked.action };
}

export function parseReflexRil(raw) {
  const parser = new RilStreamParser();
  const events = [...parser.pushChunk(String(raw || "")), ...parser.finish()];
  const actions = [];
  let doneSummary = null;
  for (const ev of events) {
    if (ev.type === "error") return { kind: "error", reason: ev.reason };
    if (ev.type === "wait_speech" || ev.type === "noop" || ev.type === "stop" || ev.type === "find" || ev.type === "escalate") {
      return ev;
    }
    if (ev.type === "done") doneSummary = ev.summary;
    if (ev.type === "action") actions.push(ev);
  }
  if (actions.length) return { kind: "actions", actions, doneSummary };
  if (doneSummary !== null) return { kind: "done", summary: doneSummary };
  return { kind: "error", reason: "Empty RIL command." };
}

export class RilStreamParser {
  constructor() {
    this.started = false;
    this.finished = false;
    this.failed = false;
    this.inQuotes = false;
    this.escaped = false;
    this.current = "";
    this.seq = 0;
  }

  pushChunk(chunk) {
    if (this.failed || this.finished || !chunk) return [];
    const events = [];
    for (const ch of String(chunk)) {
      if (!this.started) {
        if (ch === "«") this.started = true;
        continue;
      }
      if (this.inQuotes) {
        this.current += ch;
        if (this.escaped) {
          this.escaped = false;
          if (/^type!"/i.test(this.current)) {
            events.push({ type: "type_chunk", text: ch === "n" ? "\n" : ch === "t" ? "\t" : ch });
          }
        } else if (ch === "\\") {
          this.escaped = true;
        } else if (ch === '"') {
          this.inQuotes = false;
        } else if (/^type!"/i.test(this.current)) {
          events.push({ type: "type_chunk", text: ch });
        }
        continue;
      }
      if (ch === '"') {
        this.inQuotes = true;
        this.current += ch;
      } else if (ch === ">" || ch === "»") {
        this._flushToken(events);
        if (ch === "»") {
          this.finished = true;
          break;
        }
      } else {
        this.current += ch;
      }
    }
    return events;
  }

  finish() {
    if (this.failed || this.finished) return [];
    const events = [];
    if (this.started && this.current.trim()) this._flushToken(events);
    this.finished = true;
    return events;
  }

  _flushToken(events) {
    const raw = this.current.trim();
    this.current = "";
    if (!raw) return;
    const parsed = parseRilToken(raw);
    if (parsed.kind === "error") {
      this.failed = true;
      events.push({ type: "error", reason: parsed.reason });
      return;
    }
    if (parsed.kind === "action") {
      this.seq += 1;
      events.push({
        type: "action",
        seq: this.seq,
        action: parsed.action,
        confirm: Boolean(parsed.confirm),
        invalidatesElements: isNavigationAction(parsed.action),
        isConsequentialHint: Boolean(parsed.confirm) || isConsequentialHint(parsed.action),
      });
      return;
    }
    events.push({ type: parsed.kind, ...parsed });
  }
}
