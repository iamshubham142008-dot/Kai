const call = window.kai.call;
const listen = window.kai.listen;

const $ = (id) => document.getElementById(id);
const shell = $("spot-shell");
const input = $("spot-input");
const bodyResults = $("spot-results");
const statusEl = $("spot-status");
const answerEl = $("spot-answer");
const threadEl = $("spot-thread");
const diffWrap = $("spot-diff-wrap");
const diffOrig = $("spot-diff-orig");
const diffNew = $("spot-diff-new");
const mathPreview = $("spot-math-preview");
const mathVal = $("spot-math-val");
const modeBadge = $("spot-mode-badge");
const sensorPill = $("spot-sensor-pill");
const screenBar = $("spot-screen-bar");
const screenLabel = $("spot-screen-label");
const winGrid = $("spot-win-grid");
const cropWrap = $("spot-crop-wrap");
const cropCanvas = $("spot-crop-canvas");
const cropResetBtn = $("spot-crop-reset");
const selBar = $("spot-selection-bar");
const selText = $("spot-selection-text");
const classBadge = $("spot-class-badge");
const redactNote = $("spot-redact-note");
const toneSel = $("spot-tone");
const copyBtn = $("spot-copy-btn");
const diffBtn = $("spot-diff-btn");
const replaceBtn = $("spot-replace-btn");
const saveNoteBtn = $("spot-save-note-btn");
const stopBtn = $("spot-stop-btn");

const MODES = ["command", "screen", "selection", "files"];
let mode = "command";
let config = {};
let apps = [];
let services = { active: "local", providers: [] };
let routines = [];
let fullCapturedImage = "";
let croppedImage = "";
let screenTurns = [];
let activeReqId = "";
let lastAnswer = "";
let showDiff = false;
let resultActions = [];
let selectedIdx = 0;
let recentQueries = [];
let searchDebounce = null;

// Crop canvas state
const cropCtx = cropCanvas.getContext("2d");
let cropImgEl = null;
let dragStart = null;
let cropRect = null;

function clearEl(el) {
  while (el.firstChild) el.removeChild(el.firstChild);
}

function updateTheme() {
  const light = config.theme === "Light";
  shell.classList.toggle("light", light);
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
    modeBadge.textContent = `Local · ${!config.model || config.model === "auto" ? "Automatic" : config.model}`;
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

function syncHeight() {
  let target = 540;
  if (mode === "screen" && fullCapturedImage) target = 650;
  else if (mode === "selection" && (showDiff || lastAnswer)) target = 630;
  else if (mode === "command" && !input.value.trim() && !lastAnswer) target = 500;
  call("spotlightResize", { height: target }).catch(() => {});
}

function setResultHighlight(idx) {
  const items = bodyResults.querySelectorAll(".spot-item");
  if (!items.length) return;
  selectedIdx = Math.max(0, Math.min(items.length - 1, idx));
  items.forEach((el, i) => el.classList.toggle("selected", i === selectedIdx));
  items[selectedIdx]?.scrollIntoView({ block: "nearest" });
}

function renderAnswerControls() {
  const hasAns = Boolean(lastAnswer.trim());
  copyBtn.hidden = !hasAns;
  saveNoteBtn.hidden = !hasAns;
  diffBtn.hidden = !(mode === "selection" && hasAns && selText.value.trim());
  replaceBtn.hidden = !(mode === "selection" && hasAns);
  if (showDiff && !diffBtn.hidden) {
    answerEl.hidden = true;
    diffWrap.hidden = false;
    diffOrig.textContent = selText.value;
    diffNew.textContent = lastAnswer;
    diffBtn.textContent = "Result only";
  } else {
    diffWrap.hidden = true;
    diffBtn.textContent = "Compare diff";
    if (hasAns && mode !== "screen") answerEl.hidden = false;
  }
}

function setMode(next) {
  mode = MODES.includes(next) ? next : "command";
  document.querySelectorAll(".spot-modes button").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.mode === mode);
  });
  screenBar.hidden = mode !== "screen" && !fullCapturedImage;
  selBar.hidden = mode !== "selection";
  mathPreview.hidden = true;
  answerEl.hidden = true;
  diffWrap.hidden = true;
  threadEl.hidden = !(mode === "screen" && screenTurns.length > 0);
  showDiff = false;
  statusEl.textContent = "";
  if (mode === "files") {
    input.placeholder = "Semantic file search: 'pdf in Downloads', 'car', 'last Tuesday', '> 5 mb'…";
    runFileSearch(input.value);
  } else if (mode === "screen") {
    input.placeholder = fullCapturedImage ? "Ask a question or follow-up about this screen…" : "Click Screen or Pick window, then ask…";
    clearEl(bodyResults);
    resultActions = [];
    renderScreenThread();
  } else if (mode === "selection") {
    input.placeholder = "Optional custom instruction for selected text…";
    clearEl(bodyResults);
    resultActions = [];
    inspectSelection();
  } else {
    input.placeholder = "Ask Kai, search files & Knowledge, open apps, or type 24 * 7…";
    if (input.value.trim()) runLivePalette(input.value);
    else renderDefaultSuggestions();
  }
  renderAnswerControls();
  syncHeight();
  input.focus();
}

