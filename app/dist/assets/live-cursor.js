const cursor = document.getElementById("cursor");
const ripple = document.getElementById("ripple");
const label = document.getElementById("label");
const box = document.getElementById("box");
const boxLabel = document.getElementById("box-label");

window.kai?.listen?.((ev) => {
  if (!ev) return;
  if (ev.event === "cursorClear") {
    cursor.hidden = true;
    box.hidden = true;
    return;
  }
  if (ev.event === "cursorMove") {
    box.hidden = true;
    cursor.classList.toggle("instant", Boolean(ev.instant));
    cursor.style.left = Math.round(ev.x) + "px";
    cursor.style.top = Math.round(ev.y) + "px";
    cursor.hidden = false;
    if (ev.label) {
      label.textContent = String(ev.label).slice(0, 64);
      label.hidden = false;
    } else {
      label.hidden = true;
    }
    if (ev.click) {
      ripple.classList.remove("pulse");
      void ripple.offsetWidth;
      ripple.classList.add("pulse");
    }
    return;
  }
  if (ev.event === "cursorAnnotate" && ev.box) {
    cursor.hidden = true;
    box.style.left = Math.round(ev.box.left) + "px";
    box.style.top = Math.round(ev.box.top) + "px";
    box.style.width = Math.max(18, Math.round(ev.box.width)) + "px";
    box.style.height = Math.max(18, Math.round(ev.box.height)) + "px";
    boxLabel.textContent = String(ev.label || "Target").slice(0, 64);
    box.hidden = false;
  }
});
