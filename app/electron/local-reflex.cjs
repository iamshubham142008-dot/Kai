// Optional loopback-only local reflex bridge (Dive-Reflex / llama-server compatible).
// Never bundles fake weights; activates only when a user installs a GGUF model or configures
// a loopback llama-server endpoint (127.0.0.1 / localhost).
const fs = require("node:fs");
const path = require("node:path");

const REFLEX_MODEL_CANDIDATES = [
  "dive-reflex-0.6b-Q4_K_M.gguf",
  "dive-reflex-0.6b-Q5_K_M.gguf",
  "dive-vision-0.8b-Q4_K_M.gguf",
  "reflex.gguf",
];

function validateLoopbackUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== "string") return "";
  try {
    const u = new URL(rawUrl.trim());
    if (u.protocol !== "http:" && u.protocol !== "https:") return "";
    const host = u.hostname.toLowerCase();
    if (host !== "127.0.0.1" && host !== "localhost" && host !== "::1") return "";
    return u.origin + u.pathname.replace(/\/+$/, "");
  } catch {
    return "";
  }
}

function defaultReflexDir() {
  const base = process.env.LOCALAPPDATA || process.env.APPDATA || "";
  return base ? path.join(base, "Kai", "reflex-pack") : "";
}

function discoverLocalReflex({ endpoint = "", packDir = defaultReflexDir() } = {}) {
  const safeEndpoint = validateLoopbackUrl(endpoint);
  let modelPath = "";
  let modelSizeMb = 0;
  if (packDir && fs.existsSync(packDir)) {
    for (const file of REFLEX_MODEL_CANDIDATES) {
      const full = path.join(packDir, file);
      if (fs.existsSync(full)) {
        modelPath = full;
        try {
          modelSizeMb = Math.round(fs.statSync(full).size / (1024 * 1024));
        } catch {}
        break;
      }
    }
  }
  const serverPath = packDir && fs.existsSync(path.join(packDir, "llama-server.exe"))
    ? path.join(packDir, "llama-server.exe")
    : "";
  const configured = Boolean(safeEndpoint);
  return {
    configured,
    endpoint: safeEndpoint,
    modelPath,
    modelSizeMb,
    serverPath,
    summary: configured
      ? `Endpoint ready (${safeEndpoint})`
      : modelPath
        ? `GGUF found (${path.basename(modelPath)}, ${modelSizeMb} MB) — set loopback llama-server URL to enable`
        : "Not configured (optional loopback llama-server)",
  };
}

async function queryLocalReflex({
  endpoint,
  systemPrompt,
  grammar,
  goal,
  controlsSummary,
  fetchFn = fetch,
  timeoutMs = 2500,
  signal,
}) {
  const safe = validateLoopbackUrl(endpoint);
  if (!safe) return { ok: false, fallback: true, reason: "No loopback reflex endpoint configured." };
  const started = Date.now();
  const prompt = `${systemPrompt}\n\nGoal: ${String(goal || "").slice(0, 600)}\nControls: ${String(controlsSummary || "").slice(0, 2000)}\n\n«`;
  const body = {
    prompt,
    n_predict: 96,
    temperature: 0,
    cache_prompt: true,
    stop: ["\n", "»"],
    ...(grammar ? { grammar } : {}),
  };
  const timeoutSignal = AbortSignal.timeout(timeoutMs);
  const combined = signal ? AbortSignal.any([signal, timeoutSignal]) : timeoutSignal;
  try {
    const resp = await fetchFn(`${safe}/completion`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: combined,
    });
    if (!resp.ok) return { ok: false, fallback: true, reason: `Reflex HTTP ${resp.status}` };
    const data = await resp.json();
    const raw = `«${String(data?.content || "").trim()}${String(data?.content || "").includes("»") ? "" : "»"}`;
    return {
      ok: true,
      raw,
      elapsedMs: Date.now() - started,
    };
  } catch (error) {
    return { ok: false, fallback: true, reason: String(error?.message || "Reflex unavailable.") };
  }
}

module.exports = {
  REFLEX_MODEL_CANDIDATES,
  validateLoopbackUrl,
  defaultReflexDir,
  discoverLocalReflex,
  queryLocalReflex,
};
