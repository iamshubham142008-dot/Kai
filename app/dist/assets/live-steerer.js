// Adaptive ~3-word mid-speech IncrementalWordSteerer with monotonic intent_generation fencing.
// Supports English, Hinglish, Hindi, Russian, Indonesian, and Arabic immediate stop/control phrases.

const STOP_RE = /^(?:stop(?: live(?: session)?| the session| the task| everything| now)?|take over|cancel|abort|ruko|band karo|ruk jao|रोको|बंद करो|стоп|остановись|berhenti|stop dulu|hentikan|batal|توقف|قف)$/i;
const PAUSE_RE = /^(?:pause(?: (?:the )?(?:goal|task|run))?|hold on|wait(?: a sec(?:ond)?)?|ruko zara|ek second|thoda ruko|पॉज|रुक जाओ)$/i;
const RESUME_RE = /^(?:resume|continue|carry on|go ahead|aage badho|chalu karo|जारी रखो)(?: (?:the )?(?:goal|task|run))?$/i;
const HOLD_PREFIX_RE = /^(?:wait|actually|no wait|hold on|never mind|ruko|nahi ruko)\b/i;
const PREPARE_FILLER_RE = /^(?:uh+|um+|hmm+|okay so|ok so|hey kai|accha)\b/i;
const CLEAR_STACK_RE = /\b(?:scratch that|never mind|nevermind|forget (?:that|it|the previous task)|leave that|scrap (?:that|it)|don'?t do the previous task|batalkan|chhod do|rehne do)\b/i;
const COURTESY_RE = /^(?:thanks?|thank you|shukriya|dhanyavaad|ok(?:ay)?|cool|nice|great|got it|bro|yaar|hi|hello|hey)[.!?\s]*$/i;
const INCOMPLETE_LEAD_RE = /^(?:(?:can|could|would) you\s+)?(?:open|go to|find|search|draw(?: me)?|type|write|click|press|scroll|show me(?: where)?|set)\s*(?:a|an|the|my|to|for|in|on)?$/i;
const TWO_WORD_COMPLETE_RE = /^(?:scroll (?:up|down)|open (?:calculator|notepad|downloads|files|browser|settings|youtube|gmail|github)|press (?:enter|tab|escape|space)|hide notch|show notch|stop listening)$/i;

function normalizeWords(text) {
  return String(text || "")
    .trim()
    .toLowerCase()
    .replace(/^kai[,\s]+/, "")
    .replace(/[^\p{L}\p{N}\s'+-]/gu, " ")
    .split(/\s+/)
    .filter(Boolean);
}

export function classifySpeechSignal(raw) {
  const cleaned = String(raw || "").trim().replace(/[.!?]+$/, "").replace(/^kai[,\s]+/i, "").trim();
  if (!cleaned) return "empty";
  if (STOP_RE.test(cleaned)) return "stop";
  if (PAUSE_RE.test(cleaned)) return "pause";
  if (RESUME_RE.test(cleaned)) return "resume";
  if (CLEAR_STACK_RE.test(cleaned)) return "clear_stack";
  if (COURTESY_RE.test(cleaned)) return "courtesy";
  if (HOLD_PREFIX_RE.test(cleaned) && normalizeWords(cleaned).length <= 4) return "hold";
  if (PREPARE_FILLER_RE.test(cleaned) && normalizeWords(cleaned).length <= 3) return "prepare";
  return "speech";
}

export class IncrementalWordSteerer {
  constructor({ stride = 3 } = {}) {
    this.stride = Math.max(1, stride);
    this.lastSteeredWords = [];
    this.prevWords = [];
    this.stablePrefixWords = [];
    this.hasStarted = false;
    this.revision = 0;
    this.intentGeneration = 0;
    this.preparedEmitted = false;
  }

  reset() {
    this.lastSteeredWords = [];
    this.prevWords = [];
    this.stablePrefixWords = [];
    this.hasStarted = false;
    this.revision = 0;
    this.preparedEmitted = false;
  }

  onPartial(rawText) {
    const full = String(rawText || "").trim();
    if (!full) return { type: "none", signal: "empty", intentGeneration: this.intentGeneration };
    const signal = classifySpeechSignal(full);
    if (signal === "stop") {
      this.revision += 1;
      this.intentGeneration += 1;
      return { type: "stop", signal, raw: full, revision: this.revision, intentGeneration: this.intentGeneration };
    }
    if (signal === "pause" || signal === "hold") {
      this.revision += 1;
      this.intentGeneration += 1;
      return { type: "hold", signal, raw: full, revision: this.revision, intentGeneration: this.intentGeneration };
    }
    if (signal === "resume") {
      this.revision += 1;
      return { type: "resume", signal, raw: full, revision: this.revision, intentGeneration: this.intentGeneration };
    }
    if (signal === "clear_stack") {
      this.revision += 1;
      this.intentGeneration += 1;
      return { type: "clear_stack", signal, raw: full, revision: this.revision, intentGeneration: this.intentGeneration };
    }
    if (signal === "courtesy") {
      return { type: "none", signal, raw: full, intentGeneration: this.intentGeneration };
    }
    if (signal === "prepare") {
      if (this.preparedEmitted) return { type: "none", signal, raw: full, intentGeneration: this.intentGeneration };
      this.preparedEmitted = true;
      return { type: "prepare", signal, raw: full, intentGeneration: this.intentGeneration };
    }

    const words = normalizeWords(full);
    if (!words.length) return { type: "none", signal, intentGeneration: this.intentGeneration };

    // Track longest stable common prefix with prior hypothesis.
    const commonLen = Math.min(this.prevWords.length, words.length);
    let prefixLen = 0;
    while (prefixLen < commonLen && this.prevWords[prefixLen] === words[prefixLen]) prefixLen += 1;
    this.stablePrefixWords = words.slice(0, prefixLen);
    this.prevWords = words;

    // Hold incomplete lead-ins ("can you open", "draw me a").
    if (INCOMPLETE_LEAD_RE.test(words.join(" "))) {
      return { type: "none", signal, intentGeneration: this.intentGeneration };
    }

    // Detect mid-sentence target revision (equal-length OR prefix-changing, e.g. "open youtube" -> "open spotify and").
    const divergeIdx = this.hasStarted
      ? this.lastSteeredWords.findIndex((w, i) => i < words.length && words[i] !== w)
      : -1;
    const targetRevised = divergeIdx !== -1;

    const newWordCount = words.length - this.lastSteeredWords.length;
    const isCompleteTwoWord = TWO_WORD_COMPLETE_RE.test(words.join(" "));
    if (!targetRevised && !isCompleteTwoWord && newWordCount < this.stride) {
      return { type: "none", signal, intentGeneration: this.intentGeneration };
    }

    const delta = targetRevised
      ? words.slice(divergeIdx).join(" ") || full
      : words.slice(this.lastSteeredWords.length).join(" ");
    const isInitial = !this.hasStarted;
    this.hasStarted = true;
    this.lastSteeredWords = words;
    this.revision += 1;
    this.intentGeneration += 1;
    return {
      type: "partial",
      signal,
      full,
      delta,
      wordCount: words.length,
      isInitial,
      revised: targetRevised,
      revision: this.revision,
      intentGeneration: this.intentGeneration,
    };
  }

  onFinal(rawText) {
    const full = String(rawText || "").trim();
    const signal = classifySpeechSignal(full);
    const words = normalizeWords(full);
    const textChanged = words.join(" ") !== this.lastSteeredWords.join(" ");
    const isInitial = !this.hasStarted;
    this.revision += 1;
    if (textChanged && full && signal !== "courtesy") this.intentGeneration += 1;
    const out = {
      type: "finalize",
      utteranceEnd: true,
      signal,
      full,
      delta: textChanged ? full : null,
      wordCount: words.length,
      isInitial,
      textChanged,
      revision: this.revision,
      intentGeneration: this.intentGeneration,
    };
    this.reset();
    return out;
  }
}
