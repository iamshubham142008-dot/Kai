const {
  app,
  BrowserWindow,
  ipcMain,
  dialog,
  Menu,
  Tray,
  Notification,
  globalShortcut,
  shell,
  safeStorage,
  desktopCapturer,
  nativeImage,
  session,
  screen,
} = require("electron");
const path = require("node:path"),
  fs = require("node:fs"),
  crypto = require("node:crypto");
const { spawn, execFile } = require("node:child_process"),
  { promisify } = require("node:util");
const exec = promisify(execFile);
const { openNotepad } = require("./notepad.cjs");
const { apps, webTarget, appName, appPermission, isOffline, DANGEROUS_OPEN_EXTENSIONS } = require("./policy.cjs");
const { discoverWindowsApps } = require("./apps.cjs");
const { createInAppBrowser } = require("./inapp-browser.cjs");
const { createSpotlight } = require("./spotlight.cjs");
const { createOrb } = require("./orb.cjs");
const { createLiveNotch } = require("./live-notch.cjs");
const { createLiveCursor } = require("./live-cursor.cjs");
const { discoverLocalReflex, queryLocalReflex } = require("./local-reflex.cjs");
const { captureSelection, replaceSelection, classifySelection } = require("./selection.cjs");
const { createSyncServer, encryptBundle, decryptBundle } = require("./sync.cjs");
const { checkForUpdates, downloadAndVerifyUpdate, verifySignedArchive } = require("./updater.cjs");
const { redactText, detectSensitive } = require("./redact.cjs");
const { DEFAULT_ROUTINES, validateRoutine } = require("./routines.cjs");
const inAppBrowser = createInAppBrowser({ requireInternet: () => requirePermission("internet") });
const BROWSER_PARTITION = "persist:kai-browser";
const AUTH_POPUP_HOSTS = /^(?:accounts\.google\.com|login\.microsoftonline\.com|login\.live\.com|appleid\.apple\.com|accounts\.spotify\.com|auth\.openai\.com|github\.com)$/i;
function cleanBrowserUA(rawUA) {
  return String(rawUA || "")
    .replace(/\s*Electron\/[^\s]+/gi, "")
    .replace(/\s*kai-companion\/[^\s]+/gi, "")
    .replace(/\s*Kai\/[^\s]+/gi, "")
    .replace(/\s{2,}/g, " ")
    .trim();
}
function isAuthPopupUrl(rawUrl) {
  try {
    const u = new URL(rawUrl);
    if (u.protocol !== "https:") return false;
    if (AUTH_POPUP_HOSTS.test(u.hostname)) {
      return u.hostname !== "github.com" || /^\/login/i.test(u.pathname);
    }
    return /(?:^|\.)(?:auth0\.com|okta\.com)$/i.test(u.hostname) || /^oauth\./i.test(u.hostname);
  } catch {
    return false;
  }
}
async function safeLoadURL(wc, url) {
  try {
    await wc.loadURL(url);
  } catch (err) {
    if (!/ERR_ABORTED|\(-3\)/i.test(String(err?.message || ""))) throw err;
  }
}
let taskScreenActive = false;
let taskControlActive = false;
const browserWindows = new Map();
const browserContents = new Set();
function popupChildOptions() {
  return {
    width: 1024,
    height: 720,
    autoHideMenuBar: true,
    backgroundColor: "#180a14",
    webPreferences: {
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      partition: BROWSER_PARTITION,
    },
  };
}
function matchesBrowserSite(needle, url, title) {
  const n = String(needle || "").toLowerCase().trim();
  if (!n) return true;
  let host = "";
  try {
    host = new URL(url).hostname.toLowerCase();
  } catch {}
  if (n === "google.com")
    return (host === "google.com" || host === "www.google.com") && !url.includes("mail.google.com");
  if (/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(n))
    return host === n || host.endsWith("." + n);
  return host.includes(n) || url.includes(n) || title.includes(n);
}
const root = path.resolve(__dirname, ".."),
  home = path.join(process.env.LOCALAPPDATA || app.getPath("appData"), "Kai");
const data = path.join(home, "config"),
  logs = path.join(home, "logs"),
  icon = path.join(__dirname, "kai.png");
const win = process.platform === "win32",
  sys = process.env.SystemRoot || "C:\\Windows";
const system = (name) => path.join(sys, "System32", name);
let window,
  tray,
  worker,
  ready,
  compact = false,
  oldBounds,
  wasMaximized = false,
  quitting = false,
  restarting = false,
  config = {},
  devices = new Set(),
  spotlight,
  orb,
  capturePreviewActive = false,
  shortcutStatus = {},
  orbStateText = "Resting",
  orbAudioLevel = 0,
  systemAudioActive = false,
  syncServer = null,
  discoveredApps = {};
const pending = new Map();
const post = (obj) => {
  if (window && !window.isDestroyed()) window.webContents.send("update", obj);
  spotlight?.post(obj);
  orb?.post(obj);
};
const log = (text) =>
  fs.appendFileSync(
    path.join(logs, "kai.log"),
    new Date().toISOString() + " " + text + "\n",
  );
