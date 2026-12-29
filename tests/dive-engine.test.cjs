const test = require("node:test");
const assert = require("node:assert/strict");
const { ExecutionGate, TraceStore, createWindowBinding } = require("../app/electron/execution-gate.cjs");
const { approvalLabel, requiresApproval, isConsequentialLabel } = require("../app/electron/consent.cjs");
const { CV_W, CV_H, buildFrameFromBitmap, compareFrames, dirtyBboxScreen, ViewBaseline } = require("../app/electron/cv-watch.cjs");
const { validateLoopbackUrl, discoverLocalReflex, queryLocalReflex } = require("../app/electron/local-reflex.cjs");

test("ExecutionGate enforces cancel generation, dedup, DOM invalidation, window binding, and no-retry consequential", () => {
  const gate = new ExecutionGate();
  const winA = createWindowBinding({ hwnd: "100", processName: "notepad", title: "Draft" });
  const winB = createWindowBinding({ hwnd: "200", processName: "chrome", title: "Bank" });

  // Stale cancel generation blocked.
  gate.bumpCancelGeneration();
  assert.equal(gate.check({ actionCancelGeneration: 0 }).code, "STALE_CANCEL_GENERATION");

  // Duplicate action blocked after commit.
  assert.equal(gate.check({ runId: "r1", planRevision: 2, seq: 1 }).allow, true);
  gate.commit({ runId: "r1", planRevision: 2, seq: 1, op: "click" });
  assert.equal(gate.check({ runId: "r1", planRevision: 2, seq: 1 }).code, "DUPLICATE_ACTION");

  // Consequential requires consent and never retries.
  assert.equal(gate.check({ runId: "r1", planRevision: 2, seq: 2, isConsequential: true }).code, "CONSENT_REQUIRED");
  assert.equal(gate.check({ runId: "r1", planRevision: 2, seq: 2, isConsequential: true, consequentialAuthorized: true }).allow, true);
  gate.commit({ runId: "r1", planRevision: 2, seq: 2, op: "invoke", isConsequential: true });
  assert.equal(gate.check({ runId: "r1", planRevision: 2, seq: 2, isConsequential: true, consequentialAuthorized: true }).code, "DUPLICATE_ACTION");

  // Window mismatch blocked.
  assert.equal(gate.check({ boundWindow: winA, currentWindow: winB }).code, "WINDOW_MISMATCH");

  // Navigation barrier invalidates old element IDs until DOM generation bumps.
  gate.commit({ op: "open_url" });
  assert.equal(gate.check({ usesElementId: true, actionDomGeneration: 0 }).code, "DOM_INVALIDATED");
  const nextDom = gate.bumpDomGeneration();
  assert.equal(gate.check({ usesElementId: true, actionDomGeneration: nextDom }).allow, true);
});

