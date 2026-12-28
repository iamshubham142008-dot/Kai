const call = window.kai.call;
const listen = window.kai.listen;

const $ = (id) => document.getElementById(id);
const input = $("spot-input");
const bodyResults = $("spot-results");
const statusEl = $("spot-status");
const answerEl = $("spot-answer");
const modeBadge = $("spot-mode-badge");
const sensorPill = $("spot-sensor-pill");
const screenBar = $("spot-screen-bar");
const screenImg = $("spot-screen-img");
const screenLabel = $("spot-screen-label");
const selBar = $("spot-selection-bar");
const selText = $("spot-selection-text");
const redactNote = $("spot-redact-note");
const toneSel = $("spot-tone");
const copyBtn = $("spot-copy-btn");

let mode = "command";
let config = {};
let services = { active: "local", providers: [] };
let routines = [];
let capturedImage = "";
let activeReqId = "";
let selectedIdx = 0;

function clearEl(el) {
  while (el.firstChild) el.removeChild(el.firstChild);
}

function updateModeBadge() {
  if (config.offlineMode) {
    modeBadge.textContent = "Offline";
    modeBadge.className = "spot-pill offline";
    return;
  }
  if (services.active && services.active !== "local") {
    const p = (services.providers || []).find((x) => x.id === services.active);
    modeBadge.textContent = p ? `Cloud · ${p.name}` : "Cloud";
    modeBadge.className = "spot-pill cloud";
  } else {
    modeBadge.textContent = `Local · ${config.model || "qwen2.5vl:3b"}`;
    modeBadge.className = "spot-pill local";
  }
}

function updateSensors(s) {
  if (!s) return;
  const labels = [];
  if (s.screen) labels.push("Screen");
  if (s.mic) labels.push("Mic");
  if (s.camera) labels.push("Camera");
  if (labels.length) {
    sensorPill.hidden = false;
    sensorPill.textContent = `● ${labels.join(" + ")} · Stop`;
  } else {
    sensorPill.hidden = true;
  }
  if (typeof s.offline === "boolean") {
    config.offlineMode = s.offline;
    updateModeBadge();
  }
}

function setMode(next) {
  mode = next;
  document.querySelectorAll(".spot-modes button").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.mode === next);
  });
  screenBar.hidden = next !== "screen" && !capturedImage;
  selBar.hidden = next !== "selection";
  answerEl.hidden = true;
  copyBtn.hidden = true;
  statusEl.textContent = "";
  if (next === "files") {
    input.placeholder = "Search files: 'pdf in Downloads', 'last Tuesday', 'resume'…";
    runFileSearch(input.value);
  } else if (next === "screen") {
    input.placeholder = "Ask anything about your screen…";
    renderDefaultSuggestions();
  } else if (next === "selection") {
    input.placeholder = "Optional custom instruction for selected text…";
    checkSelectionSensitive();
    renderDefaultSuggestions();
  } else {
    input.placeholder = "Ask Kai, search files, run a routine, or type 24 * 7…";
    renderDefaultSuggestions();
  }
  input.focus();
}

function addResultItem({ title, subtitle, tag, onClick, actions = [] }) {
  const row = document.createElement("div");
  row.className = "spot-item";
  row.tabIndex = 0;
  row.addEventListener("click", (e) => {
    if (e.target.closest(".spot-item__acts")) return;
    onClick?.();
  });
  const main = document.createElement("div");
  main.className = "spot-item__main";
  const st = document.createElement("strong");
  st.textContent = title;
  const sm = document.createElement("small");
  sm.textContent = subtitle || "";
  main.append(st, sm);
  row.appendChild(main);
  if (tag) {
    const tg = document.createElement("span");
    tg.className = "spot-item__tag";
    tg.textContent = tag;
    row.appendChild(tg);
  }
  if (actions.length) {
    const acts = document.createElement("div");
    acts.className = "spot-item__acts";
    for (const act of actions) {
      const b = document.createElement("button");
      b.type = "button";
      b.textContent = act.label;
      b.addEventListener("click", (e) => {
        e.stopPropagation();
        act.onClick();
      });
      acts.appendChild(b);
    }
    row.appendChild(acts);
  }
  bodyResults.appendChild(row);
}