function addGroupLabel(label) {
  const el = document.createElement("div");
  el.className = "spot-group-label";
  el.textContent = label;
  bodyResults.appendChild(el);
}

function addResultItem({ title, subtitle, tag, onClick, actions = [] }) {
  const idx = resultActions.length;
  resultActions.push(onClick);
  const row = document.createElement("div");
  row.className = "spot-item" + (idx === selectedIdx ? " selected" : "");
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
  resultActions = [];
  selectedIdx = 0;
  addGroupLabel("Quick actions");
  addResultItem({
    title: "Ask my screen",
    subtitle: "Capture display or pick window, drag to crop & ask (Alt+Shift+Space)",
    tag: "Vision",
    onClick: () => captureScreenNow(),
  });
  addResultItem({
    title: "AI text selection",
    subtitle: "Rewrite, explain, translate EN↔HI, review code or fix error (Alt+Shift+S)",
    tag: "Text AI",
    onClick: () => setMode("selection"),
  });
  addResultItem({
    title: "Semantic file search",
    subtitle: "Find PDFs, docs & code by content, meaning, size or date",
    tag: "Offline",
    onClick: () => setMode("files"),
  });
  addResultItem({
    title: "Personal Knowledge",
    subtitle: "Chat with PDFs, Word, PowerPoint, Excel & notebooks",
    tag: "Docs",
    onClick: () => call("workspaceShow", { view: "Knowledge" }),
  });
  addResultItem({
    title: "Daily briefing",
    subtitle: "Tasks, reminders, weather & unfinished projects",
    tag: "Briefing",
    onClick: () => call("workspaceShow", { view: "Briefing" }),
  });
  if (routines.length) {
    addGroupLabel("Routines");
    for (const r of routines.slice(0, 3)) {
      addResultItem({
        title: r.name,
        subtitle: `Trigger: “${r.trigger}” · ${r.steps?.length || 0} steps`,
        tag: "Routine",
        onClick: () => call("workspaceShow", { view: "Routines", prompt: r.trigger, run: true }),
      });
    }
  }
}