let startingLive = false;
let liveNotch, liveCursor;
const pauseShortcut = "Control+Alt+P";
let pauseRegistered = false;
function releasePauseShortcut() {
  if (pauseRegistered) globalShortcut.unregister(pauseShortcut);
  pauseRegistered = false;
}
let startingScreenTask = false;
const live = require("./live-session.cjs").createLiveSession({
  desktopCapturer, nativeImage, globalShortcut, confirm, appPath: root,
  notch: {
    show: (s) => liveNotch?.show(s),
    update: (s) => liveNotch?.update(s),
    hide: () => liveNotch?.hide(),
  },
  cursorOverlay: {
    moveTo: (p) => liveCursor?.moveTo(p),
    annotate: (p) => liveCursor?.annotate(p),
    hide: () => liveCursor?.hide(),
  },
  authorizeProcess(processName) {
    const exe = String(processName || "").toLowerCase().replace(/\.exe$/, "");
    if (!exe || ["kai", "electron"].includes(exe)) throw Error("Select another application.");
    const names = new Set([exe]);
    for (const [name, file] of Object.entries({ ...apps, ...discoveredApps })) {
      const executable = Array.isArray(file) ? file[0] : path.basename(file);
      if (executable.toLowerCase() === exe + ".exe") names.add(name);
    }
    if (exe === "msedge") names.add("edge");
    if (exe === "calculatorapp") names.add("calculator");
    if (exe === "windowsterminal") names.add("terminal");
    if ([...names].some(name => config.appPermissions?.[name] === "deny"))
      throw Error("This app is blocked in Privacy settings.");
  },
  onStop(reason) {
    releasePauseShortcut();
    broadcastSensors();
    post({ event: "liveStopped", reason });
    logAccess({ category: "screen", target: "Kai Live", detail: "Stopped window control", local: true });
  },
});
async function routeLive(op, args, senderRole) {
  if (op === "liveStop") {
    live.stop();
    return true;
  }
  if (op === "livePause") {
    const state = live.pause();
    if (senderRole === "notch" && state.active) post({ event: "livePaused" });
    return state;
  }
  if (op === "liveStatus") return { active: live.active(), options: live.getOptions() };
  if (op === "liveGetOptions") return live.getOptions();
  if (op === "liveSetOptions") return live.setOptions(args || {});
  if (op === "livePreGlide") return live.preGlide(args || {});
  if (op === "liveAnnotate") return live.annotate(args || {});
  if (op === "liveWait") return live.semanticWait(args || {});
  if (op === "liveTrace") return live.traceSnapshot();
  if (op === "liveTraceRecord") return live.recordTrace(args || {});
  if (op === "liveExportTrace") {
    const fmt = args?.format === "json" ? "json" : "md";
    const text = live.exportTrace(fmt);
    if (args?.save === true && window && !window.isDestroyed()) {
      const picked = await dialog.showSaveDialog(window, {
        title: "Export Kai Live Trace",
        defaultPath: `kai-live-trace.${fmt}`,
        filters: [{ name: fmt.toUpperCase(), extensions: [fmt] }],
      });
      if (picked.canceled || !picked.filePath) return { ok: false, canceled: true };
      fs.writeFileSync(picked.filePath, text, "utf8");
      return { ok: true, filePath: picked.filePath };
    }
    return { ok: true, format: fmt, content: text };
  }
  if (op === "liveNotch") {
    if (args?.show === false) { liveNotch?.hide(); return { ok: true, visible: false }; }
    if (!live.active() || !live.getOptions().showNotch) return { ok: true, visible: false };
    if (args?.show === true) liveNotch?.show({ phase: args.phase || "ready", text: args.text || "Kai Live active", meta: args.meta });
    else if (args?.phase || args?.text) {
      const patch = {};
      if (args.phase) patch.phase = args.phase;
      if (args.text) patch.text = args.text;
      if (args.meta !== undefined) patch.meta = args.meta;
      liveNotch?.update(patch);
    }
    return { ok: true, visible: Boolean(liveNotch?.isVisible()) };
  }
  if (op === "liveReflexStatus") return discoverLocalReflex({ endpoint: args?.endpoint || config.liveReflexUrl || "" });
  if (op === "liveReflexQuery") {
    if (isOffline(config) && !args?.endpoint?.includes("127.0.0.1") && !args?.endpoint?.includes("localhost")) {
      return { ok: false, fallback: true, reason: "Offline mode." };
    }
    return queryLocalReflex(args || {});
  }
  if (!config.screen) throw Error("Enable Screen capture in Settings → Privacy, then refresh the window list.");
  if (op === "liveWindows") {
    const sources = await desktopCapturer.getSources({ types: ["window"], thumbnailSize: { width: 0, height: 0 } });
    return sources.filter(s => s.name && !/^Kai( Orb| Spotlight| Live Notch| Live Cursor)?$/i.test(s.name))
      .map(s => ({ id: s.id, name: s.name.slice(0, 120) }));
  }
  if (!config.desktopControl) throw Error("Enable Screen task control in Settings → Privacy to start Kai Live.");
  if (op === "liveStart" || op === "liveSwitch") {
    const switching = op === "liveSwitch";
    if (startingScreenTask || taskControlActive || taskScreenActive || startingLive || (!switching && live.active()))
      throw Error("Stop the current screen task first.");
    startingLive = true;
    try {
      const result = switching
        ? await live.switchWindow({ id: args.id })
        : await live.start({ id: args.id });
      if (!pauseRegistered) {
        try {
          pauseRegistered = globalShortcut.register(pauseShortcut, () => {
            if (!live.active()) return;
            const state = live.pause();
            if (state.active) post({ event: "livePaused" });
          });
        } catch {
          pauseRegistered = false;
        }
      }
      broadcastSensors();
      logAccess({ category: "screen", target: "Kai Live", detail: switching ? "Switched approved window" : "Started selected window control", local: true });
      return { ...result, pauseShortcut: pauseRegistered ? "Ctrl+Alt+P" : "" };
    } finally {
      startingLive = false;
    }
  }
  if (op === "liveObserve") return live.observe();
  if (op === "liveAct") {
    const result = await live.act(args);
    logAccess({ category: "screen", target: "Kai Live", detail: args.action.op + " / " + (result.outcome?.status || "unknown"), local: true });
    return result;
  }
  throw Error("Unknown Kai Live operation.");
}
function sensorState() {
  return {
    mic: devices.has("microphone"),
    camera: devices.has("camera"),
    sysAudio: Boolean(systemAudioActive),
    screen: Boolean(taskScreenActive || capturePreviewActive || live.active()),
    control: Boolean(taskControlActive || live.active()),
    offline: isOffline(config),
    state: orbStateText,
    level: orbAudioLevel,
  };
}
function broadcastSensors() {
  post({ event: "sensors", sensors: sensorState() });
}
function logAccess(entry) {
  if (!worker) return;
  const payload = {
    category: String(entry?.category || "system").slice(0, 24),
    target: String(entry?.target || "").slice(0, 120),
    detail: String(entry?.detail || "").slice(0, 240),
    local: entry?.local !== false,
    redacted: Number(entry?.redacted || 0),
  };
  worker.stdin.write(JSON.stringify({ id: crypto.randomUUID(), op: "accessLogAdd", args: payload }) + "\n");
}
async function checkAppPolicy(name, actionLabel = "open") {
  const mode = appPermission(config, name, discoveredApps);
  if (mode === "deny") {
    logAccess({ category: "app", target: name, detail: `Blocked ${actionLabel} by per-app permission`, local: true });
    throw Error(`${name} is blocked in Settings → Privacy → Per-app permissions.`);
  }
  if (mode === "ask") {
    await confirm(
      `Allow Kai to ${actionLabel} ${name}?`,
      "Set to “Allow” in Settings → Privacy → Per-app permissions to skip this prompt.",
    );
  }
}
function key() {
  const f = path.join(data, "storage.key");
  if (win && !safeStorage.isEncryptionAvailable())
    throw Error("Windows user key protection is unavailable.");
  if (fs.existsSync(f))
    return win
      ? safeStorage.decryptString(fs.readFileSync(f))
      : fs.readFileSync(f, "utf8");
  if (fs.existsSync(path.join(data, "kai.sqlite")))
    throw Error(
      "Restore the original storage.key before opening your database.",
    );
  const k = crypto.randomBytes(32).toString("base64url") + "=";
  fs.writeFileSync(f, win ? safeStorage.encryptString(k) : k, { mode: 0o600 });
  return k;
}
function boot() {
  const secret = key();
  const python = app.isPackaged
    ? path.join(process.resourcesPath, "python", "python.exe")
    : win
      ? "python"
      : "python3";
  const child = (worker = spawn(python, ["-B", "-u", "-m", "kai.server"], {
    cwd: path.join(root, "backend"),
    windowsHide: true,
    env: {
      ...process.env,
      KAI_HOME: data,
      PYTHONUTF8: "1",
      HF_HUB_OFFLINE: "1",
      OMP_NUM_THREADS: "3",
      KMP_AFFINITY: "disabled",
      KMP_TOPOLOGY_METHOD: "flat",
    },
  }));
  let start, fail;
  ready = new Promise((ok, no) => {
    start = ok;
    fail = no;
  });
  ready.catch(() => {});
  const timer = setTimeout(() => {
    fail(Error("Backend startup timed out."));
    child.kill();
  }, 30000);
  child.stdin.on("error", () => {});
  child.stdin.write(JSON.stringify({ key: secret }) + "\n");
  child.stderr.on("data", (chunk) => {
    for (const line of chunk.toString().split(/\r?\n/))
      if (/^[a-z]+: [A-Za-z]+(?:Error|Exception)$/.test(line))
        log("Worker diagnostic: " + line);
  });
  require("node:readline")
    .createInterface({ input: child.stdout })
    .on("line", (line) => {
      if (child !== worker) return;
      let msg;
      try {
        msg = JSON.parse(line);
      } catch {
        return;
      }
      if (msg.ready) {
        clearTimeout(timer);
        log("Worker ready");
        start();
        return;
      }
      if (Object.hasOwn(msg, "delta")) {
        post(msg);
        return;
      }
      const task = pending.get(msg.id);
      if (task) {
        pending.delete(msg.id);
        msg.error ? task.reject(Error(msg.error)) : task.resolve(msg.result);
      }
    });
  const died = () => {
    clearTimeout(timer);
    const err = Error("Backend stopped. Restart it in Diagnostics.");
    fail(err);
    if (worker === child) {
      worker = null;
      for (const t of pending.values()) t.reject(err);
      pending.clear();
      if (!quitting) post({ event: "offline" });
    }
  };
  child.on("exit", died);
  child.on("error", died);
}
async function shutdown() {
  const child = worker;
  if (!child) return;
  child.stdin.end('{"op":"shutdown"}\n');
  await new Promise((resolve) => {
    const timer = setTimeout(() => {
      child.kill();
      resolve();
    }, 2500);
    child.once("exit", () => {
      clearTimeout(timer);
      resolve();
    });
  });
}
async function rpc(op, args = {}, id = crypto.randomUUID()) {
  await ready;
  if (!worker || pending.has(id)) throw Error("Backend busy or unavailable.");
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    worker.stdin.write(JSON.stringify({ id, op, args }) + "\n");
  });
}
async function confirm(message, detail = "", signal) {
  const res = await dialog.showMessageBox(window, {
    type: "question",
    message,
    detail,
    buttons: ["Cancel", "Allow"],
    defaultId: 0,
    cancelId: 0,
    signal,
  });
  if (res.response !== 1) throw Error("Cancelled");
}
const launch = (file, args = []) =>
  new Promise((resolve, reject) => {
    const child = spawn(file, args, {
      detached: true,
      stdio: "ignore",
      windowsHide: false,
    });
    child.once("error", reject);
    child.once("spawn", () => {
      child.unref();
      resolve("Launch requested.");
    });
  });