function renderDefaultSuggestions() {
  clearEl(bodyResults);
  selectedIdx = 0;
  if (mode === "command") {
    addResultItem({
      title: "Ask my screen",
      subtitle: "Capture active display and ask Kai (Alt+Shift+Space)",
      tag: "Vision",
      onClick: () => captureScreenNow(),
    });
    addResultItem({
      title: "Universal file search",
      subtitle: "Find files in natural language, e.g. 'pdf from last Tuesday'",
      tag: "Offline",
      onClick: () => setMode("files"),
    });
    addResultItem({
      title: "Daily briefing",
      subtitle: "Upcoming tasks, reminders, weather, and unfinished projects",
      tag: "Workspace",
      onClick: () => call("workspaceShow", { view: "Briefing" }),
    });
    for (const r of routines.slice(0, 3)) {
      addResultItem({
        title: `Routine: ${r.name}`,
        subtitle: `Trigger: “${r.trigger}” · ${r.steps?.length || 0} steps`,
        tag: "Routine",
        onClick: () => call("workspaceShow", { view: "Routines", prompt: r.trigger, run: true }),
      });
    }
  }
}

async function captureScreenNow() {
  statusEl.textContent = "Requesting screen capture approval…";
  try {
    const b64 = await call("screen", { source: "spotlight" });
    capturedImage = b64;
    screenImg.src = `data:image/jpeg;base64,${b64}`;
    screenBar.hidden = false;
    screenLabel.textContent = services.active !== "local" && !config.offlineMode
      ? "Preview ready · Cloud upload requires separate approval"
      : "Preview ready · Runs locally on this PC";
    setMode("screen");
    statusEl.textContent = "Screenshot ready. Pick a chip or type your question.";
  } catch (err) {
    statusEl.textContent = err.message || "Screen capture cancelled.";
  }
}

async function checkSelectionSensitive() {
  const txt = selText.value;
  if (!txt.trim()) {
    redactNote.hidden = true;
    return;
  }
  try {
    const res = await call("detectSensitive", { text: txt });
    if (res?.count > 0) {
      redactNote.hidden = false;
      redactNote.textContent = `${res.count} sensitive item${res.count === 1 ? "" : "s"} auto-redacted for cloud`;
    } else {
      redactNote.hidden = true;
    }
  } catch {
    redactNote.hidden = true;
  }
}

async function runFileSearch(query) {
  statusEl.textContent = "Searching local index…";
  try {
    const res = await call("filesSearch", { query: query || "", limit: 12 });
    clearEl(bodyResults);
    if (res?.needsIndex) {
      statusEl.textContent = "No folders indexed yet.";
      addResultItem({
        title: "Index Documents, Downloads & Desktop",
        subtitle: "Runs 100% locally inside Kai's encrypted database",
        tag: "Setup",
        onClick: async () => {
          statusEl.textContent = "Indexing folders locally…";
          const meta = await call("filesIndex", {});
          statusEl.textContent = `Indexed ${meta.count} files.`;
          runFileSearch(input.value);
        },
      });
      return;
    }
    const items = res?.results || [];
    statusEl.textContent = items.length ? `${items.length} matching file${items.length === 1 ? "" : "s"}` : "No matching files found.";
    for (const f of items) {
      const when = f.mtime ? new Date(f.mtime).toLocaleDateString() : "";
      addResultItem({
        title: f.name,
        subtitle: `${f.folder || ""} · ${when} · ${(f.size / 1024).toFixed(0)} KB`,
        tag: f.ext ? f.ext.replace(".", "") : "file",
        onClick: () => call("openLocalFile", { path: f.path }).catch((e) => { statusEl.textContent = e.message; }),
        actions: [
          { label: "Reveal", onClick: () => call("revealLocalFile", { path: f.path }).catch(() => {}) },
          {
            label: "Ask",
            onClick: () => call("workspaceShow", { view: "Knowledge", prompt: f.path }),
          },
        ],
      });
    }
  } catch (err) {
    statusEl.textContent = err.message || "File search failed.";
  }
}

