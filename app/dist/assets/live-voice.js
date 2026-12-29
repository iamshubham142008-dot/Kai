const sampleRate = 16000;
const frameSize = 1024;
const framesIn = (seconds) => Math.ceil(seconds * sampleRate / frameSize);
const preRollFrames = framesIn(0.25);
const endSilenceFrames = framesIn(0.7);
const minimumSpeechFrames = framesIn(0.12);
const maximumClipFrames = framesIn(25);
const defaultPartialIntervalFrames = framesIn(0.9);
const maxPartialClipFrames = framesIn(5);

function speechDetector(setting) {
  const threshold = Number(setting) > 0 ? Number(setting) : 0.014;
  let frames = [];
  let noiseFloor = 0.004;
  let speechFrames = 0;
  let silenceFrames = 0;
  let framesSincePartial = 0;
  return (samples, { allowPartial = false, partialIntervalFrames = defaultPartialIntervalFrames } = {}) => {
    let sum = 0;
    let squareSum = 0;
    for (const sample of samples) {
      sum += sample;
      squareSum += sample * sample;
    }
    const rms = Math.sqrt(Math.max(0, squareSum / samples.length - (sum / samples.length) ** 2));
    const speech = rms > Math.min(0.08, Math.max(0.0045, noiseFloor * 2.6, threshold * 0.55));
    if (speech) {
      speechFrames++;
      silenceFrames = 0;
      framesSincePartial++;
    } else {
      silenceFrames++;
      if (!speechFrames) noiseFloor = noiseFloor * 0.94 + rms * 0.06;
    }

    frames.push(Float32Array.from(samples));
    if (!speechFrames) {
      if (frames.length > preRollFrames) frames.shift();
      return null;
    }

    // Opt-in mid-speech partial snapshot for ~3-word streaming steering.
    if (
      allowPartial &&
      speechFrames >= minimumSpeechFrames &&
      silenceFrames < endSilenceFrames &&
      framesSincePartial >= partialIntervalFrames
    ) {
      framesSincePartial = 0;
      const start = Math.max(0, frames.length - maxPartialClipFrames);
      return { kind: "partial", clip: frames.slice(start) };
    }

    if (silenceFrames < endSilenceFrames && frames.length < maximumClipFrames) return null;

    const clip = speechFrames >= minimumSpeechFrames
      ? frames.slice(0, frames.length - Math.max(0, silenceFrames - preRollFrames))
      : null;
    frames = [];
    speechFrames = 0;
    silenceFrames = 0;
    framesSincePartial = 0;
    return clip ? { kind: "final", clip } : null;
  };
}

function encodeClip(frames, env) {
  let bytes = "";
  for (const frame of frames) {
    for (const sample of frame) {
      const value = Math.round(Math.max(-1, Math.min(1, sample)) * 32767);
      bytes += String.fromCharCode(value & 0xff, (value >> 8) & 0xff);
    }
  }
  return env.btoa(bytes);
}

function closeStream(stream) {
  for (const track of stream?.getTracks() ?? []) {
    track.onended = null;
    track.stop();
  }
}

async function openMicrophone(mediaDevices, deviceId) {
  const audio = {
    echoCancellation: true,
    noiseSuppression: true,
    autoGainControl: true,
    channelCount: { ideal: 1 },
  };
  try {
    return await mediaDevices.getUserMedia({ audio: deviceId ? { ...audio, deviceId: { exact: deviceId } } : audio });
  } catch (error) {
    if (!deviceId || !["OverconstrainedError", "NotFoundError"].includes(error.name)) throw error;
    return mediaDevices.getUserMedia({ audio });
  }
}

function errorMessage(error) {
  return String(error?.message || "Voice steering could not start.")
    .replace(/^Error invoking remote method '[^']+': Error: /, "");
}