const local = process.env.LOCALAPPDATA || home;
async function locate(name) {
  const [exe, rel] = apps[appName(name)];
  const choices = [
    config.paths?.[name],
    ...[
      sys,
      local,
      process.env.APPDATA,
      process.env.ProgramFiles,
      process.env["ProgramFiles(x86)"],
    ]
      .filter(Boolean)
      .map((x) => path.join(x, rel)),
  ];
  for (const hive of ["HKCU", "HKLM"]) {
    try {
      const { stdout } = await exec(
        system("reg.exe"),
        [
          "query",
          hive +
            "\\Software\\Microsoft\\Windows\\CurrentVersion\\App Paths\\" +
            exe,
          "/ve",
        ],
        { windowsHide: true },
      );
      choices.push(stdout.match(/REG_SZ\s+"?([^"\r\n]+\.exe)/i)?.[1]);
    } catch {}
  }
  const found = choices.find(
    (x) => x && path.isAbsolute(x) && /\.exe$/i.test(x) && fs.existsSync(x),
  );
  if (found) return found;
  const nameTerms = [
    name,
    ...(name === "vs code" ? ["visual studio code", "vscode"] : []),
  ];
  for (const base of [process.env.APPDATA, process.env.ProgramData].filter(
    Boolean,
  )) {
    const dir = path.join(
      base,
      "Microsoft",
      "Windows",
      "Start Menu",
      "Programs",
    );
    if (!fs.existsSync(dir)) continue;
    let entries;
    try {
      entries = fs.readdirSync(dir, { recursive: true });
    } catch {
      continue;
    }
    for (const f of entries) {
      const baseName = path.basename(f).toLowerCase();
      if (
        !baseName.endsWith(".lnk") ||
        !nameTerms.some((term) => baseName.includes(term))
      )
        continue;
      try {
        const t = shell.readShortcutLink(path.join(dir, f)).target;
        if (path.basename(t).toLowerCase() === exe.toLowerCase()) return t;
      } catch {}
    }
  }
  throw Error("App not found. Choose its executable in Settings.");
}
function requirePermission(group) {
  if (group === "internet" && isOffline(config))
    throw Error("Offline mode is enabled. Turn it off in Privacy settings to use web features.");
  const allowed = group === "internet" ? isInternetEnabled() : Boolean(config[group]);
  if (!allowed)
    throw Error("Enable " + group + " in Privacy settings first.");
}
function isInternetEnabled() {
  return config.internet === true && !isOffline(config);
}
function allowedBrowserTarget(url) {
  if (!isInternetEnabled()) return null;
  try {
    return webTarget(url);
  } catch {
    return null;
  }
}
function protectBrowserContents(contents) {
  browserContents.add(contents);
  contents.once("destroyed", () => browserContents.delete(contents));
  const isGuest = contents.getType() === "webview";
  if (isGuest) {
    inAppBrowser.setWebview(contents);
    contents.on("render-process-gone", () => {
      post({
        event: "browserError",
        wcId: contents.id,
        message: "This page stopped responding. Reload or clear browser cache.",
      });
    });
  }
  contents.setWindowOpenHandler(({ url }) => {
    const target = allowedBrowserTarget(url);
    if (target && (!isGuest || isAuthPopupUrl(target))) {
      return { action: "allow", overrideBrowserWindowOptions: popupChildOptions() };
    }
    if (target) post({ event: "browserNewTab", url: target });
    return { action: "deny" };
  });
  contents.on("will-navigate", (event, legacyUrl) => {
    const url = event.url ?? legacyUrl;
    if (url !== "about:blank" && !allowedBrowserTarget(url)) event.preventDefault();
  });
  contents.on("will-redirect", (event, legacyUrl, _isInPlace, legacyIsMainFrame) => {
    if ((event.isMainFrame ?? legacyIsMainFrame) === false) return;
    if (!allowedBrowserTarget(event.url ?? legacyUrl)) event.preventDefault();
  });
  contents.on("will-prevent-unload", (event) => {
    if (!isInternetEnabled()) event.preventDefault();
  });
}
function revokeBrowserInternet() {
  for (const contents of browserContents) {
    if (contents.isDestroyed()) continue;
    if (contents.getType() !== "webview") {
      const popup = BrowserWindow.fromWebContents(contents);
      if (popup) popup.destroy();
      else contents.close();
      continue;
    }
    contents.stop();
    // Replace the document so active scripts and media stop, then discard offline history entries.
    safeLoadURL(contents, "about:blank").then(() => {
      if (!isInternetEnabled() && !contents.isDestroyed()) contents.navigationHistory.clear();
    }).catch(() => {});
  }
  session.fromPartition(BROWSER_PARTITION).closeAllConnections().catch(() => {});
}
const runBrowserAction = require("./browser-actions.cjs").browserActions({
  requirePermission, confirm, locate, launch, openExternal: url => shell.openExternal(url),
});
let appliedStartup;
function applySettings() {
  window.setOpacity(Math.max(0.75, Math.min(1, Number(config.opacity) || 1)));
  if (
    win &&
    !testing &&
    config.startup !== undefined &&
    config.startup !== appliedStartup
  ) {
    app.setLoginItemSettings({
      openAtLogin: !!config.startup,
      path: process.execPath,
      name: "Kai.Companion",
    });
    appliedStartup = config.startup;
  }
  for (const d of devices) if (!config[d]) devices.delete(d);
  if (!isInternetEnabled()) revokeBrowserInternet();
  if (isOffline(config)) syncServer?.stop?.().catch(() => {});
  broadcastSensors();
}
const testing = process.env.KAI_TEST_MODE === "1";
const connections = require("./connections.cjs").createConnections({
  data,
  safeStorage,
  cloud: require("./cloud.cjs"),
  post,
  confirm,
  canShareContextNotes: () => config.cloudMemory === true,
  canShareResearchKnowledge: () => config.cloudKnowledge === true,
  isOffline: () => isOffline(config),
  canRedact: () => config.redactSensitive !== false,
  canRedactContacts: () => config.redactContacts === true,
  logAccess,
  getContextNotes: async (query) => {
    if (config.cloudMemory !== true) return "";
    try {
      return await rpc("contextNotes", { query: String(query || "").slice(0, 600) });
    } catch {
      return "";
    }
  },
});
const providerOps = new Set([
  "providers",
  "providerSave",
  "providerLocal",
  "providerDelete",
  "providerModels",
  "cloudChat",
]);
const backend = new Set([
  "stats",
  "events",
  "rows",
  "save",
  "delete",
  "chatLoad",
  "chatSave",
  "chatClear",
  "contextNotes",
  "verify",
  "probe",
  "chat",
  "pull",
  "math",
  "event",
  "voice",
  "voiceCatalog",
  "voiceAsset",
  "weather",
  "news",
  "webSearch",
  "currency",
  "define",
  "clearWeather",
  "diagnostics",
  "release",
  "stt",
  "tts",
  "frame",
  "media",
  "desktop",
  "filesIndex",
  "filesSearch",
  "filesPreview",
  "filesDuplicates",
  "filesListRoots",
  "filesPreviewOrganize",
  "filesApplyOrganize",
  "filesUndoOrganize",
  "filesListUndo",
  "semanticStatus",
  "spotlightSearch",
  "knowledgeList",
  "knowledgeListFolders",
  "knowledgeRemoveFolder",
  "knowledgeCollections",
  "knowledgeSetCollection",
  "knowledgeSync",
  "knowledgeEmbed",
  "knowledgeChatLoad",
  "knowledgeChatSave",
  "knowledgeChatClear",
  "knowledgeAdd",
  "knowledgeAddFolder",
  "knowledgeRemove",
  "knowledgeSearch",
  "knowledgeRead",
  "currentLocation",
  "wakeCheck",
  "accessLog",
  "accessLogClear",
  "routinesLoad",
  "routinesSave",
  "routinesDelete",
  "briefingData",
]);
function registerShortcuts() {
  if (!globalShortcut?.register) return;
  live.stop();
  try { globalShortcut.unregisterAll?.(); } catch {}
  const tryReg = (accel, label, handler) => {
    if (!accel) {
      shortcutStatus[label] = { accel: "", registered: false };
      return;
    }
    try {
      const ok = Boolean(globalShortcut.register(accel, handler));
      shortcutStatus[label] = { accel, registered: ok };
    } catch {
      shortcutStatus[label] = { accel, registered: false };
    }
  };
  tryReg("CommandOrControl+Shift+Space", "voice", () => {
    show();
    post({ event: "listen" });
  });
  tryReg(config.spotlightShortcut || "Alt+Space", "spotlight", () => {
    spotlight?.toggle();
  });
  tryReg(config.screenShortcut || "Alt+Shift+Space", "screen", () => {
    spotlight?.show({ mode: "screen" });
  });
  tryReg(config.selectionShortcut || "Alt+Shift+S", "selection", async () => {
    const sel = await captureSelection({ clipboard: require("electron").clipboard });
    if (sel.ok) {
      logAccess({ category: "clipboard", target: "Selected text", detail: `Read ${sel.text.length} chars on explicit shortcut`, local: true });
    }
    spotlight?.show({ mode: "selection", text: sel.text || "", classification: sel.classification || null, reason: sel.reason || "" });
  });
}
async function captureDisplayAtCursor(quality = 86, maxSize = 1440) {
  const cursor = screen.getCursorScreenPoint ? screen.getCursorScreenPoint() : { x: 0, y: 0 };
  const targetDisplay = screen.getDisplayNearestPoint ? screen.getDisplayNearestPoint(cursor) : screen.getPrimaryDisplay();
  const list = await desktopCapturer.getSources({
    types: ["screen"],
    thumbnailSize: { width: maxSize, height: maxSize },
  });
  const src =
    list.find((x) => x.display_id === String(targetDisplay.id)) ||
    list.find((x) => x.display_id === String(screen.getPrimaryDisplay().id)) ||
    (list.length === 1 ? list[0] : null);
  if (!src || src.thumbnail.isEmpty()) throw Error("Display unavailable.");
  return src.thumbnail.toJPEG(quality).toString("base64");
}
const ORB_ALLOWED_OPS = new Set([
  "init",
  "orbHide",
  "orbMove",
  "orbState",
  "spotlightShow",
  "workspaceShow",
  "killSensors",
  "listenTrigger",
  "briefingOpen",
]);
const NOTCH_ALLOWED_OPS = new Set(["livePause", "liveStop", "liveNotch"]);
const LIVE_OPS = [
  "liveStatus", "liveWindows", "liveStart", "liveStop", "liveObserve", "liveAct", "livePause", "liveSwitch",
  "liveGetOptions", "liveSetOptions", "livePreGlide", "liveAnnotate", "liveWait",
  "liveTrace", "liveTraceRecord", "liveExportTrace", "liveNotch", "liveReflexStatus", "liveReflexQuery",
];
async function route(op, a = {}, id, senderRole = "workspace") {
  if (senderRole === "orb" && !ORB_ALLOWED_OPS.has(op)) {
    throw Error("Operation not permitted from Orb window.");
  }
  if (senderRole === "notch" && !NOTCH_ALLOWED_OPS.has(op)) {
    throw Error("Operation not permitted from Notch window.");
  }
  if (LIVE_OPS.includes(op)) {
    if (senderRole !== "workspace" && senderRole !== "notch") throw Error("Open Kai Live in the workspace.");
    return routeLive(op, a, senderRole);
  }
  if (providerOps.has(op)) return connections.route(op, a, id);
  if (op === "cancel") {
    connections.cancel(id);
    if (pending.has(id)) worker?.stdin.write(JSON.stringify({ op, id }) + "\n");
    return;
  }
  if (op === "init") {
    const state = await rpc(op);
    config = state.config || {};
    applySettings();
    if (config.orbEnabled && !testing && orb) orb.show(config.orbBounds);
    return {
      ...state,
      apps: [...new Set([...Object.keys(apps), ...Object.keys(discoveredApps)])],
      discoveredApps: Object.keys(discoveredApps),
      hotkey: globalShortcut.isRegistered?.("CommandOrControl+Shift+Space") ?? false,
      shortcuts: shortcutStatus,
      sensors: sensorState(),
      defaultRoutines: DEFAULT_ROUTINES,
      version: app.getVersion?.() || "2.5.0",
    };
  }
  if (op === "discoverApps") {
    discoveredApps = await discoverWindowsApps({ shell });
    return {
      apps: [...new Set([...Object.keys(apps), ...Object.keys(discoveredApps)])],
      discovered: Object.keys(discoveredApps).sort(),
    };
  }
  if (op === "config") {
    if (!a || typeof a !== "object" || Array.isArray(a))
      throw Error("Invalid settings.");
    const next = { ...config, ...a, paths: config.paths || {} };
    for (const d of [
      "camera",
      "microphone",
      "screen",
      "automation",
      "power",
      "internet",
      "media",
      "desktopControl",
    ]) {
      if (next[d] && !config[d])
        await confirm(
          "Allow " + d + " access?",
          "Kai will remember this choice. You can turn it off in Privacy.",
        );
    }
    if (next.offlineMode && !config.offlineMode) {
      logAccess({ category: "offline", target: "Offline mode", detail: "Enabled complete offline mode", local: true });
    } else if (!next.offlineMode && config.offlineMode) {
      logAccess({ category: "offline", target: "Offline mode", detail: "Disabled offline mode", local: true });
    }
    await rpc("config", next);
    if (!next.screen || !next.desktopControl || a.appPermissions !== undefined) live.stop();
    config = next;
    applySettings();
    if (a.spotlightShortcut !== undefined || a.screenShortcut !== undefined || a.selectionShortcut !== undefined) {
      registerShortcuts();
    }
    if (a.orbEnabled !== undefined && orb) {
      if (next.orbEnabled) orb.show(next.orbBounds);
      else orb.hide();
    }
    post({ event: "configChanged", config: next, shortcuts: shortcutStatus });
    return config;
  }
  if (op === "restart") {
    if (restarting) throw Error("Restart in progress.");
    restarting = true;
    try {
      devices.clear();
      broadcastSensors();
      await shutdown();
      boot();
      await ready;
      return true;
    } finally {
      restarting = false;
    }
  }
  if (op === "device") {
    if (!["camera", "microphone"].includes(a.name))
      throw Error("Invalid device.");
    if (a.on) {
      requirePermission(a.name);
      devices.add(a.name);
      logAccess({ category: a.name === "microphone" ? "mic" : "camera", target: a.name, detail: `${a.name} activated`, local: true });
    } else {
      devices.delete(a.name);
    }
    broadcastSensors();
    return true;
  }
  if (op === "killSensors") {
    live.stop();
    devices.clear();
    systemAudioActive = false;
    taskScreenActive = false;
    taskControlActive = false;
    capturePreviewActive = false;
    try { globalShortcut.unregister?.("Escape"); } catch {}
    broadcastSensors();
    post({ event: "stopTask" });
    post({ event: "hide" });
    logAccess({ category: "privacy", target: "All sensors", detail: "Stopped active mic, camera, system audio, and screen access", local: true });
    return true;
  }
  if (op === "meetingSysAudio") {
    if (a?.on) {
      await confirm(
        "Allow Kai to capture Windows system audio?",
        "Captures loopback audio from Zoom, Teams, Meet, or other apps for local Whisper transcription only. No video is recorded or saved.",
      );
      systemAudioActive = true;
      logAccess({ category: "mic", target: "System audio loopback", detail: "Enabled WASAPI loopback for Meeting Assistant", local: true });
    } else {
      systemAudioActive = false;
    }
    broadcastSensors();
    return { on: systemAudioActive };
  }
  if (op === "syncStart") {
    if (!syncServer) throw Error("Sync server unavailable.");
    const st = await syncServer.start();
    return st;
  }
  if (op === "syncStop") {
    return syncServer ? syncServer.stop() : { running: false };
  }
  if (op === "syncStatus") {
    return syncServer ? syncServer.status() : { running: false };
  }
  if (op === "syncRotateCode") {
    if (!syncServer) throw Error("Sync server unavailable.");
    syncServer.rotateCode();
    return syncServer.status();
  }
  if (op === "syncExportBundle") {
    const pass = String(a?.passphrase || "");
    const [rows, chat, briefing] = await Promise.all([
      rpc("rows"),
      rpc("chatLoad").catch(() => ({ messages: [] })),
      rpc("briefingData").catch(() => ({})),
    ]);
    const payload = { version: 1, exportedAt: Date.now(), rows, messages: chat?.messages || [], briefing };
    const encrypted = encryptBundle(payload, pass);
    const r = await dialog.showSaveDialog(window, {
      title: "Save encrypted Kai Sync bundle",
      defaultPath: "Kai-Sync.kaisync",
      filters: [{ name: "Kai Encrypted Sync", extensions: ["kaisync"] }],
    });
    if (r.canceled || !r.filePath) return { canceled: true };
    fs.writeFileSync(r.filePath, encrypted, "utf8");
    logAccess({ category: "sync", target: path.basename(r.filePath), detail: "Exported AES-256-GCM encrypted sync bundle", local: true });
    return { ok: true, path: r.filePath };
  }
  if (op === "syncImportBundle") {
    const pass = String(a?.passphrase || "");
    const r = await dialog.showOpenDialog(window, {
      properties: ["openFile"],
      filters: [{ name: "Kai Encrypted Sync", extensions: ["kaisync"] }],
    });
    if (r.canceled || !r.filePaths[0]) return { canceled: true };
    const decoded = decryptBundle(fs.readFileSync(r.filePaths[0], "utf8"), pass);
    const rows = Array.isArray(decoded?.rows) ? decoded.rows.slice(0, 2000) : [];
    if (!rows.length) return { ok: true, imported: 0 };
    await confirm(`Import ${rows.length} encrypted items?`, "Adds synced notes/tasks/reminders to your local Memory.");
    await rpc("restore", { rows });
    logAccess({ category: "sync", target: path.basename(r.filePaths[0]), detail: `Imported ${rows.length} items from encrypted sync bundle`, local: true });
    return { ok: true, imported: rows.length };
  }
  if (op === "updateCheck") {
    const curVer = app.getVersion?.() || "2.5.0";
    const pubPath = path.join(__dirname, "release-public.pem");
    const info = await checkForUpdates({ currentVersion: curVer, isOffline: () => isOffline(config) });
    return { ...info, hasPinnedKey: fs.existsSync(pubPath) };
  }
  if (op === "updateInstall") {
    const release = a?.release;
    if (!release?.assets?.zip || !release?.assets?.sums) throw Error("No downloadable update archive found.");
    const pubPath = path.join(__dirname, "release-public.pem");
    const publicKeyPem = fs.existsSync(pubPath) ? fs.readFileSync(pubPath, "utf8") : "";
    const destDir = path.join(home, "updates", String(release.latestVersion || "latest").replace(/[^0-9.]/g, ""));
    await confirm(
      `Download & verify Kai ${release.latestVersion}?`,
      "Kai will verify the SHA-256 hash" + (publicKeyPem && release.assets.sig ? " and Ed25519 signature" : "") + " before staging. You can keep using Kai until you click Restart.",
    );
    const verified = await downloadAndVerifyUpdate({
      release, destDir, publicKeyPem, isOffline: () => isOffline(config),
    });
    const stageDir = path.join(destDir, "unpacked");
    fs.rmSync(stageDir, { recursive: true, force: true });
    fs.mkdirSync(stageDir, { recursive: true });
    await exec(
      system("WindowsPowerShell/v1.0/powershell.exe"),
      ["-NoProfile", "-NonInteractive", "-Command", `Expand-Archive -LiteralPath '${verified.zipPath.replace(/'/g, "''")}' -DestinationPath '${stageDir.replace(/'/g, "''")}' -Force`],
      { windowsHide: true, timeout: 60000 },
    );
    const installScript = path.join(stageDir, "Install-Kai.ps1");
    if (!fs.existsSync(installScript)) throw Error("Update archive is missing Install-Kai.ps1.");
    const apply = await confirm(
      `Ready to install Kai ${release.latestVersion}`,
      `Verified SHA-256: ${verified.sha256.slice(0, 16)}…${verified.signatureChecked ? " · Ed25519 OK" : ""}.\n\nQuit and apply now?`,
    );
    void apply;
    const launcher = spawn(
      system("WindowsPowerShell/v1.0/powershell.exe"),
      ["-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", `Start-Sleep -Seconds 2; & '${installScript.replace(/'/g, "''")}'; Start-Process '${process.execPath.replace(/'/g, "''")}'`],
      { detached: true, stdio: "ignore", windowsHide: true },
    );
    launcher.unref();
    app.quit();
    return { ok: true, installing: true, verified };
  }
  if (op === "updateVerifyLocal") {
    const r = await dialog.showOpenDialog(window, {
      properties: ["openFile"],
      title: "Select Kai update ZIP to verify",
      filters: [{ name: "ZIP archive", extensions: ["zip"] }],
    });
    if (r.canceled || !r.filePaths[0]) return { canceled: true };
    const zipPath = r.filePaths[0];
    const dir = path.dirname(zipPath);
    const pubPath = path.join(__dirname, "release-public.pem");
    const publicKeyPem = fs.existsSync(pubPath) ? fs.readFileSync(pubPath, "utf8") : "";
    return verifySignedArchive({
      zipPath,
      sumsPath: path.join(dir, "SHA256SUMS.txt"),
      sigPath: path.join(dir, "SHA256SUMS.sig"),
      publicKeyPem,
    });
  }
  if (op === "orbShow") {
    if (orb) orb.show(config.orbBounds);
    return true;
  }
  if (op === "orbHide") {
    orb?.hide();
    return false;
  }
  if (op === "orbToggle") {
    const shown = orb ? orb.toggle(config.orbBounds) : false;
    config = { ...config, orbEnabled: shown };
    rpc("config", config).catch(() => {});
    return shown;
  }
  if (op === "orbMove") {
    orb?.moveBy(a.dx, a.dy);
    return true;
  }
  if (op === "orbState") {
    if (typeof a.state === "string") orbStateText = a.state.slice(0, 24);
    if (typeof a.level === "number") orbAudioLevel = Math.max(0, Math.min(1, a.level));
    broadcastSensors();
    return true;
  }
  if (op === "spotlightShow") {
    spotlight?.show(a?.mode ? { mode: a.mode, text: a.text || "" } : null);
    return true;
  }
  if (op === "spotlightHide") {
    spotlight?.hide();
    return true;
  }
  if (op === "spotlightResize") {
    spotlight?.resize(a?.height);
    return true;
  }
  if (op === "captureSources") {
    requirePermission("screen");
    const sources = await desktopCapturer.getSources({
      types: ["screen", "window"],
      thumbnailSize: { width: 320, height: 200 },
      fetchWindowIcons: false,
    });
    return sources
      .filter((s) => s.thumbnail && !s.thumbnail.isEmpty() && s.name !== "Kai Spotlight" && s.name !== "Kai Orb")
      .slice(0, 14)
      .map((s) => ({
        id: s.id,
        name: String(s.name || "Untitled").slice(0, 80),
        kind: String(s.id).startsWith("screen:") ? "screen" : "window",
        thumbnail: s.thumbnail.toJPEG(62).toString("base64"),
      }));
  }
  if (op === "screenSource") {
    requirePermission("screen");
    const fromSpotlight = a?.source === "spotlight";
    const sourceId = String(a?.id || "");
    if (!sourceId) throw Error("Choose a screen or window to capture.");
    if (fromSpotlight) spotlight?.setPinned(true);
    try {
      await confirm(
        "Capture the selected screen or window?",
        "Review or crop before sending. Cloud providers require a separate confirmation.",
      );
      const list = await desktopCapturer.getSources({
        types: ["screen", "window"],
        thumbnailSize: { width: 1600, height: 1600 },
      });
      const hit = list.find((x) => x.id === sourceId);
      if (!hit || hit.thumbnail.isEmpty()) throw Error("That window is no longer available.");
      capturePreviewActive = true;
      broadcastSensors();
      logAccess({ category: "screen", target: hit.name.slice(0, 60), detail: "Captured selected window/screen for preview", local: true });
      return { image: hit.thumbnail.toJPEG(88).toString("base64"), name: hit.name };
    } finally {
      if (fromSpotlight) spotlight?.setPinned(false);
    }
  }
  if (op === "selectionReplace") {
    const text = String(a?.text || "");
    if (!text.trim()) throw Error("No transformed text to insert.");
    spotlight?.setPinned(true);
    try {
      await confirm(
        "Replace your selected text with Kai's result?",
        "Kai will hide Spotlight, paste into the previous app, and restore your original clipboard.",
      );
      spotlight?.hide();
      await new Promise((r) => setTimeout(r, 120));
      const res = await replaceSelection({ clipboard: require("electron").clipboard, text });
      if (res.ok) {
        logAccess({ category: "clipboard", target: "Selected text", detail: `Inserted ${res.length} chars (clipboard restored)`, local: true });
      }
      return res;
    } finally {
      spotlight?.setPinned(false);
    }
  }
  if (op === "classifyText") {
    return classifySelection(String(a?.text || ""));
  }
  if (op === "exportOffice") {
    if (senderRole !== "workspace") throw Error("Open Office in the workspace.");
    const { kind, content } = a || {};
    const formats = { docx: "Word document", xlsx: "Excel workbook", pptx: "PowerPoint presentation" };
    if (typeof kind !== "string" || !Object.hasOwn(formats, kind)) throw Error("Unsupported Office format.");
    if (typeof content !== "string" || !content.trim() || content.length > 500000) throw Error("Enter up to 500,000 characters.");
    const title = String(a.title || "").trim().slice(0, 120) || "Kai";
    const filename = title.replace(/[<>:"/\\|?*\x00-\x1f]/g, "-").replace(/[. ]+$/, "") || "Kai";
    const { canceled, filePath } = await dialog.showSaveDialog(window, {
      title: "Export " + formats[kind], defaultPath: filename + "." + kind,
      filters: [{ name: formats[kind], extensions: [kind] }]
    });
    if (canceled || !filePath) return { canceled: true };
    if (path.extname(filePath).toLowerCase() !== "." + kind) throw Error("Choose a ." + kind + " filename.");
    await rpc("exportOffice", { kind, title, content, path: filePath });
    logAccess({ category: "file", target: path.basename(filePath), detail: "Exported " + formats[kind], local: true });
    return { ok: true, canceled: false, filePath };
  }
  if (op === "saveMarkdown") {
    const content = String(a?.content || "");
    if (!content.trim() || content.length > 500000) throw Error("Nothing valid to export.");
    const title = String(a?.title || "Kai-Notes").replace(/[^A-Za-z0-9 _-]+/g, "").trim().slice(0, 60) || "Kai-Notes";
    const r = await dialog.showSaveDialog(window, {
      title: "Export Markdown notes",
      defaultPath: `${title}.md`,
      filters: [{ name: "Markdown", extensions: ["md"] }],
    });
    if (r.canceled || !r.filePath) return { canceled: true };
    fs.writeFileSync(r.filePath, content, "utf8");
    logAccess({ category: "file", target: path.basename(r.filePath), detail: "Exported Markdown notes", local: true });
    return { ok: true, path: r.filePath };
  }
  if (op === "workspaceShow") {
    spotlight?.hide();
    show();
    if (a?.view || a?.prompt) {
      post({ event: "navigate", view: a.view || "", prompt: a.prompt || "", run: Boolean(a.run), image: a.image || "" });
    }
    return true;
  }
  if (op === "listenTrigger") {
    spotlight?.hide();
    show();
    post({ event: "listen" });
    return true;
  }
  if (op === "briefingOpen") {
    spotlight?.hide();
    show();
    post({ event: "navigate", view: "Briefing" });
    return true;
  }
  if (op === "selectionRead") {
    const sel = await captureSelection({ clipboard: require("electron").clipboard });
    if (sel.ok) {
      logAccess({ category: "clipboard", target: "Selected text", detail: `Read ${sel.text.length} chars`, local: true });
    }
    return sel;
  }
  if (op === "redactPreview") {
    return redactText(String(a?.text || ""), {
      strictPii: true,
      redactContacts: config.redactContacts === true,
    });
  }
  if (op === "detectSensitive") {
    return detectSensitive(String(a?.text || ""), {
      strictPii: true,
      redactContacts: config.redactContacts === true,
    });
  }
  if (op === "routinesSave") {
    const clean = validateRoutine(a);
    logAccess({ category: "routine", target: clean.name, detail: `Saved routine (${clean.steps.length} steps)`, local: true });
    return rpc("routinesSave", clean, id);
  }
  if (op === "pickFolder") {
    spotlight?.setPinned(true);
    try {
      const r = await dialog.showOpenDialog(window, { properties: ["openDirectory"] });
      if (r.canceled || !r.filePaths[0]) return null;
      return r.filePaths[0];
    } finally {
      spotlight?.setPinned(false);
    }
  }
  if (op === "pickDocuments") {
    spotlight?.setPinned(true);
    try {
      const r = await dialog.showOpenDialog(window, {
        properties: ["openFile", "multiSelections"],
        filters: [
          {
            name: "Documents & Code",
            extensions: ["pdf", "docx", "pptx", "xlsx", "txt", "md", "csv", "json", "py", "js", "ts", "jsx", "tsx", "html", "css", "xml", "log", "yaml", "yml"],
          },
        ],
      });
      if (r.canceled || !r.filePaths?.length) return [];
      return r.filePaths;
    } finally {
      spotlight?.setPinned(false);
    }
  }
  if (op === "openLocalFile") {
    const target = String(a?.path || "");
    if (!target || !path.isAbsolute(target) || !fs.existsSync(target)) {
      throw Error("File no longer exists.");
    }
    const ext = path.extname(target).toLowerCase();
    if (DANGEROUS_OPEN_EXTENSIONS.has(ext)) {
      shell.showItemInFolder(target);
      logAccess({ category: "file", target: path.basename(target), detail: "Revealed executable/script safely in Explorer", local: true });
      return { ok: true, revealed: true };
    }
    await confirm("Open this file?", target);
    const err = await shell.openPath(target);
    if (err) throw Error(err);
    logAccess({ category: "file", target: path.basename(target), detail: "Opened file with default Windows app", local: true });
    return { ok: true };
  }
  if (op === "revealLocalFile") {
    const target = String(a?.path || "");
    if (!target || !path.isAbsolute(target) || !fs.existsSync(target)) {
      throw Error("File no longer exists.");
    }
    shell.showItemInFolder(target);
    logAccess({ category: "file", target: path.basename(target), detail: "Revealed file in Explorer", local: true });
    return { ok: true };
  }
  if (op === "checkUpdateManifest") {
    // Honest local manifest check; signed auto-updates require a release server & code-signing certificate.
    const r = await dialog.showOpenDialog(window, {
      properties: ["openFile"],
      title: "Select Kai update manifest.json to verify",
      filters: [{ name: "JSON Manifest", extensions: ["json"] }],
    });
    if (r.canceled || !r.filePaths[0]) return { canceled: true };
    const manifestPath = r.filePaths[0];
    const parsed = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
    if (!Array.isArray(parsed)) throw Error("Invalid manifest format.");
    const okCount = parsed.filter((e) => e && typeof e.path === "string" && /^[0-9A-Fa-f]{64}$/.test(String(e.hash || ""))).length;
    return { ok: true, fileCount: parsed.length, validHashes: okCount, signed: false, note: "Verified manifest structure locally. Authenticode auto-updates require a signed release feed." };
  }
  if (op === "screenCaptureDone") {
    capturePreviewActive = false;
    broadcastSensors();
    return true;
  }
  if (op === "frame") requirePermission("camera");
  if (op === "stt" || op === "wakeCheck") requirePermission("microphone");
  if (op === "media" && a.action !== "get") requirePermission("media");
  if (op === "weather" || op === "news" || op === "webSearch" || op === "currency" || op === "define") requirePermission("internet");
  if (op === "currentLocation") {
    if (isOffline(config)) throw Error("Offline mode is enabled. Turn it off in Privacy settings first.");
    if (a?.allowIpFallback) {
      requirePermission("internet");
      await confirm(
        "Use approximate IP location via ipwho.is?",
        "Windows Location Services were unavailable. If you continue, ipwho.is will see your IP address to determine your city for Open-Meteo weather.",
      );
    }
  }
  if (op === "desktop") {
    requirePermission("desktopControl");
    if (!taskControlActive)
      throw Error("Confirm this screen task before Kai controls mouse or keyboard.");
  }
  if (op === "filesIndex" || op === "filesSearch") {
    logAccess({ category: "file", target: op === "filesIndex" ? "File index" : "File search", detail: op === "filesIndex" ? "Indexed approved folders" : `Searched: ${String(a?.query || "").slice(0, 60)}`, local: true });
  }
  if (op === "filesApplyOrganize" || op === "filesUndoOrganize") {
    logAccess({ category: "file", target: "Organizer", detail: op === "filesApplyOrganize" ? "Applied previewed folder organization" : "Undid folder organization batch", local: true });
  }
  if (op === "knowledgeAdd" || op === "knowledgeAddFolder") {
    logAccess({ category: "knowledge", target: op === "knowledgeAddFolder" ? "Folder" : "Document", detail: "Indexed local source into Knowledge", local: true });
  }
  if (op === "knowledgeSearch") {
    const res = await rpc(op, a, id);
    if (a?.cloud === true && config.cloudKnowledge !== true) {
      throw Error("Sharing Knowledge sources with cloud AI is off. Enable it in Privacy settings.");
    }
    return res;
  }
  if (op === "knowledgeAddDefault") {
    return rpc("knowledgeAdd", a, id);
  }
  if (backend.has(op)) {
    if (op === "briefingData") {
      return rpc(op, { ...a, offline: isOffline(config), internet: isInternetEnabled() }, id);
    }
    if (op === "filesIndex" || op === "filesPreviewOrganize") {
      const defaults = {
        documents: app.getPath("documents"),
        downloads: app.getPath("downloads"),
        desktop: app.getPath("desktop"),
        pictures: app.getPath("pictures"),
      };
      return rpc(op, { ...a, defaultRoots: defaults }, id);
    }
    return rpc(op, a, id);
  }
  switch (op) {
    case "inapp":
      requirePermission("internet");
      if (a?.op === "clearCache") {
        const ses = session.fromPartition(BROWSER_PARTITION);
        await ses.clearCache();
        await ses.clearStorageData({ storages: ["serviceworkers", "shadercache", "cachestorage"] });
        return { ok: true };
      }
      return inAppBrowser.handle(a);
    case "browserWindow": {
      requirePermission("internet");
      if (a?.op === "open") {
        const url = webTarget(a.url);
        const pop = new BrowserWindow({
          width: 1120,
          height: 760,
          minWidth: 520,
          minHeight: 400,
          autoHideMenuBar: true,
          title: String(a.title || "Kai Browser").slice(0, 80),
          icon,
          backgroundColor: "#180a14",
          webPreferences: {
            sandbox: true,
            contextIsolation: true,
            nodeIntegration: false,
            partition: BROWSER_PARTITION,
          },
        });
        const popWc = pop.webContents;
        inAppBrowser.setWebview(popWc);
        browserWindows.set(pop.id, pop);
        pop.on("closed", () => browserWindows.delete(pop.id));
        try {
          await safeLoadURL(popWc, url);
          requirePermission("internet");
        } catch (err) {
          browserWindows.delete(pop.id);
          if (!pop.isDestroyed()) pop.destroy();
          throw err;
        }
        return { ok: true, id: pop.id, wcId: popWc.id, url: popWc.getURL(), title: popWc.getTitle() };
      }
      if (a?.op === "close") {
        const needle = String(a.match || "").trim().toLowerCase();
        let closed = 0;
        for (const [wid, pop] of [...browserWindows]) {
          if (pop.isDestroyed()) {
            browserWindows.delete(wid);
            continue;
          }
          const u = (pop.webContents.getURL() || "").toLowerCase();
          const t = (pop.webContents.getTitle() || "").toLowerCase();
          if (!needle || matchesBrowserSite(needle, u, t)) {
            pop.close();
            browserWindows.delete(wid);
            closed++;
          }
        }
        return { ok: true, closed };
      }
      if (a?.op === "list") {
        return [...browserWindows.values()]
          .filter((p) => !p.isDestroyed())
          .map((p) => ({ id: p.id, url: p.webContents.getURL(), title: p.webContents.getTitle() }));
      }
      throw Error("Unsupported browser window operation.");
    }
    case "taskStart": {
      if (startingLive || live.active() || startingScreenTask) throw Error("Stop the current screen session first.");
      startingScreenTask = true;
      try {
        if (a?.screen) requirePermission("screen");
        if (a?.control) requirePermission("desktopControl");
        if (a?.screen || a?.control) {
          await confirm(
            a?.control
              ? "Allow Kai to inspect and control your screen for this task?"
              : "Allow Kai to inspect your screen for this task?",
            String(a?.goal || "").slice(0, 300) +
                (a?.screen ? "\n\nKai will ask separately before each screen image is sent to a cloud provider." : "") +
                "\n\nPress Escape or Stop at any time to abort immediately.",
          );
        }
        taskScreenActive = Boolean(a?.screen);
        taskControlActive = Boolean(a?.control);
        broadcastSensors();
        if (taskControlActive) {
          try {
            globalShortcut.unregister("Escape");
            globalShortcut.register("Escape", () => {
              taskScreenActive = false;
              taskControlActive = false;
              broadcastSensors();
              try {
                globalShortcut.unregister("Escape");
              } catch {}
              post({ event: "stopTask" });
            });
          } catch {}
        }
        logAccess({ category: "screen", target: "Screen task", detail: taskControlActive ? "Started inspect + control task" : "Started screen inspection task", local: true });
        return { screen: taskScreenActive, control: taskControlActive };
      } finally {
        startingScreenTask = false;
      }
    }
    case "taskEnd":
      if (startingLive || live.active()) return true;
      taskScreenActive = false;
      taskControlActive = false;
      broadcastSensors();
      try {
        globalShortcut.unregister("Escape");
      } catch {}
      return true;
    case "screenTask": {
      requirePermission("screen");
      if (!taskScreenActive)
        throw Error("Confirm this screen task before capturing the display.");
      return captureDisplayAtCursor(72, 1280);
    }
    case "copy":
      if (typeof a.text !== "string" || a.text.length > 1000000)
        throw Error("Cannot copy this reply.");
      require("electron").clipboard.writeText(a.text);
      return true;
    case "min":
      return window.minimize();
    case "max":
      return window.isMaximized() ? window.unmaximize() : window.maximize();
    case "close":
      return window.close();
    case "quit":
      return app.quit();
    case "compact": {
      if (!compact) {
        wasMaximized = window.isMaximized();
        if (wasMaximized) window.unmaximize();
        oldBounds = window.getBounds();
      }
      compact = !compact;
      window.setMinimumSize(compact ? 300 : 590, compact ? 240 : 420);
      window.setAlwaysOnTop(compact);
      if (compact) window.setSize(365, 330);
      else {
        window.setBounds(oldBounds);
        if (wasMaximized) window.maximize();
      }
      return compact;
    }
    case "screen": {
      requirePermission("screen");
      const fromSpotlight = a?.source === "spotlight";
      if (fromSpotlight) spotlight?.setPinned(true);
      try {
        await confirm(
          "Capture your current display?",
          "Review the screenshot before sending. Cloud providers require a separate confirmation.",
        );
        const img = await captureDisplayAtCursor(88, 1600);
        capturePreviewActive = true;
        broadcastSensors();
        logAccess({ category: "screen", target: fromSpotlight ? "Spotlight" : "Workspace", detail: "Captured active display for preview", local: true });
        return img;
      } finally {
        if (fromSpotlight) spotlight?.setPinned(false);
      }
    }
    case "approve":
      await confirm(
        "Run this suggestion from Kai?",
        String(a.text).slice(0, 500),
      );
      return true;
    case "notify":
      if (!Notification.isSupported()) return false;
      new Notification({
        title: "Kai reminder",
        body: String(a.text).slice(0, 200),
        icon,
      }).show();
      return true;
    case "logs":
      return shell.openPath(logs);
    case "export": {
      const result = await dialog.showSaveDialog(window, {
        title: "Save unencrypted JSON",
        defaultPath: a.diagnostics ? "Kai-Diagnostics.json" : "Kai-Memory.json",
      });
      if (result.canceled) return false;
      fs.writeFileSync(
        result.filePath,
        JSON.stringify(a.diagnostics || (await rpc("rows")), null, 2),
      );
      return true;
    }
    case "import": {
      const result = await dialog.showOpenDialog(window, {
        properties: ["openFile"],
        filters: [{ name: "Memory JSON", extensions: ["json"] }],
      });
      if (result.canceled) return false;
      const f = result.filePaths[0];
      if (fs.statSync(f).size > 8e6) throw Error("File exceeds 8 MB.");
      let rows;
      try {
        rows = JSON.parse(fs.readFileSync(f, "utf8").replace(/^\uFEFF/, ""));
      } catch {
        throw Error("Select a valid Kai memory JSON export.");
      }
      if (!Array.isArray(rows) || rows.length > 2000)
        throw Error("Choose a list of up to 2,000 memories.");
      await confirm(
        "Add " + rows.length + " entries to Memory?",
        "This will keep your existing entries.",
      );
      return rpc("restore", { rows });
    }
    case "choose": {
      const name = appName(a.name);
      const r = await dialog.showOpenDialog(window, {
        properties: ["openFile"],
        filters: [{ name: "Application", extensions: ["exe"] }],
      });
      if (!r.canceled && /\.exe$/i.test(r.filePaths[0])) {
        await confirm("Use this executable for " + name + "?", r.filePaths[0]);
        const next = {
          ...config,
          paths: { ...(config.paths || {}), [name]: r.filePaths[0] },
        };
        await rpc("config", next);
        config = next;
      }
      return config.paths || {};
    }
    case "ollama": {
      const candidates = [
        path.join(local, "Programs", "Ollama", "ollama.exe"),
        process.env.ProgramFiles
          ? path.join(process.env.ProgramFiles, "Ollama", "ollama.exe")
          : "",
        ...(process.env.PATH || "")
          .split(path.delimiter)
          .filter(Boolean)
          .map((dir) => path.join(dir, "ollama.exe")),
      ];
      const f = candidates.find(
        (candidate) => candidate && fs.existsSync(candidate),
      );
      if (win && f) {
        if (a.auto && (testing || config.autoOllama === false)) return false;
        const child = spawn(f, ["serve"], {
          detached: true,
          stdio: "ignore",
          windowsHide: true,
        });
        child.on("error", () => log("Ollama startup failed"));
        child.unref();
        return true;
      }
      if (!a.auto) {
        await confirm("Open Ollama’s official Windows download page?");
        await shell.openExternal("https://ollama.com/download/windows");
      }
      return false;
    }
    case "webAction":
    case "spotifyAction":
    case "gmailDraft":
      return runBrowserAction(op, a);
    case "url": {
      requirePermission("internet");
      const url = webTarget(a.url, { allowLocal: true });
      await confirm("Open this website in your browser?", url);
      await shell.openExternal(url);
      return "Browser request sent.";
    }
    case "folder": {
      requirePermission("automation");
      if (
        !["documents", "downloads", "pictures", "desktop", "music"].includes(
          a.name,
        )
      )
        throw Error("Unsupported folder.");
      const err = await shell.openPath(app.getPath(a.name));
      if (err) throw Error(err);
      return "Opened " + a.name + ".";
    }
    case "notepad":
    case "open": {
      requirePermission("automation");
      const targetName = String(a?.name || "").trim().toLowerCase();
      if (op === "open" && targetName !== "notepad") {
        await checkAppPolicy(targetName, "open");
        const exePath = Object.hasOwn(apps, targetName)
          ? await locate(targetName)
          : discoveredApps[targetName];
        if (!exePath || !fs.existsSync(exePath)) throw Error("App not found. Refresh installed apps or choose its executable in Settings.");
        const res = await launch(exePath);
        logAccess({ category: "app", target: targetName, detail: "Launched app", local: true });
        return res;
      }
      if (!win) throw Error("Notepad requires Windows.");
      await checkAppPolicy("notepad", op === "notepad" ? "write note in" : "open");
      const result = await openNotepad({
        systemRoot: sys,
        local,
        custom: config.paths?.notepad,
        documents: app.getPath("documents"),
        confirm,
        text: op === "notepad" ? a.text : undefined,
      });
      logAccess({ category: "app", target: "notepad", detail: op === "notepad" ? "Created note file" : "Opened Notepad", local: true });
      if (op === "open") return "Notepad launch requested.";
      return result;
    }
    case "end": {
      requirePermission("automation");
      const targetName = appName(a.name, discoveredApps);
      const exe = Object.hasOwn(apps, targetName) ? apps[targetName][0] : path.basename(discoveredApps[targetName]);
      if (targetName === "explorer") throw Error("Use Windows to close Explorer.");
      await checkAppPolicy(targetName, "close");
      await confirm(
        "Ask all " + exe + " windows to close?",
        "Save your work first.",
      );
      await exec(system("taskkill.exe"), ["/IM", exe], { windowsHide: true });
      logAccess({ category: "app", target: targetName, detail: "Sent close request", local: true });
      return "Close request sent.";
    }
    case "power": {
      requirePermission("power");
      const plans = {
        lock: ["rundll32.exe", "user32.dll,LockWorkStation"],
        restart: ["shutdown.exe", "/r", "/t", "0"],
        shutdown: ["shutdown.exe", "/s", "/t", "0"],
        sleep: [
          "WindowsPowerShell/v1.0/powershell.exe",
          "-NoProfile",
          "-NonInteractive",
          "-Command",
          'Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.Application]::SetSuspendState("Suspend",$false,$false)',
        ],
      };
      if (!Object.hasOwn(plans, a.name)) throw Error("Unsupported action.");
      await confirm(
        "Really " + a.name + " this PC now?",
        "Save your work first. This may interrupt active applications.",
      );
      const [exe, ...args] = plans[a.name];
      await exec(system(exe), args, { windowsHide: true });
      return "Windows received the request.";
    }
    default:
      throw Error("Unsupported request.");
  }
}
function show() {
  if (!window) return;
  window.show();
  if (window.isMinimized()) window.restore();
  window.focus();
}
app.setPath("userData", path.join(home, "browser"));
app.commandLine.appendSwitch("autoplay-policy", "no-user-gesture-required");
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on("second-instance", show);
  app.setAppUserModelId("Kai.Companion");
  app
    .whenReady()
    .then(() => {
      fs.mkdirSync(data, { recursive: true });
      fs.mkdirSync(logs, { recursive: true });
      boot();
      const browserSession = session.fromPartition(BROWSER_PARTITION);
      browserSession.webRequest.onBeforeRequest(({ resourceType, url }, cb) => {
        const allowed = isInternetEnabled() && (resourceType !== "mainFrame" || Boolean(allowedBrowserTarget(url)));
        cb({ cancel: url !== "about:blank" && !allowed });
      });
      const chromeFull = process.versions.chrome || "152.0.0.0";
      const chromeMajor = chromeFull.split(".")[0];
      browserSession.setUserAgent(
        cleanBrowserUA(browserSession.getUserAgent()),
        "en-US,en;q=0.9",
      );
      browserSession.webRequest.onBeforeSendHeaders((details, cb) => {
        const headers = { ...details.requestHeaders };
        for (const k of Object.keys(headers)) {
          const lk = k.toLowerCase();
          if (lk === "user-agent") headers[k] = cleanBrowserUA(headers[k]);
          else if (lk === "sec-ch-ua") {
            headers[k] = `"Google Chrome";v="${chromeMajor}", "Chromium";v="${chromeMajor}", "Not_A Brand";v="24"`;
          } else if (lk === "sec-ch-ua-full-version-list") {
            headers[k] = `"Google Chrome";v="${chromeFull}", "Chromium";v="${chromeFull}", "Not_A Brand";v="24.0.0.0"`;
          }
        }
        cb({ requestHeaders: headers });
      });
      const allowedBrowserPermissions = new Set([
        "fullscreen",
        "mediaKeySystem",
        "clipboard-sanitized-write",
        "pointerLock",
        "speaker-selection",
      ]);
      browserSession.setPermissionRequestHandler(
        (_sender, permission, cb) => {
          cb(isInternetEnabled() && allowedBrowserPermissions.has(permission));
        },
      );
      browserSession.setPermissionCheckHandler(
        (_sender, permission) => isInternetEnabled() && allowedBrowserPermissions.has(permission),
      );
      app.on("web-contents-created", (_event, contents) => {
        if (contents.session === browserSession) protectBrowserContents(contents);
      });
      window = new BrowserWindow({
        width: 1220,
        height: 825,
        minWidth: 590,
        minHeight: 420,
        frame: false,
        roundedCorners: true,
        icon,
        backgroundColor: "#180a14",
        webPreferences: {
          sandbox: true,
          contextIsolation: true,
          nodeIntegration: false,
          webviewTag: true,
          backgroundThrottling: true,
          preload: path.join(__dirname, "preload.cjs"),
        },
      });
      const wc = window.webContents;
      wc.setWindowOpenHandler(() => ({ action: "deny" }));
      wc.on("will-navigate", (e) => e.preventDefault());
      wc.on("will-attach-webview", (event, webPreferences, params) => {
        delete webPreferences.preload;
        delete webPreferences.preloadURL;
        webPreferences.nodeIntegration = false;
        webPreferences.contextIsolation = true;
        webPreferences.sandbox = true;
        webPreferences.webSecurity = true;
        webPreferences.allowRunningInsecureContent = false;
        webPreferences.partition = BROWSER_PARTITION;
        params.partition = BROWSER_PARTITION;
        const src = String(params.src || "about:blank");
        if (src !== "about:blank") {
          const target = allowedBrowserTarget(src);
          if (target) params.src = target;
          else event.preventDefault();
        }
      });
      session.defaultSession.setPermissionRequestHandler(
        (sender, permission, cb, details) => {
          cb(
            sender === wc &&
              permission === "media" &&
              details.mediaTypes?.length > 0 &&
              details.mediaTypes.every((t) =>
                devices.has(t === "audio" ? "microphone" : "camera"),
              ),
          );
        },
      );
      session.defaultSession.setPermissionCheckHandler(
        (sender, permission, origin, details) =>
          sender === wc &&
          permission === "media" &&
          devices.has(details.mediaType === "audio" ? "microphone" : "camera"),
      );
      session.defaultSession.setDisplayMediaRequestHandler?.(async (_request, callback) => {
        try {
          if (!systemAudioActive) return callback({});
          const sources = await desktopCapturer.getSources({ types: ["screen"] });
          if (!sources.length) return callback({});
          callback({ video: sources[0], audio: "loopback" });
        } catch {
          callback({});
        }
      });
      syncServer = createSyncServer({
        isOffline: () => isOffline(config),
        logAccess,
        getState: async () => {
          const [rows, chat, briefing] = await Promise.all([
            rpc("rows"),
            rpc("chatLoad").catch(() => ({ messages: [] })),
            rpc("briefingData").catch(() => ({})),
          ]);
          return {
            rows,
            messages: chat?.messages || [],
            briefing: { tasks: briefing?.tasks?.length || 0, reminders: briefing?.reminders?.length || 0 },
          };
        },
        saveItem: (item) => rpc("save", item),
        toggleItem: async (id, done) => {
          const rows = await rpc("rows");
          const match = (rows || []).find((r) => String(r.id) === String(id));
          if (match) await rpc("save", { ...match, done });
        },
      });
      ipcMain.handle("request", async (e, op, a, id) => {
        const spotWc = spotlight?.webContents();
        const orbWc = orb?.webContents();
        const notchWc = liveNotch?.webContents();
        const senderRole =
          e.sender === wc ? "workspace" : e.sender === spotWc ? "spotlight" : e.sender === orbWc ? "orb" : e.sender === notchWc ? "notch" : null;
        if (!senderRole || e.senderFrame !== e.sender.mainFrame)
          throw Error("Invalid sender.");
        try {
          return await route(op, a, id, senderRole);
        } catch (error) {
          throw Error(error.message);
        }
      });
      if (screen && !testing) {
        spotlight = createSpotlight({
          BrowserWindow,
          screen,
          icon,
          root,
          preload: path.join(__dirname, "preload.cjs"),
        });
        orb = createOrb({
          BrowserWindow,
          screen,
          icon,
          root,
          preload: path.join(__dirname, "preload.cjs"),
          onBoundsChanged: (orbBounds) => {
            config = { ...config, orbBounds };
            rpc("config", config).catch(() => {});
          },
        });
        liveNotch = createLiveNotch({
          BrowserWindow,
          screen,
          icon,
          root,
          preload: path.join(__dirname, "preload.cjs"),
        });
        liveCursor = createLiveCursor({
          BrowserWindow,
          screen,
          root,
        });
      }
      tray = new Tray(icon);
      tray.setToolTip("Kai");
      tray.setContextMenu(
        Menu.buildFromTemplate([
          { label: "Spotlight (Alt+Space)", click: () => spotlight?.show() },
          { label: "Ask my screen", click: () => spotlight?.show({ mode: "screen" }) },
          { label: "Toggle floating Orb", click: () => route("orbToggle") },
          { label: "Show Workspace", click: show },
          { label: "Stop active sensors", click: () => route("killSensors") },
          { type: "separator" },
          { label: "Quit Kai", click: () => app.quit() },
        ]),
      );
      tray.on("click", show);
      window.on("hide", () => live.stop());
      wc.on("did-start-loading", () => live.stop());
      wc.on("render-process-gone", () => live.stop());
      window.on("minimize", () => {
        live.stop();
        devices.clear();
        broadcastSensors();
        post({ event: "hide" });
        if (config.tray) window.hide();
      });
      window.on("close", (e) => {
        if (config.tray && !quitting) {
          e.preventDefault();
          devices.clear();
          broadcastSensors();
          post({ event: "hide" });
          window.hide();
        }
      });
      registerShortcuts();
      window.loadFile(path.join(root, "dist", "index.html"));
    })
    .catch((e) => {
      dialog.showErrorBox("Kai could not start", e.message);
      app.quit();
    });
  app.on("window-all-closed", () => app.quit());
  app.on("before-quit", (e) => {
    if (quitting) return;
    e.preventDefault();
    quitting = true;
    live.stop();
    connections.stop();
    syncServer?.stop?.().catch(() => {});
    spotlight?.destroy();
    orb?.hide();
    liveNotch?.destroy();
    liveCursor?.destroy();
    globalShortcut.unregisterAll?.();
    shutdown().finally(() => app.quit());
  });
}
