const notch = document.getElementById("notch");
const phaseEl = document.getElementById("phase");
const metaEl = document.getElementById("meta");
const textEl = document.getElementById("text");

document.getElementById("pause").addEventListener("click", () => window.kai?.call("livePause"));
document.getElementById("stop").addEventListener("click", () => window.kai?.call("liveStop"));
document.getElementById("hide").addEventListener("click", () => window.kai?.call("liveNotch", { show: false }));

const PHASE_LABELS = {
  ready: "Ready",
  thinking: "Thinking",
  acting: "Acting",
  reading: "Reading",
  watching: "Watching",
  verifying: "Verifying",
  listening: "Listening",
  paused: "Paused",
  done: "Done",
  error: "Alert",
};

window.kai?.listen?.((ev) => {
  if (!ev || ev.event !== "notchState") return;
  const phase = String(ev.phase || "ready").toLowerCase();
  notch.dataset.phase = phase;
  phaseEl.textContent = PHASE_LABELS[phase] || phase;
  metaEl.textContent = ev.meta ? String(ev.meta).slice(0, 32) : "";
  if (ev.text) textEl.textContent = String(ev.text).slice(0, 120);
});