async function askModel(promptText, image = "") {
  if (activeReqId) {
    await call("cancel", {}, activeReqId).catch(() => {});
  }
  const reqId = crypto.randomUUID();
  activeReqId = reqId;
  answerEl.hidden = false;
  answerEl.textContent = "";
  copyBtn.hidden = true;
  clearEl(bodyResults);
  const useCloud = services.active && services.active !== "local" && !config.offlineMode;
  statusEl.textContent = useCloud ? `Asking ${services.active}…` : `Thinking locally (${config.model || "qwen2.5vl:3b"})…`;
  try {
    let reply;
    if (useCloud) {
      const prov = (services.providers || []).find((x) => x.id === services.active);
      reply = await call("cloudChat", {
        provider: services.active,
        model: prov?.model,
        text: promptText,
        image: image || undefined,
      }, reqId);
    } else {
      reply = await call("chat", {
        model: config.model || "qwen2.5vl:3b",
        text: promptText,
        image: image || undefined,
        fast_image: Boolean(image),
      }, reqId);
    }
    if (activeReqId === reqId) {
      if (!answerEl.textContent && typeof reply === "string") answerEl.textContent = reply;
      copyBtn.hidden = !answerEl.textContent;
      statusEl.textContent = useCloud ? "Cloud reply complete." : "Local reply complete.";
    }
  } catch (err) {
    if (activeReqId === reqId) {
      statusEl.textContent = err.message || "Request failed.";
    }
  } finally {
    if (activeReqId === reqId) activeReqId = "";
    if (image) {
      call("screenCaptureDone").catch(() => {});
    }
  }
}

async function runSelectionAction(actionKind, customPrompt = "") {
  const txt = selText.value.trim();
  if (!txt) {
    statusEl.textContent = "Paste or highlight some text first.";
    return;
  }
  const tone = toneSel.value;
  const verbs = {
    rewrite: `Rewrite this text clearly in a ${tone} tone. Preserve meaning.`,
    explain: `Explain this text clearly in a ${tone} tone.`,
    translate: "If this text is English, translate it into natural Hindi/Hinglish. If it is Hindi/Hinglish, translate it into natural English.",
    summarize: `Summarize the key points cleanly in a ${tone} tone.`,
    review: "Review this code for bugs, security risks, and clarity improvements. Be concrete.",
    error: "Explain this error message and give the exact fix steps.",
  };
  const instruction = customPrompt || verbs[actionKind] || verbs.explain;
  await askModel(`${instruction}\n\n---\n${txt.slice(0, 8000)}`);
}

async function handleRun() {
  const q = input.value.trim();
  if (mode === "files") {
    return runFileSearch(q);
  }
  if (mode === "selection") {
    return runSelectionAction("explain", q);
  }
  if (mode === "screen") {
    if (!capturedImage) return captureScreenNow();
    return askModel(q || "Explain what is on my screen clearly.", capturedImage);
  }
  if (!q) return;

  // Quick local commands
  if (/^\/?briefing$/i.test(q)) {
    return call("workspaceShow", { view: "Briefing" });
  }
  if (/^\/?files\b/i.test(q)) {
    setMode("files");
    input.value = q.replace(/^\/?files\s*/i, "");
    return runFileSearch(input.value);
  }
  if (/^\/note\s+(.+)/i.test(q)) {
    const text = q.replace(/^\/note\s+/i, "").trim();
    await call("save", { kind: "Note", text });
    statusEl.textContent = "Saved note in Memory.";
    input.value = "";
    return;
  }
  const matched = routines.find((r) => r.trigger?.toLowerCase() === q.toLowerCase() || r.name?.toLowerCase() === q.toLowerCase());
  if (matched) {
    return call("workspaceShow", { view: "Routines", prompt: matched.trigger, run: true });
  }

  // Instant math / unit conversion
  try {
    const math = await call("math", { text: q });
    if (math) {
      answerEl.hidden = false;
      answerEl.textContent = math;
      copyBtn.hidden = false;
      statusEl.textContent = "Calculated locally (instant)";
      return;
    }
  } catch {}

  // Default: ask AI (with screenshot if attached)
  return askModel(q, capturedImage);
}

