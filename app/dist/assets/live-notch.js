const notch = document.getElementById("notch");
const phaseEl = document.getElementById("phase");
const metaEl = document.getElementById("meta");
const textEl = document.getElementById("text");
const progressEl = document.getElementById("progress");

const PHASE_LABELS = new Map([
  ["ready", "Ready"],
  ["thinking", "Thinking"],
  ["planning", "Planning"],
  ["acting", "Acting"],
  ["reading", "Reading"],
  ["watching", "Watching"],
  ["verifying", "Verifying"],
  ["listening", "Listening"],
  ["paused", "Paused"],
  ["done", "Done"],
  ["error", "Alert"],
]);
const ACTIVE_PHASES = new Set(["thinking", "planning", "acting", "reading", "watching", "verifying", "listening"]);

function bindControl(id, op, args, failure) {
  const button = document.getElementById(id);
  button.addEventListener("click", async () => {
    button.disabled = true;
    try {
      const result = await window.kai.call(op, args);
      if (result === false || result?.ok === false) throw new Error(failure);
    } catch {
      textEl.textContent = failure;
      textEl.title = failure;
      textEl.dataset.controlError = "true";
    } finally {
      button.disabled = false;
    }
  });
}

bindControl("pause", "livePause", {}, "Couldn’t pause Kai Live. Try again or press Stop.");
bindControl("stop", "liveStop", {}, "Couldn’t stop Kai Live. Press Esc to take over.");
bindControl("hide", "liveNotch", { show: false }, "Couldn’t hide the notch. Try again.");

window.kai?.listen?.((event) => {
  if (event?.event !== "notchState") return;
  const phase = String(event.phase || "ready").toLowerCase();
  const active = ACTIVE_PHASES.has(phase);
  const step = event.meta?.step;
  const hasStep = Number.isSafeInteger(step) && step > 0;
  const description = String(event.text || "Kai Live active").slice(0, 160);

  notch.dataset.phase = phase;
  notch.dataset.active = String(active);
  phaseEl.textContent = PHASE_LABELS.get(phase) || phase.slice(0, 24);
  metaEl.textContent = hasStep
    ? `Step ${step}`
    : typeof event.meta === "string" ? event.meta.slice(0, 36) : "";
  metaEl.hidden = !metaEl.textContent;
  textEl.textContent = description;
  textEl.title = description;
  delete textEl.dataset.controlError;

  progressEl.hidden = !active && phase !== "done";
  progressEl.dataset.mode = phase === "done" ? "complete" : "indeterminate";
});