async function runLivePalette(query) {
  const q = query.trim();
  if (!q) {
    mathPreview.hidden = true;
    return renderDefaultSuggestions();
  }
  try {
    const res = await call("spotlightSearch", { query: q });
    if (input.value.trim() !== q || mode !== "command") return;
    clearEl(bodyResults);
    resultActions = [];
    selectedIdx = 0;

    if (res?.math) {
      mathPreview.hidden = false;
      mathVal.textContent = res.math;
    } else {
      mathPreview.hidden = true;
    }

    const ql = q.toLowerCase();
    // Matching approved apps
    const matchedApps = apps.filter((a) => a.toLowerCase().includes(ql)).slice(0, 3);
    if (matchedApps.length) {
      addGroupLabel("Apps");
      for (const a of matchedApps) {
        addResultItem({
          title: `Open ${a}`,
          subtitle: "Approved Windows application",
          tag: "App",
          onClick: () => call("open", { name: a }).then(() => call("spotlightHide")).catch((e) => { statusEl.textContent = e.message; }),
        });
      }
    }
    // Matching routines
    const matchedR = routines.filter((r) => r.name.toLowerCase().includes(ql) || r.trigger.toLowerCase().includes(ql)).slice(0, 2);
    if (matchedR.length) {
      addGroupLabel("Routines");
      for (const r of matchedR) {
        addResultItem({
          title: r.name,
          subtitle: `Run “${r.trigger}”`,
          tag: "Routine",
          onClick: () => call("workspaceShow", { view: "Routines", prompt: r.trigger, run: true }),
        });
      }
    }
    // Matching Knowledge documents
    if (res?.knowledge?.length) {
      addGroupLabel("Knowledge");
      for (const d of res.knowledge) {
        addResultItem({
          title: `${d.title} · ${d.locator}`,
          subtitle: d.highlight || d.text.slice(0, 140),
          tag: d.matchReason || "Doc",
          onClick: () => call("workspaceShow", { view: "Knowledge", prompt: d.path }),
          actions: [{ label: "Reveal", onClick: () => call("revealLocalFile", { path: d.path }).catch(() => {}) }],
        });
      }
    }
    // Matching semantic files
    if (res?.files?.length) {
      addGroupLabel("Files");
      for (const f of res.files) {
        addResultItem({
          title: f.name,
          subtitle: f.snippet || `${f.folder || ""} · ${(f.size / 1024).toFixed(0)} KB`,
          tag: f.matchReason || "File",
          onClick: () => call("openLocalFile", { path: f.path }).catch((e) => { statusEl.textContent = e.message; }),
          actions: [
            { label: "Reveal", onClick: () => call("revealLocalFile", { path: f.path }).catch(() => {}) },
            { label: "Knowledge", onClick: () => call("workspaceShow", { view: "Knowledge", prompt: f.path }) },
          ],
        });
      }
    }
    // Matching memories
    if (res?.memories?.length) {
      addGroupLabel("Memory");
      for (const m of res.memories) {
        addResultItem({
          title: m.text,
          subtitle: m.kind,
          tag: m.kind,
          onClick: () => call("workspaceShow", { view: "Memory" }),
        });
      }
    }
    // Always offer direct AI ask at the bottom
    addGroupLabel("Ask AI");
    addResultItem({
      title: `Ask Kai: “${q}”`,
      subtitle: config.offlineMode ? "Runs locally (offline mode)" : services.active !== "local" ? `Send to ${services.active}` : `Local · ${!config.model || config.model === "auto" ? "Automatic" : config.model}`,
      tag: "AI",
      onClick: () => askModel(q, activeScreenImage()),
    });
    setResultHighlight(0);
  } catch (err) {
    statusEl.textContent = err.message || "Search failed.";
  }
}

