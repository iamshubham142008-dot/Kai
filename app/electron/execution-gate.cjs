// Single Desktop Execution Gate & TraceStore for Kai Live (clean-room).
// Enforces cancel-generation fencing, (runId, planRevision, seq) deduplication,
// navigation/DOM-invalidation barriers, window-binding checks, and
// consequential-action authorization with zero-auto-retry protection.
const crypto = require("node:crypto");

const NAV_OPS = new Set(["open_url", "openUrl", "switch_tab", "switchTab", "open_app", "openApp", "switchWindow"]);

function isNavigationOp(op) {
  return NAV_OPS.has(String(op || ""));
}

function makeActionKey({ runId, planRevision, seq }) {
  return `${String(runId || "default")}:${Number(planRevision || 0)}:${Number(seq || 0)}`;
}

function createWindowBinding({ hwnd, processName = "", title = "" } = {}) {
  return {
    hwnd: String(hwnd || ""),
    processName: String(processName || "").trim(),
    title: String(title || "").trim(),
  };
}

function bindingsMatch(bound, current) {
  if (!bound || !current) return true;
  if (bound.hwnd && current.hwnd && String(bound.hwnd) !== String(current.hwnd)) return false;
  if (bound.processName && current.processName && bound.processName.toLowerCase() !== current.processName.toLowerCase()) {
    return false;
  }
  if (bound.title && current.title && bound.title.toLowerCase() !== current.title.toLowerCase()) {
    return false;
  }
  return true;
}

class ExecutionGate {
  constructor({ maxExecutedKeys = 512 } = {}) {
    this.cancelGeneration = 0;
    this.domGeneration = 0;
    this.maxExecutedKeys = maxExecutedKeys;
    this.executed = new Set();
    this.executedOrder = [];
    this.consequentialAttempted = new Set();
    this.navBarrierGeneration = null;
  }

  bumpCancelGeneration() {
    this.cancelGeneration += 1;
    return this.cancelGeneration;
  }

  bumpDomGeneration() {
    this.domGeneration += 1;
    this.navBarrierGeneration = null;
    return this.domGeneration;
  }

  markNavigation() {
    this.navBarrierGeneration = this.domGeneration;
  }

  reset() {
    this.bumpCancelGeneration();
    this.domGeneration = 0;
    this.navBarrierGeneration = null;
    this.executed.clear();
    this.executedOrder = [];
    this.consequentialAttempted.clear();
  }

  check({
    runId = "live",
    planRevision = 0,
    seq = 0,
    actionCancelGeneration,
    actionDomGeneration,
    op = "",
    usesElementId = false,
    boundWindow = null,
    currentWindow = null,
    isConsequential = false,
    consequentialAuthorized = false,
    providerReady = true,
  } = {}) {
    if (!providerReady) {
      return { allow: false, code: "PROVIDER_NOT_READY", reason: "Model readiness check has not succeeded." };
    }
    if (actionCancelGeneration !== undefined && actionCancelGeneration !== this.cancelGeneration) {
      return {
        allow: false,
        code: "STALE_CANCEL_GENERATION",
        reason: `Stale action generation (${actionCancelGeneration} != ${this.cancelGeneration}).`,
      };
    }
    const key = makeActionKey({ runId, planRevision, seq });
    if (seq > 0 && this.executed.has(key)) {
      return { allow: false, code: "DUPLICATE_ACTION", reason: `Action ${key} was already dispatched.` };
    }
    if (isConsequential && seq > 0 && this.consequentialAttempted.has(key)) {
      return { allow: false, code: "NO_RETRY_CONSEQUENTIAL", reason: "Consequential actions are never retried automatically." };
    }
    if (usesElementId && this.navBarrierGeneration !== null && actionDomGeneration !== undefined && actionDomGeneration <= this.navBarrierGeneration) {
      return { allow: false, code: "DOM_INVALIDATED", reason: "Navigation invalidated prior control IDs; observe the window again." };
    }
    if (usesElementId && actionDomGeneration !== undefined && actionDomGeneration !== this.domGeneration) {
      return { allow: false, code: "STALE_DOM_GENERATION", reason: "Window controls changed before this action could run." };
    }
    if (boundWindow && currentWindow && !bindingsMatch(boundWindow, currentWindow)) {
      return { allow: false, code: "WINDOW_MISMATCH", reason: "Target window changed since the action was planned." };
    }
    if (isConsequential && !consequentialAuthorized) {
      return { allow: false, code: "CONSENT_REQUIRED", reason: "Explicit user confirmation is required for this consequential action." };
    }
    return { allow: true, code: "OK", key };
  }

