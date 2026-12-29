const cursor = document.getElementById("cursor");
const ripple = document.getElementById("ripple");
const label = document.getElementById("label");
const box = document.getElementById("box");
const boxLabel = document.getElementById("box-label");

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function positionLabel(element, anchorX, anchorY, offsetX, offsetY) {
  const margin = 5;
  const x = clamp(anchorX + offsetX, margin, window.innerWidth - element.offsetWidth - margin);
  const y = clamp(anchorY + offsetY, margin, window.innerHeight - element.offsetHeight - margin);
  element.style.left = `${x - anchorX}px`;
  element.style.top = `${y - anchorY}px`;
}

function moveCursor(event) {
  const x = Math.round(event.x);
  const y = Math.round(event.y);
  box.hidden = true;
  cursor.classList.toggle("instant", cursor.hidden || Boolean(event.instant));
  cursor.style.transform = `translate(${x}px, ${y}px)`;
  cursor.hidden = false;

  label.textContent = String(event.label || "").slice(0, 64);
  label.hidden = !label.textContent;
  if (!label.hidden) {
    const offsetX = x + label.offsetWidth + 31 > window.innerWidth ? -label.offsetWidth - 12 : 25;
    positionLabel(label, x, y, offsetX, 15);
  }

  ripple.classList.remove("pulse");
  if (event.click) {
    void ripple.offsetWidth;
    ripple.classList.add("pulse");
  }
}

function highlightTarget(event) {
  cursor.hidden = true;
  const { left, top, width, height } = event.box;
  const x = clamp(Math.round(left), 2, window.innerWidth - 20);
  const y = clamp(Math.round(top), 2, window.innerHeight - 20);
  const right = clamp(Math.round(left + width), x + 18, window.innerWidth - 2);
  const bottom = clamp(Math.round(top + height), y + 18, window.innerHeight - 2);
  box.style.left = `${x}px`;
  box.style.top = `${y}px`;
  box.style.width = `${right - x}px`;
  box.style.height = `${bottom - y}px`;
  boxLabel.textContent = String(event.label || "Target").slice(0, 64);
  box.hidden = false;

  const gap = 7;
  const offsetY = y >= boxLabel.offsetHeight + gap + 5
    ? -boxLabel.offsetHeight - gap
    : bottom + boxLabel.offsetHeight + gap + 5 <= window.innerHeight ? bottom - y + gap : gap;
  positionLabel(boxLabel, x, y, 0, offsetY);
}

window.kai?.listen?.((event) => {
  switch (event?.event) {
    case "cursorClear":
      cursor.hidden = true;
      box.hidden = true;
      break;
    case "cursorMove":
      moveCursor(event);
      break;
    case "cursorAnnotate":
      highlightTarget(event);
      break;
  }
});
