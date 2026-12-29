const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");

document.addEventListener("pointermove", (event) => {
  const card = event.target.closest(".app:not(.light,.still) .bloom-action-card");
  if (!card || reducedMotion.matches) return;
  const rect = card.getBoundingClientRect();
  card.style.setProperty("--glow-x", event.clientX - rect.left + "px");
  card.style.setProperty("--glow-y", event.clientY - rect.top + "px");
});
