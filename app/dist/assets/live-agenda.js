// LIFO Interruption Task Stack (Agenda) for Kai Live.
// Allows pausing a task when interrupted, running the new task, and resuming the prior task.

const EPHEMERAL_RE =
  /^(?:bro|yaar|no bro|literally there|i told you|don'?t click|not click|hello|hi|hey|ok(?:ay)?|cool|thanks?|thank you|shukriya)[.,!?\s]*$/i;
const CLEAR_ALL_RE =
  /\b(?:you know what|leave that|scrap that|scrap it|forget it|forget that|never mind|nevermind|scratch that|okay now|ok now|instead)\b/i;
const DROP_PREV_RE = /\b(?:don'?t do the previous task|drop (?:the )?previous task|skip previous)\b/i;
const DESTRUCTIVE_RE = /\b(?:delete|remove|trash|erase|purge|send|post|publish|buy|purchase|checkout|pay|transfer|format|uninstall|reset)\b/i;
const ACTION_VERB_RE = /\b(?:open|launch|draw|search|find|play|close|copy|paste|type|click|scroll|write|read|summarize|edit|check)\b/i;

export function isEphemeralGoal(goal) {
  const g = String(goal || "").trim();
  if (!g) return true;
  if (EPHEMERAL_RE.test(g)) return true;
  const words = g.split(/\s+/).filter(Boolean);
  if (words.length <= 2 && !ACTION_VERB_RE.test(g)) return true;
  return false;
}

export function clearsStackOnReplace(rawText) {
  const t = String(rawText || "").trim();
  return CLEAR_ALL_RE.test(t) || /^now\s+/i.test(t);
}

export function dropsPreviousOnly(rawText) {
  return DROP_PREV_RE.test(String(rawText || ""));
}

export class LiveAgenda {
  constructor({ maxDepth = 5 } = {}) {
    this.maxDepth = maxDepth;
    this.stack = [];
  }

  get depth() {
    return this.stack.length;
  }

  list() {
    return this.stack.map((item) => ({
      id: item.id,
      goal: item.goal,
      windowTitle: item.windowTitle,
      stepCount: item.history.length,
      destructive: item.destructive,
      pausedAt: item.pausedAt,
    }));
  }

  push({ goal, windowId = "", windowTitle = "", history = [] } = {}) {
    const clean = String(goal || "").trim();
    if (isEphemeralGoal(clean)) return false;
    this.stack.push({
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      goal: clean,
      windowId,
      windowTitle,
      history: Array.isArray(history) ? [...history] : [],
      destructive: DESTRUCTIVE_RE.test(clean),
      pausedAt: new Date().toISOString(),
    });
    if (this.stack.length > this.maxDepth) this.stack.shift();
    return true;
  }

  popForResume({ currentWindowId = "" } = {}) {
    while (this.stack.length) {
      const top = this.stack.pop();
      // Never auto-resume destructive goals across unrelated windows.
      if (top.destructive && currentWindowId && top.windowId && top.windowId !== currentWindowId) {
        continue;
      }
      return top;
    }
    return null;
  }

  dropLatest() {
    return this.stack.pop() || null;
  }

  dropById(id) {
    const idx = this.stack.findIndex((item) => item.id === id);
    if (idx === -1) return null;
    return this.stack.splice(idx, 1)[0];
  }

  clear() {
    const count = this.stack.length;
    this.stack = [];
    return count;
  }
}
