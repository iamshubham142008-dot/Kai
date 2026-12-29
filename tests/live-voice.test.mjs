import assert from "node:assert/strict";
import test from "node:test";
import { createVoiceSteering } from "../app/dist/assets/live-voice.js";

function deferred() {
  let resolve;
  const promise = new Promise((done) => { resolve = done; });
  return { promise, resolve };
}

function setup({ activate, capture, settings = {}, transcribe } = {}) {
  const calls = [];
  const states = [];
  const transcripts = [];
  const track = { stop() { this.stopped = true; } };
  const stream = { getTracks: () => [track] };
  const processor = { connect() {} };
  let listener;
  let contextClosed = false;
  let nextId = 0;
  class AudioContext {
    constructor(options) { assert.equal(options.sampleRate, 16000); }
    createMediaStreamSource() { return { connect() {} }; }
    createScriptProcessor() { return processor; }
    createGain() { return { gain: {}, connect() {} }; }
    async resume() {}
    async close() { contextClosed = true; }
  }
  const voice = createVoiceSteering({
    AudioContext,
    btoa,
    crypto: { randomUUID: () => `clip-${++nextId}` },
    kai: {
      listen(callback) { listener = callback; return () => { listener = null; }; },
      async call(op, args, id) {
        calls.push({ op, args, id });
        if (op === "stt") return transcribe(args);
        if (op === "device" && args.on) return activate?.();
      },
    },
    navigator: { mediaDevices: { async getUserMedia() { return capture ? capture(stream) : stream; } } },
  });
  voice.configure(() => ({
    ready: true,
    config: { microphone: true, sttLang: "hi", sttTask: "translate", sttModel: "base" },
    ...settings,
  }));
  const emit = (level, count) => {
    const samples = Float32Array.from({ length: 1024 }, (_, i) => i % 2 ? level : -level);
    for (let frame = 0; frame < count; frame++) {
      processor.onaudioprocess({ inputBuffer: { getChannelData: () => samples } });
    }
  };
  const utterance = () => { emit(0.04, 10); emit(0, 15); };
  return {
    voice, calls, states, transcripts, utterance, emit, track, processor,
    send: (event) => listener?.(event),
    isClosed: () => contextClosed,
    start: () => voice.start((value) => transcripts.push(value), (state) => states.push(state)),
  };
}

const nextTurn = () => new Promise((resolve) => setImmediate(resolve));

test("ignores silence and a short impulse, then recognizes repeated utterances one at a time", async () => {
  const pending = deferred();
  let count = 0;
  const { voice, start, calls, states, transcripts, utterance, emit } = setup({
    transcribe: () => ++count === 1 ? pending.promise : { text: " second " },
  });
  assert.equal(await start(), true);
  emit(0.002, 50);
  emit(0.05, 1);
  emit(0, 15);
  assert.equal(calls.filter(({ op }) => op === "stt").length, 0);

  utterance();
  const { args, id } = calls.find(({ op }) => op === "stt");
  assert.equal(id, "clip-1");
  assert.equal(args.language, "hi");
  assert.equal(args.task, "translate");
  assert.equal(args.sttModel, "base");
  const pcm = Buffer.from(args.data, "base64");
  assert.ok(pcm.length >= 10 * 1024 * 2);
  assert.ok(pcm.includes(Buffer.from([0x1f, 0x05])));
  utterance();
  assert.equal(calls.filter(({ op }) => op === "stt").length, 1);
  pending.resolve({ text: " first " });
  await nextTurn();

  utterance();
  await nextTurn();
  assert.deepEqual(transcripts, ["first", "second"]);
  assert.deepEqual(states, ["Opening microphone…", "Listening…", "Transcribing…", "Listening…", "Transcribing…", "Listening…"]);
  await voice.stop();
});

test("stopping during activation releases the sensor without opening the microphone", async () => {
  const activation = deferred();
  const { voice, start, calls } = setup({
    activate: () => activation.promise,
    capture: () => assert.fail("Stopped sessions cannot start a capture"),
  });
  const started = start();
  await nextTurn();
  const stopped = voice.stop();
  activation.resolve();
  assert.equal(await started, false);
  await stopped;
  assert.deepEqual(calls.map(({ args }) => args.on), [true, false]);
});

test("a stream that opens after stop is immediately closed", async () => {
  const opening = deferred();
  const { voice, start, track } = setup({ capture: async (stream) => { await opening.promise; return stream; } });
  const started = start();
  await nextTurn();
  await voice.stop();
  opening.resolve();
  assert.equal(await started, false);
  assert.equal(track.stopped, true);
});

test("sensor revocation cancels pending speech and discards late transcripts", async () => {
  const pending = deferred();
  const { voice, start, calls, states, transcripts, utterance, send, track, processor, isClosed } = setup({ transcribe: () => pending.promise });
  await start();
  utterance();
  send({ event: "sensors", sensors: { mic: false } });
  pending.resolve({ text: "late command" });
  await nextTurn();
  assert.equal(voice.active, false);
  assert.equal(track.stopped, true);
  assert.equal(processor.onaudioprocess, null);
  assert.equal(isClosed(), true);
  assert.equal(states.at(-1), "Microphone off.");
  assert.deepEqual(transcripts, []);
  assert.deepEqual(calls.map(({ op, id }) => [op, id]), [["device", undefined], ["stt", "clip-1"], ["cancel", "clip-1"]]);
});

test("permission, model availability, and an existing microphone session gate capture", async () => {
  for (const [settings, message] of [
    [{ config: {} }, /Allow microphone access/],
    [{ ready: false }, /Download a Whisper model/],
    [{ micBusy: true }, /Turn off the active microphone/],
  ]) {
    const { voice, start, calls, states } = setup({ settings });
    assert.equal(await start(), false);
    assert.equal(voice.active, false);
    assert.match(states.at(-1), message);
    assert.deepEqual(calls, []);
  }
});