export function createVoiceSteering(env) {
  let getSettings;
  let current = null;
  let deviceTransition = Promise.resolve();
  const bridge = env.kai;

  function finish(session, status, deviceAlreadyOff = false) {
    if (current !== session) return deviceTransition;
    current = null;
    session.unlisten?.();
    if (session.transcription) bridge.call("cancel", {}, session.transcription).catch(() => {});
    if (session.partialTranscription) bridge.call("cancel", {}, session.partialTranscription).catch(() => {});
    if (session.processor) session.processor.onaudioprocess = null;
    closeStream(session.stream);
    if (session.context) session.context.close().catch(() => {});
    deviceTransition = deviceTransition.then(() => {
      if (session.deviceOn && !deviceAlreadyOff) return bridge.call("device", { name: "microphone", on: false });
    }).catch(() => {});
    session.onState(status);
    return deviceTransition;
  }

  async function transcribePartial(session, clip) {
    if (current !== session || session.transcription || session.partialTranscription) return;
    try {
      const id = env.crypto.randomUUID();
      session.partialTranscription = id;
      const config = getSettings?.()?.config || session.config;
      const result = await bridge.call("stt", {
        data: encodeClip(clip, env),
        language: config.sttLang || "auto",
        task: config.sttTask || "transcribe",
        sttModel: config.sttModel || "small",
        meta: true,
      }, id);
      if (current !== session) return;
      session.partialTranscription = null;
      const text = (typeof result === "string" ? result : result?.text || "").trim();
      if (text && !session.transcription) session.onPartial?.(text);
    } catch {
      if (session.partialTranscription) session.partialTranscription = null;
    }
  }

  async function transcribe(session, clip) {
    try {
      if (session.partialTranscription) {
        const stale = session.partialTranscription;
        session.partialTranscription = null;
        bridge.call("cancel", {}, stale).catch(() => {});
      }
      const id = env.crypto.randomUUID();
      session.transcription = id;
      const config = getSettings?.()?.config || session.config;
      const request = bridge.call("stt", {
        data: encodeClip(clip, env),
        language: config.sttLang || "auto",
        task: config.sttTask || "transcribe",
        sttModel: config.sttModel || "small",
        meta: true,
      }, id);
      session.onState("Transcribing…");
      const result = await request;
      if (current !== session) return;
      session.transcription = null;
      const text = (typeof result === "string" ? result : result?.text || "").trim();
      if (text) session.onText(text);
      if (current === session) session.onState("Listening…");
    } catch (error) {
      session.transcription = null;
      if (current === session) finish(session, errorMessage(error));
    }
  }

  async function start(onText, onState, options = {}) {
    if (current) return false;
    const session = {
      onText,
      onState,
      onPartial: typeof options?.onPartial === "function" ? options.onPartial : null,
      partialEnabled: options?.partialEnabled === true && typeof options?.onPartial === "function",
      partialIntervalFrames: Number(options?.partialIntervalFrames) > 0
        ? Number(options.partialIntervalFrames)
        : defaultPartialIntervalFrames,
    };
    current = session;
    try {
      onState("Opening microphone…");
      if (current !== session) return false;
      const settings = getSettings?.();
      if (!settings) throw Error("Kai voice settings are still loading.");
      if (!settings.config?.microphone) throw Error("Allow microphone access in Settings → Privacy first.");
      if (!settings.ready) throw Error("Download a Whisper model in Settings → Voice first.");
      if (settings.micBusy) throw Error("Turn off the active microphone before starting Voice steering.");
      session.config = settings.config;
      session.unlisten = bridge.listen((event) => {
        if (event.event === "sensors" && event.sensors?.mic === false && session.deviceOn) {
          finish(session, "Microphone off.", true);
        } else if (["hide", "stopTask", "liveStopped"].includes(event.event) ||
          (event.event === "configChanged" && event.config?.microphone === false)) {
          finish(session, "Microphone off.");
        }
      });

      const activate = deviceTransition.then(async () => {
        if (current !== session) return;
        await bridge.call("device", { name: "microphone", on: true });
        session.deviceOn = true;
      });
      deviceTransition = activate.catch(() => {});
      await activate;
      if (current !== session) return false;
      const stream = await openMicrophone(env.navigator.mediaDevices, settings.config.mic);
      if (current !== session) {
        closeStream(stream);
        return false;
      }
      session.stream = stream;
      for (const track of stream.getTracks()) {
        track.onended = () => finish(session, "The microphone disconnected.");
      }
      const context = session.context = new env.AudioContext({ sampleRate });
      const processor = session.processor = context.createScriptProcessor(frameSize, 1, 1);
      const source = context.createMediaStreamSource(stream);
      const mute = context.createGain();
      mute.gain.value = 0;
      source.connect(processor);
      processor.connect(mute);
      mute.connect(context.destination);
      await context.resume();
      if (current !== session) return false;

      const detectSpeech = speechDetector(settings.config.threshold);
      processor.onaudioprocess = (event) => {
        if (current !== session || session.transcription) return;
        const result = detectSpeech(event.inputBuffer.getChannelData(0), {
          allowPartial: session.partialEnabled && !session.partialTranscription,
          partialIntervalFrames: session.partialIntervalFrames,
        });
        if (!result) return;
        if (result.kind === "partial") void transcribePartial(session, result.clip);
        else void transcribe(session, result.clip);
      };
      onState("Listening…");
      return current === session;
    } catch (error) {
      if (current === session) await finish(session, errorMessage(error));
      return false;
    }
  }

  return {
    configure(settings) { getSettings = settings; },
    get active() { return current !== null; },
    start,
    stop() { return current ? finish(current, "Microphone off.") : deviceTransition; },
  };
}

if (typeof window !== "undefined") {
  window.kaiVoiceSteer = createVoiceSteering(window);
  window.addEventListener("pagehide", () => window.kaiVoiceSteer.stop());
}
