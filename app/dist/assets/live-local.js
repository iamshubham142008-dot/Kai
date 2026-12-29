// 0-ms Local Fast Command Router for Kai Live (no LLM turn required).
// Handles immediate stop/pause/resume/stack/scroll/key/annotate/app commands in English, Hinglish,
// Hindi, Russian, Indonesian, and Arabic.

const KEY_WORDS = {
  enter: "Enter", return: "Enter", tab: "Tab", space: "Space",
  backspace: "Backspace", delete: "Delete", home: "Home", end: "End",
  "page up": "PageUp", "page down": "PageDown", pageup: "PageUp", pagedown: "PageDown",
  "arrow up": "ArrowUp", "arrow down": "ArrowDown", "arrow left": "ArrowLeft", "arrow right": "ArrowRight",
  up: "ArrowUp", down: "ArrowDown", left: "ArrowLeft", right: "ArrowRight",
};

const APP_MAP = {
  calculator: "calculator", calc: "calculator", "कैलकुलेटर": "calculator", "калькулятор": "calculator", "الحاسبة": "calculator",
  notepad: "notepad", notes: "notepad",
  downloads: "downloads", "file explorer": "explorer", explorer: "explorer", files: "explorer",
  browser: "browser", edge: "edge", chrome: "chrome", brave: "brave",
  settings: "settings", terminal: "terminal",
};

function findBestControl(controls, query) {
  const needle = String(query || "").trim().toLowerCase().replace(/^["']|["']$/g, "");
  if (!needle || !Array.isArray(controls)) return null;
  const exact = controls.filter((c) => String(c.name || "").trim().toLowerCase() === needle);
  if (exact.length === 1) return exact[0];
  const contains = controls.filter((c) => String(c.name || "").toLowerCase().includes(needle));
  if (contains.length === 1) return contains[0];
  return null;
}

export function routeLocalLiveCommand(rawText, observation = null) {
  const raw = String(rawText || "").trim();
  const clean = raw.toLowerCase().replace(/[.!?]+$/, "").replace(/^kai[,\s]+/, "").trim();
  if (!clean) return null;

  // Immediate session / app meta controls.
  if (/^(?:stop(?: live(?: session)?| the session| the task)?|take over|cancel|abort|ruko|रोको|стоп|berhenti|hentikan|batal|توقف)$/i.test(clean)) {
    return { kind: "meta", op: "stop", summary: "Stopped live session (0 ms local)." };
  }
  if (/^(?:pause(?: (?:the )?(?:goal|task|run))?|hold on|wait|पॉज)$/i.test(clean)) {
    return { kind: "meta", op: "pause", summary: "Paused live goal (0 ms local)." };
  }
  if (/^(?:resume|continue)(?: (?:the )?(?:goal|task|run))?$/i.test(clean)) {
    return { kind: "meta", op: "resume", summary: "Resuming live goal (0 ms local)." };
  }
  if (/^(?:scratch that|never mind|nevermind|forget that|leave that|batalkan)$/i.test(clean)) {
    return { kind: "meta", op: "clear_stack", summary: "Cleared paused task stack (0 ms local)." };
  }
  if (/^(?:don'?t do the previous task|drop previous task)$/i.test(clean)) {
    return { kind: "meta", op: "drop_prev", summary: "Dropped most recent paused task (0 ms local)." };
  }
  if (/^(?:hide (?:the )?notch|sembunyikan notch)$/i.test(clean)) {
    return { kind: "meta", op: "hide_notch", summary: "Hidden floating notch." };
  }
  if (/^(?:show (?:the )?notch|tampilkan notch)$/i.test(clean)) {
    return { kind: "meta", op: "show_notch", summary: "Shown floating notch." };
  }
  if (/^(?:stop listening|berhenti mendengarkan)$/i.test(clean)) {
    return { kind: "meta", op: "stop_listening", summary: "Turned off voice steering." };
  }

  // Scrolling (0 ms local).
  if (/^(?:can you\s+)?(?:scroll|go|more|move)\s+down(?:\s+please)?$|^neeche (?:scroll )?karo$|^прокрути вниз$|^انزل لتحت$/i.test(clean)) {
    return { kind: "action", action: { op: "scroll", direction: "down" }, summary: "Scrolled down (0 ms local)." };
  }
  if (/^(?:can you\s+)?(?:scroll|go|more|move)\s+up(?:\s+please)?$|^upar (?:scroll )?karo$|^прокрути вверх$/i.test(clean)) {
    return { kind: "action", action: { op: "scroll", direction: "up" }, summary: "Scrolled up (0 ms local)." };
  }

  // Single key presses.
  const keyMatch = clean.match(/^(?:press|hit|tap)\s+(?:the\s+)?([a-z ]+?)(?:\s+key)?$/i);
  if (keyMatch && KEY_WORDS[keyMatch[1].trim()]) {
    const key = KEY_WORDS[keyMatch[1].trim()];
    return { kind: "action", action: { op: "key", key }, summary: `Pressed ${key} (0 ms local).` };
  }

  // "Show me where X is" / "Where is X?" -> click-through overlay annotation!
  const whereMatch = raw.match(/^(?:show me where|where is|highlight|point to|find)\s+["']?(.+?)["']?(?:\s+(?:is|button|field|link))?[?!.]*$/i);
  if (whereMatch && observation?.controls?.length) {
    const target = findBestControl(observation.controls, whereMatch[1]);
    if (target) {
      return {
        kind: "annotate",
        control: target,
        summary: `Highlighted “${target.name || target.role}” (0 ms local).`,
      };
    }
  }

  // App / folder launches (delegated to existing safe launcher / policy).
  const openMatch = clean.match(/^(?:open|launch|khol do|открой|افتح)\s+(?:my\s+)?(?:file explorer and go to\s+)?(.+?)$/i);
  if (openMatch) {
    const key = openMatch[1].trim().replace(/\s+(?:please|pls|app|bro|yaar)$/i, "");
    const mapped = APP_MAP[key];
    if (mapped) {
      return { kind: "open_app", app: mapped, summary: `Opening ${mapped} (0 ms local).` };
    }
  }

  return null;
}
