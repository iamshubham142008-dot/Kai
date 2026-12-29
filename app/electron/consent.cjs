// Target-resolved consequential-action consent classifier for Kai Live.
// Looks up the actual UIA control behind an ID or coordinate so generic
// tool args like {"op":"invoke","id":"c5"} cannot bypass destructive approvals.

const UNLABELED = "unlabeled control";

const CONSEQUENTIAL_LABEL_RE =
  /\b(?:send|post|publish|tweet|reply|submit|delete|remove|trash|erase|purge|clear all|discard|permanently|buy|purchase|checkout|place order|pay(?: now)?|transfer|wire|confirm payment|sign out|log out|uninstall|format|factory reset|reset all|shutdown|shut down|restart|approve|authorize|grant access|revoke|share publicly|empty trash|drop table|force push)\b/i;

const MESSAGE_FIELD_RE =
  /\b(?:message|chat|comment|reply|tweet|post|compose|status|prompt|dm|whatsapp|slack|discord|teams|telegram|email body)\b/i;

const TEXT_ROLES = new Set(["edit", "document", "combobox", "richtext"]);
const BUTTON_ROLES = new Set(["button", "splitbutton", "menuitem", "hyperlink", "checkbox", "radiobutton", "tabitem"]);

function isConsequentialLabel(text) {
  return CONSEQUENTIAL_LABEL_RE.test(String(text || "").trim());
}

function isMessageFieldControl(control) {
  if (!control) return false;
  const role = String(control.role || "").toLowerCase();
  if (!TEXT_ROLES.has(role)) return false;
  return MESSAGE_FIELD_RE.test(String(control.name || ""));
}

function findControlAtPoint(controls, x, y) {
  if (!Array.isArray(controls) || !Number.isFinite(x) || !Number.isFinite(y)) return null;
  let best = null;
  let bestDist = Infinity;
  for (const c of controls) {
    if (c.bounds && Number.isFinite(c.bounds.width) && c.bounds.width > 0 && c.bounds.height > 0 && c.winWidth > 0 && c.winHeight > 0) {
      const lx = (c.bounds.left - c.winLeft) / c.winWidth;
      const ty = (c.bounds.top - c.winTop) / c.winHeight;
      const rx = lx + c.bounds.width / c.winWidth;
      const by = ty + c.bounds.height / c.winHeight;
      if (x >= lx && x <= rx && y >= ty && y <= by) {
        const area = c.bounds.width * c.bounds.height;
        if (!best || area < bestDist) {
          best = c;
          bestDist = area;
        }
      }
      continue;
    }
    if (Number.isFinite(c.x) && Number.isFinite(c.y)) {
      const d = Math.hypot(c.x - x, c.y - y);
      if (d < 0.04 && d < bestDist) {
        best = c;
        bestDist = d;
      }
    }
  }
  return best;
}

function controlRisk(control) {
  if (!control) return UNLABELED;
  const role = String(control.role || "").toLowerCase();
  const name = String(control.name || "").trim();
  if (TEXT_ROLES.has(role)) return null; // Focusing an input box is non-destructive.
  if (!name) return BUTTON_ROLES.has(role) ? UNLABELED : UNLABELED;
  if (isConsequentialLabel(name)) return name;
  return null;
}

/**
 * Returns a human-readable risk label when the action requires explicit user approval
 * in Smart Confirm mode, or `null` when the action is clearly low-risk.
 */
function approvalLabel(action, snapshot) {
  if (!action || typeof action !== "object") return UNLABELED;
  const controls = Array.isArray(snapshot?.controls) ? snapshot.controls : [];
  const op = String(action.op || "");
  const focused = controls.find((c) => c.focused) || null;

  switch (op) {
    case "scroll":
    case "annotate":
      return null;
    case "invoke":
    case "toggle":
    case "select":
    case "dblclick":
    case "rclick": {
      const control = action.id ? controls.find((c) => c.id === action.id) : null;
      return controlRisk(control);
    }
    case "click": {
      const byId = action.id ? controls.find((c) => c.id === action.id) : null;
      const target = byId || findControlAtPoint(controls, action.x, action.y);
      return controlRisk(target);
    }
    case "setValue": {
      const control = action.id ? controls.find((c) => c.id === action.id) : focused;
      if (typeof action.text === "string" && action.text.includes("\n") && isMessageFieldControl(control)) {
        return control.name || "message field newline";
      }
      if (control && isConsequentialLabel(control.name)) return control.name;
      return null;
    }
    case "type": {
      if (typeof action.text === "string" && action.text.includes("\n") && isMessageFieldControl(focused)) {
        return focused.name || "message field newline";
      }
      return null;
    }
    case "key": {
      const key = String(action.key || "").trim().toLowerCase();
      if (!key) return UNLABELED;
      if (/^(?:ctrl|control|cmd|meta|win)\+(?:enter|return)$/.test(key)) return action.key;
      if (/^shift\+delete$/.test(key)) return action.key;
      if (/^(?:alt\+f4|ctrl\+alt\+delete)$/.test(key)) return action.key;
      if (key === "enter" || key === "return") {
        if (isMessageFieldControl(focused)) return focused.name || "send message (Enter)";
        if (focused && BUTTON_ROLES.has(String(focused.role || "").toLowerCase())) {
          return isConsequentialLabel(focused.name) ? focused.name : (focused.name || UNLABELED);
        }
      }
      if (key === "space" && focused && BUTTON_ROLES.has(String(focused.role || "").toLowerCase())) {
        return isConsequentialLabel(focused.name) ? focused.name : null;
      }
      return null;
    }
    default:
      return UNLABELED;
  }
}

/**
 * Decides whether confirmation is required under the active controlMode.
 * - "always" (default): every mutating action requires user confirmation.
 * - "smart": safe reversible actions run immediately; consequential or unlabeled controls require confirmation.
 */
function requiresApproval(action, snapshot, controlMode = "always") {
  if (action?.op === "annotate") return { required: false, reason: null, consequential: false };
  const risk = approvalLabel(action, snapshot);
  const consequential = risk !== null;
  if (controlMode !== "smart") {
    return { required: true, reason: risk || "manual review", consequential };
  }
  return { required: consequential, reason: risk, consequential };
}

module.exports = {
  UNLABELED,
  isConsequentialLabel,
  isMessageFieldControl,
  findControlAtPoint,
  approvalLabel,
  requiresApproval,
};
