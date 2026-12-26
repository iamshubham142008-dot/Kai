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
const { apps, webTarget, appName } = require("./policy.cjs");
const { createInAppBrowser } = require("./inapp-browser.cjs");
const inAppBrowser = createInAppBrowser();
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
      partition: "persist:kai-browser",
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
  devices = new Set();
const pending = new Map();
const post = (obj) => {
  if (window && !window.isDestroyed()) window.webContents.send("update", obj);
};
const log = (text) =>
  fs.appendFileSync(
    path.join(logs, "kai.log"),
    new Date().toISOString() + " " + text + "\n",
  );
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
async function confirm(message, detail = "") {
  const res = await dialog.showMessageBox(window, {
    type: "question",
    message,
    detail,
    buttons: ["Cancel", "Allow"],
    defaultId: 0,
    cancelId: 0,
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
  if (!config[group])
    throw Error("Enable " + group + " in Privacy settings first.");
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
}
const testing = process.env.KAI_TEST_MODE === "1";
const connections = require("./connections.cjs").createConnections({
  data,
  safeStorage,
  cloud: require("./cloud.cjs"),
  post,
  confirm,
  getContextNotes: async (query) => {
    if (!config.cloudMemory) return "";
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
]);
async function route(op, a, id) {
  if (providerOps.has(op)) return connections.route(op, a, id);
  if (op === "cancel") {
    connections.cancel(id);
    if (pending.has(id)) worker?.stdin.write(JSON.stringify({ op, id }) + "\n");
    return;
  }
  if (op === "init") {
    const state = await rpc(op);
    config = state.config;
    applySettings();
    return {
      ...state,
      apps: Object.keys(apps),
      hotkey: globalShortcut.isRegistered("CommandOrControl+Shift+Space"),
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
    await rpc("config", next);
    config = next;
    applySettings();
    return config;
  }
  if (op === "restart") {
    if (restarting) throw Error("Restart in progress.");
    restarting = true;
    try {
      devices.clear();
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
    } else devices.delete(a.name);
    return true;
  }
  if (op === "frame") requirePermission("camera");
  if (op === "stt") requirePermission("microphone");
  if (op === "media" && a.action !== "get") requirePermission("media");
  if (op === "weather" || op === "news" || op === "webSearch" || op === "currency" || op === "define") requirePermission("internet");
  if (op === "desktop") {
    requirePermission("desktopControl");
    if (!taskControlActive)
      throw Error("Confirm this screen task before Kai controls mouse or keyboard.");
  }
  if (backend.has(op)) return rpc(op, a, id);
  switch (op) {
    case "inapp":
      requirePermission("internet");
      if (a?.op === "clearCache") {
        const ses = session.fromPartition("persist:kai-browser");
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
            partition: "persist:kai-browser",
          },
        });
        const popWc = pop.webContents;
        inAppBrowser.setWebview(popWc);
        browserWindows.set(pop.id, pop);
        pop.on("closed", () => browserWindows.delete(pop.id));
        popWc.setWindowOpenHandler(({ url: nextUrl }) => {
          try {
            webTarget(nextUrl);
          } catch {
            return { action: "deny" };
          }
          return { action: "allow", overrideBrowserWindowOptions: popupChildOptions() };
        });
        popWc.on("will-navigate", (ev, nextUrl) => {
          if (nextUrl === "about:blank") return;
          try {
            webTarget(nextUrl);
          } catch {
            ev.preventDefault();
          }
        });
        try {
          await safeLoadURL(popWc, url);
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
      if (a?.screen) requirePermission("screen");
      if (a?.control) requirePermission("desktopControl");
      if (a?.screen || a?.control) {
        await confirm(
          a?.control
            ? "Allow Kai to inspect and control your screen for this task?"
            : "Allow Kai to inspect your screen for this task?",
          String(a?.goal || "").slice(0, 300) +
            "\n\nPress Escape or Stop at any time to abort immediately.",
        );
      }
      taskScreenActive = Boolean(a?.screen);
      taskControlActive = Boolean(a?.control);
      if (taskControlActive) {
        try {
          globalShortcut.unregister("Escape");
          globalShortcut.register("Escape", () => {
            taskScreenActive = false;
            taskControlActive = false;
            try {
              globalShortcut.unregister("Escape");
            } catch {}
            post({ event: "stopTask" });
          });
        } catch {}
      }
      return { screen: taskScreenActive, control: taskControlActive };
    }
    case "taskEnd":
      taskScreenActive = false;
      taskControlActive = false;
      try {
        globalShortcut.unregister("Escape");
      } catch {}
      return true;
    case "screenTask": {
      requirePermission("screen");
      if (!taskScreenActive)
        throw Error("Confirm this screen task before capturing the display.");
      const primary = screen.getPrimaryDisplay();
      const list = await desktopCapturer.getSources({
        types: ["screen"],
        thumbnailSize: { width: 1280, height: 1280 },
      });
      const src =
        list.find((x) => x.display_id === String(primary.id)) ||
        (list.length === 1 ? list[0] : null);
      if (!src || src.thumbnail.isEmpty()) throw Error("Display unavailable.");
      return src.thumbnail.toJPEG(72).toString("base64");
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
      await confirm(
        "Capture the primary display?",
        "Review the screenshot before sending. Cloud providers require a separate confirmation.",
      );
      const primary = screen.getPrimaryDisplay();
      const list = await desktopCapturer.getSources({
        types: ["screen"],
        thumbnailSize: { width: 1600, height: 1600 },
      });
      const src =
        list.find((x) => x.display_id === String(primary.id)) ||
        (list.length === 1 ? list[0] : null);
      if (!src || src.thumbnail.isEmpty()) throw Error("Display unavailable.");
      return src.thumbnail.toJPEG(88).toString("base64");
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
      if (op === "open" && a.name !== "notepad")
        return launch(await locate(a.name));
      if (!win) throw Error("Notepad requires Windows.");
      const result = await openNotepad({
        systemRoot: sys,
        local,
        custom: config.paths?.notepad,
        documents: app.getPath("documents"),
        confirm,
        text: op === "notepad" ? a.text : undefined,
      });
      if (op === "open") return "Notepad launch requested.";
      return result;
    }
    case "end": {
      requirePermission("automation");
      const exe = apps[appName(a.name)][0];
      if (a.name === "explorer") throw Error("Use Windows to close Explorer.");
      await confirm(
        "Ask all " + exe + " windows to close?",
        "Save your work first.",
      );
      await exec(system("taskkill.exe"), ["/IM", exe], { windowsHide: true });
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
      const browserSession = session.fromPartition("persist:kai-browser");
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
        "storage-access",
        "top-level-storage-access",
        "speaker-selection",
      ]);
      browserSession.setPermissionRequestHandler(
        (_sender, permission, cb) => {
          cb(allowedBrowserPermissions.has(permission));
        },
      );
      browserSession.setPermissionCheckHandler(
        (_sender, permission) => allowedBrowserPermissions.has(permission),
      );
      app.on("web-contents-created", (_event, contents) => {
        if (contents.getType() !== "webview") return;
        inAppBrowser.setWebview(contents);
        contents.on("render-process-gone", () => {
          post({
            event: "browserError",
            wcId: contents.id,
            message: "This page stopped responding. Reload or clear browser cache.",
          });
        });
        contents.setWindowOpenHandler(({ url }) => {
          try {
            const safe = webTarget(url);
            if (isAuthPopupUrl(safe)) {
              return { action: "allow", overrideBrowserWindowOptions: popupChildOptions() };
            }
            post({ event: "browserNewTab", url: safe });
          } catch {}
          return { action: "deny" };
        });
        contents.on("will-navigate", (ev, url) => {
          if (url === "about:blank") return;
          try {
            webTarget(url);
          } catch {
            ev.preventDefault();
          }
        });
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
        webPreferences.partition = "persist:kai-browser";
        const src = String(params.src || "about:blank");
        if (src !== "about:blank") {
          try {
            params.src = webTarget(src);
          } catch {
            event.preventDefault();
          }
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
      ipcMain.handle("request", async (e, op, a, id) => {
        if (e.sender !== wc || e.senderFrame !== wc.mainFrame)
          throw Error("Invalid sender.");
        try {
          return await route(op, a, id);
        } catch (error) {
          throw Error(error.message);
        }
      });
      tray = new Tray(icon);
      tray.setToolTip("Kai");
      tray.setContextMenu(
        Menu.buildFromTemplate([
          { label: "Show Kai", click: show },
          { label: "Quit Kai", click: () => app.quit() },
        ]),
      );
      tray.on("click", show);
      window.on("minimize", () => {
        devices.clear();
        post({ event: "hide" });
        if (config.tray) window.hide();
      });
      window.on("close", (e) => {
        if (config.tray && !quitting) {
          e.preventDefault();
          devices.clear();
          post({ event: "hide" });
          window.hide();
        }
      });
      globalShortcut.register("CommandOrControl+Shift+Space", () => {
        show();
        post({ event: "listen" });
      });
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
    connections.stop();
    globalShortcut.unregisterAll();
    shutdown().finally(() => app.quit());
  });
}
