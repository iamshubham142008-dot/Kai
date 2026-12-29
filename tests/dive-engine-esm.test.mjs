import assert from "node:assert/strict";
import test from "node:test";
import { StreamingActionParser } from "../app/dist/assets/stream-parser.js";
import { RilStreamParser, parseReflexRil } from "../app/dist/assets/ril.js";
import { ThoughtSpeculator } from "../app/dist/assets/thought-spec.js";
import { IncrementalWordSteerer, classifySpeechSignal } from "../app/dist/assets/live-steerer.js";
import { LiveAgenda, clearsStackOnReplace, isEphemeralGoal } from "../app/dist/assets/live-agenda.js";
import { routeLocalLiveCommand } from "../app/dist/assets/live-local.js";

test("StreamingActionParser emits step 1 before step 2 arrives and blocks bad ops/trailing text", () => {
  const parser = new StreamingActionParser({ stepsFirst: true });
  const first = parser.pushChunk('{"steps":[{"op":"click","id":"c1"},');
  assert.equal(first.length, 1);
  assert.equal(first[0].type, "action");
  assert.equal(first[0].action.id, "c1");

  const second = parser.pushChunk('{"op":"done","summary":"All set"}]}');
  assert.equal(second.length, 1);
  assert.equal(second[0].type, "terminal");
  assert.equal(second[0].action.op, "done");

  const trailing = parser.pushChunk("malicious trailing text");
  assert.equal(trailing[0].type, "rejected");

  const badOp = new StreamingActionParser();
  const rej = badOp.pushChunk('{"op":"exec_shell","cmd":"rm -rf /"}');
  assert.equal(rej[0].type, "rejected");
});

test("RilStreamParser parses split UTF-8 chunks, live type chunks, confirm, and escalate", () => {
  const p = new RilStreamParser();
  const e1 = p.pushChunk("«click!c12>type!\"hi");
  assert.equal(e1.some((e) => e.type === "action" && e.action.op === "click" && e.action.id === "c12"), true);
  assert.equal(e1.filter((e) => e.type === "type_chunk").map((e) => e.text).join(""), "hi");
  const e2 = p.pushChunk(' there">key!enter»');
  assert.equal(e2.some((e) => e.type === "action" && e.action.op === "type" && e.action.text === "hi there"), true);
  assert.equal(e2.some((e) => e.type === "action" && e.action.op === "key" && e.action.key === "Enter"), true);

  const esc = parseReflexRil('«escalate!vision,"canvas drawing"»');
  assert.equal(esc.kind, "escalate");
  assert.equal(esc.target, "vision");

  const conf = parseReflexRil("«confirm!click,c19»");
  assert.equal(conf.kind, "actions");
  assert.equal(conf.actions[0].confirm, true);
  assert.equal(parseReflexRil("«wait_speech!»").kind, "wait_speech");
});

test("ThoughtSpeculator pre-glides on UIA IDs/labels and gates reversible nav on non-hedged sentences", () => {
  const obs = {
    controls: [
      { id: "c12", name: "Submit Query", role: "button", x: 0.7, y: 0.3 },
      { id: "c4", name: "Cancel", role: "button", x: 0.2, y: 0.3 },
    ],
  };
  const spec = new ThoughtSpeculator({ allowReversibleNav: true });
  const h1 = spec.pushThought("I should click c12 next.", obs);
  assert.equal(h1[0].type, "preGlide");
  assert.equal(h1[0].id, "c12");

  const hedged = spec.pushThought("Maybe open https://example.com instead.", obs);
  assert.equal(hedged.some((h) => h.type === "reversibleNav"), false);

  const committed = spec.pushThought("Open https://github.com/AliSharjeell/BUADive.", obs);
  assert.equal(committed.some((h) => h.type === "reversibleNav" && h.action.op === "open_url"), true);
});

test("IncrementalWordSteerer handles ~3-word partials, incomplete lead-ins, equal-length edits, and multilingual stops", () => {
  assert.equal(classifySpeechSignal("stop"), "stop");
  assert.equal(classifySpeechSignal("रोको"), "stop");
  assert.equal(classifySpeechSignal("стоп"), "stop");
  assert.equal(classifySpeechSignal("berhenti"), "stop");
  assert.equal(classifySpeechSignal("توقف"), "stop");
  assert.equal(classifySpeechSignal("thank you"), "courtesy");

  const s = new IncrementalWordSteerer({ stride: 3 });
  assert.equal(s.onPartial("can you open").type, "none");
  const p1 = s.onPartial("open youtube and");
  assert.equal(p1.type, "partial");
  assert.equal(p1.isInitial, true);
  // Fewer than stride words without an equal-length change should stay buffered.
  assert.equal(s.onPartial("open youtube").type, "partial"); // complete 2-word shortcut fires early
  const rev = s.onPartial("open spotify and");
  assert.equal(rev.type, "partial");
  assert.equal(rev.revised, true);
  assert.ok(rev.intentGeneration > p1.intentGeneration);
  assert.equal(s.onPartial("open spotify and play").type, "none"); // +1 word waits for stride 3
  const fin = s.onFinal("open spotify and");
  assert.equal(fin.utteranceEnd, true);
  assert.equal(fin.textChanged, false);
});

test("LiveAgenda pauses/resumes LIFO, skips ephemeral chatter, and guards destructive goals across windows", () => {
  assert.equal(isEphemeralGoal("thank you"), true);
  assert.equal(isEphemeralGoal("bro"), true);
  assert.equal(isEphemeralGoal("draw a red house"), false);
  assert.equal(clearsStackOnReplace("scratch that, open notepad"), true);

  const agenda = new LiveAgenda();
  assert.equal(agenda.push({ goal: "bro", windowId: "w1" }), false);
  assert.equal(agenda.push({ goal: "draw a red house", windowId: "w1" }), true);
  assert.equal(agenda.push({ goal: "delete old drafts", windowId: "w1" }), true);
  // Destructive goal skipped if resuming in unrelated window w2.
  const resumed = agenda.popForResume({ currentWindowId: "w2" });
  assert.equal(resumed.goal, "draw a red house");
  assert.equal(agenda.depth, 0);
});

test("routeLocalLiveCommand handles instant scroll, keys, annotations, apps, and multilingual stops", () => {
  assert.equal(routeLocalLiveCommand("scroll down").action.direction, "down");
  assert.equal(routeLocalLiveCommand("press enter").action.key, "Enter");
  assert.equal(routeLocalLiveCommand("open calculator").app, "calculator");
  assert.equal(routeLocalLiveCommand("stop").op, "stop");
  assert.equal(routeLocalLiveCommand("hide notch").op, "hide_notch");
  const ann = routeLocalLiveCommand("show me where Save is", {
    controls: [{ id: "c7", name: "Save", role: "button", x: 0.4, y: 0.5 }],
  });
  assert.equal(ann.kind, "annotate");
  assert.equal(ann.control.id, "c7");
});