  commit({ runId = "live", planRevision = 0, seq = 0, op = "", isConsequential = false } = {}) {
    const key = makeActionKey({ runId, planRevision, seq });
    if (seq > 0 && !this.executed.has(key)) {
      this.executed.add(key);
      this.executedOrder.push(key);
      if (this.executedOrder.length > this.maxExecutedKeys) {
        const drop = this.executedOrder.shift();
        this.executed.delete(drop);
      }
    }
    if (isConsequential && seq > 0) this.consequentialAttempted.add(key);
    if (isNavigationOp(op)) this.markNavigation();
    return key;
  }
}

class TraceStore {
  constructor({ maxEvents = 400 } = {}) {
    this.maxEvents = maxEvents;
    this.sessionId = crypto.randomUUID();
    this.events = [];
    this.startedAt = new Date().toISOString();
  }

  reset(title = "") {
    this.sessionId = crypto.randomUUID();
    this.startedAt = new Date().toISOString();
    this.events = [];
    if (title) this.record({ kind: "session", summary: `Started: ${title}` });
  }

  record(entry = {}) {
    const event = {
      id: this.events.length + 1,
      ts: new Date().toISOString(),
      kind: String(entry.kind || "event"),
      phase: entry.phase ? String(entry.phase) : undefined,
      summary: String(entry.summary || "").slice(0, 500),
      op: entry.op ? String(entry.op) : undefined,
      target: entry.target ? String(entry.target).slice(0, 160) : undefined,
      outcome: entry.outcome ? String(entry.outcome) : undefined,
      modelMs: Number.isFinite(entry.modelMs) ? Math.round(entry.modelMs) : undefined,
      thinkingMs: Number.isFinite(entry.thinkingMs) ? Math.round(entry.thinkingMs) : undefined,
      toolMs: Number.isFinite(entry.toolMs) ? Math.round(entry.toolMs) : undefined,
      changedTiles: Number.isFinite(entry.changedTiles) ? entry.changedTiles : undefined,
      globalMad: Number.isFinite(entry.globalMad) ? Number(entry.globalMad.toFixed(2)) : undefined,
      imageDeduped: typeof entry.imageDeduped === "boolean" ? entry.imageDeduped : undefined,
      imageBytes: Number.isFinite(entry.imageBytes) ? entry.imageBytes : undefined,
      generation: Number.isFinite(entry.generation) ? entry.generation : undefined,
    };
    this.events.push(event);
    if (this.events.length > this.maxEvents) {
      this.events.splice(0, this.events.length - this.maxEvents);
    }
    return event;
  }

  snapshot() {
    return {
      sessionId: this.sessionId,
      startedAt: this.startedAt,
      count: this.events.length,
      events: this.events.slice(-120),
    };
  }

  toJSON() {
    return JSON.stringify({
      sessionId: this.sessionId,
      startedAt: this.startedAt,
      exportedAt: new Date().toISOString(),
      events: this.events,
    }, null, 2);
  }

  toMarkdown() {
    const lines = [
      `# Kai Live Trace`,
      ``,
      `- **Session ID**: \`${this.sessionId}\``,
      `- **Started**: ${this.startedAt}`,
      `- **Events**: ${this.events.length}`,
      ``,
      `| # | Time | Kind | Summary | Model ms | Think ms | Tool ms | CV Tiles | Deduped | Outcome |`,
      `| --- | --- | --- | --- | ---: | ---: | ---: | ---: | :---: | --- |`,
    ];
    for (const e of this.events) {
      const time = e.ts.slice(11, 19);
      const esc = (s) => String(s ?? "").replace(/\|/g, "\\|").replace(/\r?\n/g, " ");
      lines.push(
        `| ${e.id} | ${time} | ${esc(e.kind)} | ${esc(e.summary)} | ${e.modelMs ?? ""} | ${e.thinkingMs ?? ""} | ${e.toolMs ?? ""} | ${e.changedTiles ?? ""} | ${e.imageDeduped === true ? "yes" : e.imageDeduped === false ? "no" : ""} | ${esc(e.outcome ?? "")} |`,
      );
    }
    return lines.join("\n") + "\n";
  }
}

module.exports = {
  ExecutionGate,
  TraceStore,
  createWindowBinding,
  bindingsMatch,
  isNavigationOp,
  makeActionKey,
};