function drawCropCanvas() {
  if (!cropImgEl) return;
  const cw = cropCanvas.width;
  const ch = cropCanvas.height;
  cropCtx.clearRect(0, 0, cw, ch);
  cropCtx.fillStyle = "#0d060b";
  cropCtx.fillRect(0, 0, cw, ch);
  const scale = Math.min(cw / cropImgEl.width, ch / cropImgEl.height);
  const dw = cropImgEl.width * scale;
  const dh = cropImgEl.height * scale;
  const dx = (cw - dw) / 2;
  const dy = (ch - dh) / 2;
  cropCtx.drawImage(cropImgEl, dx, dy, dw, dh);
  if (cropRect && cropRect.w > 8 && cropRect.h > 8) {
    cropCtx.fillStyle = "rgba(0,0,0,0.45)";
    cropCtx.fillRect(0, 0, cw, cropRect.y);
    cropCtx.fillRect(0, cropRect.y + cropRect.h, cw, ch - (cropRect.y + cropRect.h));
    cropCtx.fillRect(0, cropRect.y, cropRect.x, cropRect.h);
    cropCtx.fillRect(cropRect.x + cropRect.w, cropRect.y, cw - (cropRect.x + cropRect.w), cropRect.h);
    cropCtx.strokeStyle = "#5ce2d8";
    cropCtx.lineWidth = 2;
    cropCtx.strokeRect(cropRect.x, cropRect.y, cropRect.w, cropRect.h);
  }
}

function loadScreenImage(b64, labelText) {
  fullCapturedImage = b64;
  croppedImage = "";
  cropRect = null;
  cropResetBtn.hidden = true;
  winGrid.hidden = true;
  cropWrap.hidden = false;
  screenBar.hidden = false;
  screenLabel.textContent = labelText || (services.active !== "local" && !config.offlineMode
    ? "Preview ready · Cloud upload asks separately"
    : "Preview ready · Drag to crop region · Local vision");
  const img = new Image();
  img.onload = () => {
    cropImgEl = img;
    drawCropCanvas();
    syncHeight();
  };
  img.src = `data:image/jpeg;base64,${b64}`;
}

function activeScreenImage() {
  return croppedImage || fullCapturedImage;
}

function renderScreenThread() {
  clearEl(threadEl);
  if (!screenTurns.length) {
    threadEl.hidden = true;
    return;
  }
  threadEl.hidden = false;
  for (const t of screenTurns) {
    const div = document.createElement("div");
    div.className = "spot-turn " + t.role;
    div.textContent = t.content;
    threadEl.appendChild(div);
  }
  threadEl.parentElement.scrollTop = threadEl.parentElement.scrollHeight;
}

async function captureScreenNow() {
  statusEl.textContent = "Requesting screen capture approval…";
  try {
    const b64 = await call("screen", { source: "spotlight" });
    screenTurns = [];
    loadScreenImage(b64);
    setMode("screen");
    statusEl.textContent = "Ready. Drag to crop a region or pick a chip.";
  } catch (err) {
    statusEl.textContent = err.message || "Screen capture cancelled.";
  }
}

async function openWindowPicker() {
  statusEl.textContent = "Listing open windows & displays…";
  try {
    const list = await call("captureSources");
    clearEl(winGrid);
    winGrid.hidden = false;
    cropWrap.hidden = true;
    for (const s of list || []) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "spot-win-card";
      const img = document.createElement("img");
      img.src = `data:image/jpeg;base64,${s.thumbnail}`;
      img.alt = s.name;
      const span = document.createElement("span");
      span.textContent = `${s.kind === "screen" ? "🖥 " : ""}${s.name}`;
      btn.append(img, span);
      btn.addEventListener("click", async () => {
        try {
          const cap = await call("screenSource", { id: s.id, source: "spotlight" });
          screenTurns = [];
          loadScreenImage(cap.image, `Captured: ${cap.name.slice(0, 34)} · Drag to crop`);
          statusEl.textContent = "Window captured. Ask anything about it.";
        } catch (err) {
          statusEl.textContent = err.message || "Window capture cancelled.";
        }
      });
      winGrid.appendChild(btn);
    }
    statusEl.textContent = list?.length ? "Choose a screen or window to inspect." : "No capture sources available.";
    syncHeight();
  } catch (err) {
    statusEl.textContent = err.message || "Enable Screen capture in Privacy settings.";
  }
}

