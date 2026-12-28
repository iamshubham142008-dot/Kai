const call = window.kai.call;
const listen = window.kai.listen;
const orb = document.getElementById("orb");
const badge = document.getElementById("orb-badge");
const menu = document.getElementById("orb-menu");

let dragging = false;
let moved = false;
let startX = 0;
let startY = 0;

orb.addEventListener("pointerdown", (e) => {
  if (e.button !== 0) return;
  dragging = true;
  moved = false;
  startX = e.screenX;
  startY = e.screenY;
  orb.setPointerCapture(e.pointerId);
});

orb.addEventListener("pointermove", (e) => {
  if (!dragging) return;
  const dx = e.screenX - startX;
  const dy = e.screenY - startY;
  if (Math.abs(dx) > 3 || Math.abs(dy) > 3) moved = true;
  if (moved) {
    startX = e.screenX;
    startY = e.screenY;
    call("orbMove", { dx, dy }).catch(() => {});
  }
});

orb.addEventListener("pointerup", () => {
  if (!dragging) return;
  dragging = false;
  if (!moved) {
    call("spotlightShow").catch(() => {});
  }
});

orb.addEventListener("contextmenu", (e) => {
  e.preventDefault();
  menu.hidden = false;
});

menu.addEventListener("mouseleave", () => {
  menu.hidden = true;
});

menu.querySelectorAll("button").forEach((btn) => {
  btn.addEventListener("click", () => {
    menu.hidden = true;
    const act = btn.dataset.act;
    if (act === "spotlight") call("spotlightShow");
    else if (act === "workspace") call("workspaceShow");
    else if (act === "listen") call("listenTrigger");
    else if (act === "briefing") call("briefingOpen");
    else if (act === "hide") call("orbHide");
  });
});

listen((msg) => {
  if (msg?.event !== "sensors" || !msg.sensors) return;
  const s = msg.sensors;
  const activeSensor = Boolean(s.mic || s.camera || s.screen);
  badge.hidden = !activeSensor;
  orb.dataset.state = s.offline ? "Offline" : s.state || (s.mic ? "Listening" : "Resting");
  const scale = 1 + Math.min(0.14, (s.level || 0) * 0.14);
  orb.querySelector(".orb-ring").style.transform = `scale(${scale.toFixed(3)})`;
});