test("TraceStore records AttemptSpan metrics and exports valid JSON and Markdown", () => {
  const store = new TraceStore();
  store.reset("Notepad");
  store.record({ kind: "action", op: "click", target: "Save", summary: "click Save", modelMs: 240, thinkingMs: 80, toolMs: 35, changedTiles: 4, imageDeduped: false, outcome: "changed" });
  const snap = store.snapshot();
  assert.equal(snap.count, 2);
  const parsed = JSON.parse(store.toJSON());
  assert.equal(parsed.events.length, 2);
  const md = store.toMarkdown();
  assert.match(md, /# Kai Live Trace/);
  assert.match(md, /click Save/);
  assert.match(md, /240/);
});

test("consent classifier resolves UIA targets and gates consequential/unlabeled actions", () => {
  const snapshot = {
    controls: [
      { id: "c1", name: "Send email", role: "button", x: 0.2, y: 0.2, focused: false },
      { id: "c2", name: "Next page", role: "button", x: 0.5, y: 0.5, focused: false },
      { id: "c3", name: "", role: "button", x: 0.8, y: 0.2, focused: false },
      { id: "c4", name: "Chat message", role: "edit", x: 0.4, y: 0.9, focused: true },
    ],
  };
  assert.equal(isConsequentialLabel("Delete forever"), true);
  assert.equal(isConsequentialLabel("Next page"), false);
  assert.equal(approvalLabel({ op: "invoke", id: "c1" }, snapshot), "Send email");
  assert.equal(approvalLabel({ op: "invoke", id: "c2" }, snapshot), null);
  assert.equal(approvalLabel({ op: "invoke", id: "c3" }, snapshot), "unlabeled control");
  assert.equal(approvalLabel({ op: "click", x: 0.21, y: 0.21 }, snapshot), "Send email");
  assert.equal(approvalLabel({ op: "key", key: "Enter" }, snapshot), "Chat message");
  assert.equal(approvalLabel({ op: "key", key: "Shift+Delete" }, snapshot), "Shift+Delete");
  assert.equal(approvalLabel({ op: "scroll", direction: "down" }, snapshot), null);

  // Default mode "always" confirms everything except zero-side-effect annotate.
  assert.equal(requiresApproval({ op: "invoke", id: "c2" }, snapshot, "always").required, true);
  assert.equal(requiresApproval({ op: "annotate", id: "c2" }, snapshot, "always").required, false);
  // Smart mode skips safe Next page but still confirms Send email & unlabeled button.
  assert.equal(requiresApproval({ op: "invoke", id: "c2" }, snapshot, "smart").required, false);
  assert.equal(requiresApproval({ op: "invoke", id: "c1" }, snapshot, "smart").required, true);
  assert.equal(requiresApproval({ op: "invoke", id: "c3" }, snapshot, "smart").required, true);
});

test("48-tile CV delta detects local changes, computes dirty bbox, and deduplicates unchanged frames", () => {
  const makeBuf = (fill = 20) => Buffer.alloc(CV_W * CV_H * 4, fill);
  const aBuf = makeBuf(30);
  const bBuf = makeBuf(30);
  // Paint a bright 12x9 tile in row 2, col 3 (x: 36..47, y: 18..26) plus neighboring tile.
  for (let y = 18; y < 30; y++) {
    for (let x = 36; x < 54; x++) {
      const idx = (y * CV_W + x) * 4;
      bBuf[idx] = 240; bBuf[idx + 1] = 240; bBuf[idx + 2] = 240; bBuf[idx + 3] = 255;
    }
  }
  const f1 = buildFrameFromBitmap(aBuf, { hwnd: "1", bounds: { left: 0, top: 0, width: 800, height: 600 } });
  const f2 = buildFrameFromBitmap(bBuf, { hwnd: "1", bounds: { left: 0, top: 0, width: 800, height: 600 } });
  const same = compareFrames(f1, f1);
  assert.equal(same.isVisualChange, false);
  assert.equal(same.changedTiles, 0);

  const diff = compareFrames(f1, f2);
  assert.equal(diff.isVisualChange, true);
  assert.equal(diff.isWidespread, false);
  assert.ok(diff.changedTiles >= 2);
  const bbox = dirtyBboxScreen(diff, f2.bounds, 10);
  assert.ok(bbox && bbox.width > 0 && bbox.height > 0 && bbox.left >= 0);

  const baseline = new ViewBaseline();
  const r1 = baseline.update(f1, "imgA", [{ id: "c1", role: "button", name: "Ok", actions: ["invoke"] }]);
  assert.equal(r1.deduped, false);
  const r2 = baseline.update(f1, "imgA", [{ id: "c1", role: "button", name: "Ok", actions: ["invoke"] }]);
  assert.equal(r2.deduped, true);
  const r3 = baseline.update(f2, "imgB", [{ id: "c1", role: "button", name: "Ok", actions: ["invoke"] }]);
  assert.equal(r3.deduped, false);
});

test("local reflex restricts endpoints to loopback and fails gracefully when unconfigured", async () => {
  assert.equal(validateLoopbackUrl("http://127.0.0.1:8080/"), "http://127.0.0.1:8080");
  assert.equal(validateLoopbackUrl("http://localhost:8081"), "http://localhost:8081");
  assert.equal(validateLoopbackUrl("https://evil.example.com"), "");
  assert.equal(discoverLocalReflex({ endpoint: "" }).configured, false);
  const miss = await queryLocalReflex({ endpoint: "https://example.com" });
  assert.equal(miss.ok, false);
  assert.equal(miss.fallback, true);

  const hit = await queryLocalReflex({
    endpoint: "http://127.0.0.1:8080",
    systemPrompt: "RIL",
    grammar: "root ::= 'stop!' '»'",
    goal: "stop",
    controlsSummary: "",
    fetchFn: async () => ({ ok: true, json: async () => ({ content: "stop!" }) }),
  });
  assert.equal(hit.ok, true);
  assert.equal(hit.raw, "«stop!»");
});