async function inspectSelection(existingClass = null) {
  const txt = selText.value;
  if (!txt.trim()) {
    redactNote.hidden = true;
    classBadge.hidden = true;
    document.querySelectorAll("#spot-sel-chips button").forEach((b) => b.classList.remove("recommended"));
    return;
  }
  try {
    const [red, cls] = await Promise.all([
      call("detectSensitive", { text: txt }),
      existingClass ? Promise.resolve(existingClass) : call("classifyText", { text: txt }),
    ]);
    if (red?.count > 0) {
      redactNote.hidden = false;
      redactNote.textContent = `${red.count} sensitive item${red.count === 1 ? "" : "s"} auto-redacted`;
    } else {
      redactNote.hidden = true;
    }
    if (cls?.label) {
      classBadge.hidden = false;
      classBadge.textContent = cls.label;
      document.querySelectorAll("#spot-sel-chips button").forEach((b) => {
        b.classList.toggle("recommended", b.dataset.sel === cls.suggested);
      });
    }
  } catch {}
}

async function runFileSearch(query) {
  statusEl.textContent = "Searching local semantic index…";
  try {
    const res = await call("filesSearch", { query: query || "", limit: 14 });
    clearEl(bodyResults);
    resultActions = [];
    selectedIdx = 0;
    if (res?.needsIndex) {
      statusEl.textContent = "No folders indexed yet.";
      addResultItem({
        title: "Index Documents, Downloads & Desktop",
        subtitle: "100% local encrypted index with PDF/DOCX/PPTX content extraction",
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
    statusEl.textContent = items.length ? `${items.length} semantic match${items.length === 1 ? "" : "es"}` : "No matching files found.";
    for (const f of items) {
      const when = f.mtime ? new Date(f.mtime).toLocaleDateString() : "";
      addResultItem({
        title: f.name,
        subtitle: f.snippet || `${f.folder || ""} · ${when} · ${(f.size / 1024).toFixed(0)} KB`,
        tag: f.matchReason || (f.ext ? f.ext.replace(".", "") : "file"),
        onClick: () => call("openLocalFile", { path: f.path }).catch((e) => { statusEl.textContent = e.message; }),
        actions: [
          { label: "Reveal", onClick: () => call("revealLocalFile", { path: f.path }).catch(() => {}) },
          { label: "Knowledge", onClick: () => call("workspaceShow", { view: "Knowledge", prompt: f.path }) },
        ],
      });
    }
    setResultHighlight(0);
  } catch (err) {
    statusEl.textContent = err.message || "File search failed.";
  }
}

async function askModel(promptText, image = "") {
  if (activeReqId) await call("cancel", {}, activeReqId).catch(() => {});
  const reqId = crypto.randomUUID();
  activeReqId = reqId;
  lastAnswer = "";
  stopBtn.hidden = false;
  clearEl(bodyResults);
  resultActions = [];
  const isScreenThread = mode === "screen" && Boolean(image);
  const history = isScreenThread ? screenTurns.slice(-6) : [];
  if (isScreenThread) {
    screenTurns.push({ role: "user", content: promptText });
    screenTurns.push({ role: "assistant", content: "" });
    renderScreenThread();
  } else {
    answerEl.hidden = false;
    answerEl.textContent = "";
    diffWrap.hidden = true;
    showDiff = false;
  }
  const useCloud = services.active && services.active !== "local" && !config.offlineMode;
  statusEl.textContent = useCloud ? `Asking ${services.active}…` : `Thinking locally (${!config.model || config.model === "auto" ? "Automatic" : config.model})…`;
  try {
    let reply;
    if (useCloud) {
      const prov = (services.providers || []).find((x) => x.id === services.active);
      reply = await call("cloudChat", {
        provider: services.active,
        model: prov?.model,
        text: promptText,
        history,
        image: image || undefined,
      }, reqId);
    } else {
      reply = await call("chat", {
        model: config.model || "auto",
        text: promptText,
        history,
        image: image || undefined,
        fast_image: Boolean(image),
      }, reqId);
    }
    if (activeReqId === reqId) {
      const finalTxt = lastAnswer || (typeof reply === "string" ? reply : "");
      lastAnswer = finalTxt;
      if (isScreenThread) {
        screenTurns[screenTurns.length - 1].content = finalTxt;
        renderScreenThread();
      } else {
        answerEl.textContent = finalTxt;
      }
      renderAnswerControls();
      statusEl.textContent = useCloud ? "Cloud reply complete." : "Local reply complete.";
    }
  } catch (err) {
    if (activeReqId === reqId) {
      if (isScreenThread && screenTurns.at(-1)?.content === "") screenTurns.pop();
      statusEl.textContent = err.message || "Request failed.";
    }
  } finally {
    if (activeReqId === reqId) {
      activeReqId = "";
      stopBtn.hidden = true;
    }
    syncHeight();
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
    rewrite: `Rewrite this text clearly in a ${tone} tone. Preserve meaning and return only the improved text.`,
    explain: `Explain this text clearly in a ${tone} tone.`,
    translate: "If this text is English, translate it into natural Hindi/Hinglish. If it is Hindi/Hinglish, translate it into natural English.",
    summarize: `Summarize the key points cleanly in a ${tone} tone.`,
    review: "Review this code for bugs, security risks, and clarity improvements. Be concrete.",
    error: "Explain this error message and give exact step-by-step fix instructions.",
  };
  await askModel(`${customPrompt || verbs[actionKind] || verbs.explain}\n\n---\n${txt.slice(0, 8000)}`);
}

async function handleRun() {
  const q = input.value.trim();
  if (q && recentQueries[0] !== q) recentQueries = [q, ...recentQueries.slice(0, 12)];
  if (mode === "files") {
    if (resultActions[selectedIdx]) return resultActions[selectedIdx]();
    return runFileSearch(q);
  }
  if (mode === "selection") return runSelectionAction("explain", q);
  if (mode === "screen") {
    if (!fullCapturedImage) return captureScreenNow();
    return askModel(q || "Explain what is on my screen clearly.", activeScreenImage());
  }
  if (!q) {
    if (resultActions[selectedIdx]) return resultActions[selectedIdx]();
    return;
  }
  if (/^\/?briefing$/i.test(q)) return call("workspaceShow", { view: "Briefing" });
  if (/^\/?knowledge$/i.test(q)) return call("workspaceShow", { view: "Knowledge" });
  if (/^\/?files\b/i.test(q)) {
    setMode("files");
    input.value = q.replace(/^\/?files\s*/i, "");
    return runFileSearch(input.value);
  }
  if (/^\/note\s+(.+)/i.test(q)) {
    await call("save", { kind: "Note", text: q.replace(/^\/note\s+/i, "").trim() });
    statusEl.textContent = "Saved note in Memory.";
    input.value = "";
    return;
  }
  // If math preview is visible, promote result immediately
  if (!mathPreview.hidden && mathVal.textContent) {
    lastAnswer = mathVal.textContent;
    answerEl.hidden = false;
    answerEl.textContent = lastAnswer;
    renderAnswerControls();
    statusEl.textContent = "Calculated locally (instant)";
    return;
  }
  if (resultActions.length && selectedIdx < resultActions.length - 1) {
    return resultActions[selectedIdx]();
  }
  return askModel(q, activeScreenImage());
}

async function refreshState() {
  try {
    const init = await call("init");
    config = init.config || {};
    apps = init.apps || [];
    routines = [...(init.defaultRoutines || []), ...(init.routines || [])];
    services = await call("providers");
    updateTheme();
    updateModeBadge();
    updateSensors(init.sensors);
    if (mode === "command" && !input.value.trim()) renderDefaultSuggestions();
  } catch (err) {
    statusEl.textContent = err.message || "Connecting to Kai…";
  }
}

// Crop mouse dragging
cropCanvas.addEventListener("pointerdown", (e) => {
  if (!cropImgEl) return;
  const rect = cropCanvas.getBoundingClientRect();
  dragStart = {
    x: (e.clientX - rect.left) * (cropCanvas.width / rect.width),
    y: (e.clientY - rect.top) * (cropCanvas.height / rect.height),
  };
  cropCanvas.setPointerCapture(e.pointerId);
});
cropCanvas.addEventListener("pointermove", (e) => {
  if (!dragStart || !cropImgEl) return;
  const rect = cropCanvas.getBoundingClientRect();
  const cx = (e.clientX - rect.left) * (cropCanvas.width / rect.width);
  const cy = (e.clientY - rect.top) * (cropCanvas.height / rect.height);
  cropRect = {
    x: Math.min(dragStart.x, cx),
    y: Math.min(dragStart.y, cy),
    w: Math.abs(cx - dragStart.x),
    h: Math.abs(cy - dragStart.y),
  };
  drawCropCanvas();
});
cropCanvas.addEventListener("pointerup", () => {
  if (!dragStart || !cropImgEl) return;
  dragStart = null;
  if (!cropRect || cropRect.w < 20 || cropRect.h < 20) {
    cropRect = null;
    drawCropCanvas();
    return;
  }
  const cw = cropCanvas.width;
  const ch = cropCanvas.height;
  const scale = Math.min(cw / cropImgEl.width, ch / cropImgEl.height);
  const dw = cropImgEl.width * scale;
  const dh = cropImgEl.height * scale;
  const dx = (cw - dw) / 2;
  const dy = (ch - dh) / 2;
  const sx = Math.max(0, (cropRect.x - dx) / scale);
  const sy = Math.max(0, (cropRect.y - dy) / scale);
  const sw = Math.min(cropImgEl.width - sx, cropRect.w / scale);
  const sh = Math.min(cropImgEl.height - sy, cropRect.h / scale);
  if (sw >= 24 && sh >= 24) {
    const out = document.createElement("canvas");
    out.width = Math.min(1280, Math.round(sw));
    out.height = Math.round(out.width * (sh / sw));
    out.getContext("2d").drawImage(cropImgEl, sx, sy, sw, sh, 0, 0, out.width, out.height);
    croppedImage = out.toDataURL("image/jpeg", 0.9).split(",")[1];
    cropResetBtn.hidden = false;
    statusEl.textContent = "Region cropped — ask Kai about this exact area!";
  }
});
cropResetBtn.addEventListener("click", () => {
  croppedImage = "";
  cropRect = null;
  cropResetBtn.hidden = true;
  drawCropCanvas();
  statusEl.textContent = "Crop reset to full capture.";
});

// Event wiring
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
stopBtn.addEventListener("click", () => {
  if (activeReqId) {
    call("cancel", {}, activeReqId).catch(() => {});
    activeReqId = "";
    stopBtn.hidden = true;
    statusEl.textContent = "Stopped.";
  }
});
$("spot-capture-btn").addEventListener("click", captureScreenNow);
$("spot-win-picker-btn").addEventListener("click", openWindowPicker);
$("spot-screen-clear").addEventListener("click", () => {
  fullCapturedImage = "";
  croppedImage = "";
  screenTurns = [];
  cropRect = null;
  cropImgEl = null;
  cropWrap.hidden = true;
  winGrid.hidden = true;
  screenBar.hidden = true;
  threadEl.hidden = true;
  call("screenCaptureDone").catch(() => {});
  syncHeight();
});
$("spot-sel-grab").addEventListener("click", async () => {
  statusEl.textContent = "Reading selected text…";
  const res = await call("selectionRead");
  if (res?.ok) {
    selText.value = res.text;
    inspectSelection(res.classification);
    statusEl.textContent = `Captured ${res.text.length} chars (clipboard restored).`;
  } else {
    statusEl.textContent = res?.reason || "No text selected.";
  }
});
selText.addEventListener("input", () => inspectSelection());
$("spot-workspace-btn").addEventListener("click", () => {
  call("workspaceShow", {
    view: mode === "files" ? "Files" : mode === "selection" ? "" : "",
    prompt: mode === "screen" && lastAnswer ? lastAnswer : "",
    image: mode === "screen" ? activeScreenImage() : "",
  });
});
copyBtn.addEventListener("click", () => {
  if (!lastAnswer) return;
  call("copy", { text: lastAnswer }).then(() => { statusEl.textContent = "Copied to clipboard."; }).catch(() => {});
});
diffBtn.addEventListener("click", () => {
  showDiff = !showDiff;
  renderAnswerControls();
  syncHeight();
});
replaceBtn.addEventListener("click", async () => {
  if (!lastAnswer) return;
  try {
    const res = await call("selectionReplace", { text: lastAnswer });
    if (res?.ok) statusEl.textContent = "Replaced selection (clipboard restored).";
  } catch (e) {
    statusEl.textContent = e.message || "Replace cancelled.";
  }
});
saveNoteBtn.addEventListener("click", async () => {
  if (!lastAnswer) return;
  await call("save", { kind: "Note", text: lastAnswer.slice(0, 5000) });
  statusEl.textContent = "Saved to Memory!";
});
sensorPill.addEventListener("click", () => call("killSensors").catch(() => {}));

input.addEventListener("keydown", (e) => {
  if (e.key === "ArrowDown") {
    e.preventDefault();
    setResultHighlight(selectedIdx + 1);
  } else if (e.key === "ArrowUp") {
    e.preventDefault();
    if (!input.value && recentQueries.length) {
      input.value = recentQueries[0];
      runLivePalette(input.value);
    } else {
      setResultHighlight(selectedIdx - 1);
    }
  } else if (e.key === "Tab") {
    e.preventDefault();
    const next = MODES[(MODES.indexOf(mode) + (e.shiftKey ? MODES.length - 1 : 1)) % MODES.length];
    setMode(next);
  } else if (e.key === "Enter") {
    e.preventDefault();
    handleRun();
  } else if (e.key === "Escape") {
    e.preventDefault();
    if (activeReqId) {
      call("cancel", {}, activeReqId).catch(() => {});
      activeReqId = "";
      stopBtn.hidden = true;
      statusEl.textContent = "Stopped.";
    } else {
      call("spotlightHide");
    }
  }
});

input.addEventListener("input", () => {
  clearTimeout(searchDebounce);
  const val = input.value;
  if (mode === "files") searchDebounce = setTimeout(() => runFileSearch(val), 140);
  else if (mode === "command") searchDebounce = setTimeout(() => runLivePalette(val), 120);
});

window.addEventListener("keydown", (e) => {
  if ((e.ctrlKey || e.metaKey) && ["1", "2", "3", "4"].includes(e.key)) {
    e.preventDefault();
    setMode(MODES[Number(e.key) - 1]);
  } else if (e.key === "Escape") {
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
    updateTheme();
    updateModeBadge();
    return;
  }
  if (msg.event === "spotlightOpen") {
    refreshState();
    if (msg.mode === "screen") {
      setMode("screen");
      if (!fullCapturedImage) captureScreenNow();
    } else if (msg.mode === "selection") {
      if (typeof msg.text === "string") selText.value = msg.text;
      setMode("selection");
      inspectSelection(msg.classification || null);
      if (msg.reason) statusEl.textContent = msg.reason;
    } else if (msg.mode === "files") {
      setMode("files");
    } else {
      setMode("command");
    }
    return;
  }
  if (activeReqId && msg.id === activeReqId && typeof msg.delta === "string") {
    lastAnswer += msg.delta;
    if (mode === "screen" && screenTurns.length) {
      screenTurns[screenTurns.length - 1].content = lastAnswer;
      renderScreenThread();
    } else {
      answerEl.hidden = false;
      answerEl.textContent = lastAnswer;
      answerEl.parentElement.scrollTop = answerEl.parentElement.scrollHeight;
    }
  }
});

refreshState();