async function refreshState() {
  try {
    const init = await call("init");
    config = init.config || {};
    routines = [...(init.defaultRoutines || []), ...(init.routines || [])];
    services = await call("providers");
    updateModeBadge();
    updateSensors(init.sensors);
    if (mode === "command") renderDefaultSuggestions();
  } catch (err) {
    statusEl.textContent = err.message || "Connecting to Kai…";
  }
}

document.querySelectorAll(".spot-modes button").forEach((btn) => {
  btn.addEventListener("click", () => setMode(btn.dataset.mode));
});
document.querySelectorAll("[data-prompt]").forEach((btn) => {
  btn.addEventListener("click", () => {
    input.value = btn.dataset.prompt;
    handleRun();
  });
});
document.querySelectorAll("[data-sel]").forEach((btn) => {
  btn.addEventListener("click", () => runSelectionAction(btn.dataset.sel));
});
$("spot-run-btn").addEventListener("click", handleRun);
$("spot-capture-btn").addEventListener("click", captureScreenNow);
$("spot-screen-clear").addEventListener("click", () => {
  capturedImage = "";
  screenBar.hidden = true;
  call("screenCaptureDone").catch(() => {});
});
$("spot-sel-grab").addEventListener("click", async () => {
  statusEl.textContent = "Reading selected text…";
  const res = await call("selectionRead");
  if (res?.ok) {
    selText.value = res.text;
    checkSelectionSensitive();
    statusEl.textContent = `Captured ${res.text.length} chars (clipboard restored).`;
  } else {
    statusEl.textContent = res?.reason || "No text selected.";
  }
});
selText.addEventListener("input", () => checkSelectionSensitive());
$("spot-workspace-btn").addEventListener("click", () => {
  call("workspaceShow", { view: mode === "files" ? "Files" : "" });
});
copyBtn.addEventListener("click", () => {
  call("copy", { text: answerEl.textContent }).then(() => {
    statusEl.textContent = "Copied to clipboard.";
  }).catch(() => {});
});
sensorPill.addEventListener("click", () => call("killSensors").catch(() => {}));

input.addEventListener("keydown", (e) => {
  if (e.key === "Enter") {
    e.preventDefault();
    handleRun();
  } else if (e.key === "Escape") {
    e.preventDefault();
    call("spotlightHide");
  }
});
let searchDebounce = null;
input.addEventListener("input", () => {
  if (mode === "files") {
    clearTimeout(searchDebounce);
    searchDebounce = setTimeout(() => runFileSearch(input.value), 160);
  }
});
window.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    if (activeReqId) call("cancel", {}, activeReqId).catch(() => {});
    call("spotlightHide");
  }
});

listen((msg) => {
  if (!msg) return;
  if (msg.event === "sensors") {
    updateSensors(msg.sensors);
    return;
  }
  if (msg.event === "configChanged") {
    config = msg.config || config;
    updateModeBadge();
    return;
  }
  if (msg.event === "spotlightOpen") {
    refreshState();
    if (msg.mode === "screen") {
      setMode("screen");
      if (!capturedImage) captureScreenNow();
    } else if (msg.mode === "selection") {
      if (typeof msg.text === "string") selText.value = msg.text;
      setMode("selection");
      if (msg.reason) statusEl.textContent = msg.reason;
    } else if (msg.mode === "files") {
      setMode("files");
    } else {
      setMode("command");
    }
    return;
  }
  if (activeReqId && msg.id === activeReqId && typeof msg.delta === "string") {
    answerEl.hidden = false;
    answerEl.textContent += msg.delta;
    answerEl.parentElement.scrollTop = answerEl.parentElement.scrollHeight;
  }
});

refreshState();
