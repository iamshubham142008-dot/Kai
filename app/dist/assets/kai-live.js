/* Kai Live: window observation and accessible desktop controls. */
(() => {
  "use strict";
  const call = (op, data = {}) => window.kai.call(op, data);
  let dialog,
    launcher,
    active = false,
    busy = false,
    observing = false,
    generation = 0,
    timer = null,
    lastFocus = null,
    controlsSignature = null;
  const el = (id) => dialog.querySelector("#kl-" + id);
  const message = (text, kind = "") => {
    const node = el("message");
    node.textContent = text;
    node.dataset.kind = kind;
  };
  const errorText = (e) =>
    String(e?.message || e || "Something went wrong.").replace(
      /^Error invoking remote method ['"][^'"]+['"]:\s*(?:Error:\s*)?/i,
      "",
    );
  const check = (result) => {
    if (result?.ok === false)
      throw new Error(result.error || result.message || "Action failed.");
    return result;
  };
  function update() {
    if (!dialog) return;
    dialog.querySelectorAll("[data-active]").forEach((node) => {
      node.disabled = !active || busy;
    });
    el("start").disabled = active || busy || !el("windows").value;
    el("windows").disabled = active || busy;
    el("refresh").disabled = active || busy;
    el("stop").disabled = !active;
    el("state").textContent = active
      ? busy
        ? "Working"
        : "Live"
      : "Not connected";
    el("state").dataset.active = String(active);
  }
  function renderObservation(observation) {
    if (!observation || !active) return;
    el("title").textContent = observation.title || "Selected window";
    const preview = el("preview");
    if (observation.image) {
      preview.src =
        "data:image/jpeg;base64," +
        observation.image.replace(/^data:image\/jpeg;base64,/, "");
      preview.hidden = false;
      el("empty-preview").hidden = true;
    } else {
      preview.hidden = true;
      el("empty-preview").hidden = false;
    }
    const list = el("controls");
    const controls = Array.isArray(observation.controls)
      ? observation.controls
      : [];
    el("control-count").textContent = `${controls.length} available`;
    const signature = JSON.stringify(controls);
    if (
      signature === controlsSignature ||
      list.contains(document.activeElement)
    )
      return;
    controlsSignature = signature;
    const scrollTop = list.scrollTop;
    list.replaceChildren();
    if (!controls.length) {
      const p = document.createElement("p");
      p.className = "kl-muted";
      p.textContent =
        "No accessible controls found. You can still use the preview or manual controls.";
      list.append(p);
      return;
    }
    controls.forEach((control) => {
      const row = document.createElement("div");
      row.className = "kl-control";
      const info = document.createElement("div");
      info.className = "kl-control-info";
      const name = document.createElement("strong");
      name.textContent = control.name || "Unnamed control";
      const role = document.createElement("small");
      role.textContent = control.role || "Control";
      info.append(name, role);
      row.append(info);
      const actions = document.createElement("div");
      actions.className = "kl-control-actions";
      (control.actions || []).forEach((op) => {
        if (!["invoke", "setValue", "scroll"].includes(op)) return;
        if (op === "setValue") {
          const input = document.createElement("input");
          input.type = "text";
          input.placeholder = "New value";
          input.setAttribute(
            "aria-label",
            `New value for ${control.name || "control"}`,
          );
          input.dataset.active = "";
          const button = document.createElement("button");
          button.type = "button";
          button.textContent = "Set";
          button.dataset.active = "";
          button.setAttribute(
            "aria-label",
            `Set value for ${control.name || "control"}`,
          );
          button.addEventListener("click", () =>
            act({ op, id: control.id, text: input.value }),
          );
          actions.append(input, button);
        } else if (op === "scroll") {
          ["up", "down"].forEach((direction) => {
            const button = document.createElement("button");
            button.type = "button";
            button.textContent = `Scroll ${direction}`;
            button.dataset.active = "";
            button.setAttribute(
              "aria-label",
              `Scroll ${control.name || "control"} ${direction}`,
            );
            button.addEventListener("click", () =>
              act({ op, id: control.id, direction }),
            );
            actions.append(button);
          });
        } else {
          const button = document.createElement("button");
          button.type = "button";
          button.textContent = "Activate";
          button.dataset.active = "";
          button.setAttribute(
            "aria-label",
            `Activate ${control.name || "control"}`,
          );
          button.addEventListener("click", () => act({ op, id: control.id }));
          actions.append(button);
        }
      });
      row.append(actions);
      list.append(row);
    });
    list.scrollTop = scrollTop;
    update();
  }
  function clearSession() {
    controlsSignature = null;
    el("preview").hidden = true;
    el("preview").removeAttribute("src");
    el("empty-preview").hidden = false;
    el("controls").replaceChildren();
    el("control-count").textContent = "0 available";
    el("title").textContent = "No window connected";
    el("type").value = "";
    el("goal").value = "";
    el("progress").textContent = "";
  }
  async function observe() {
    if (!active || busy || observing) return;
    observing = true;
    const token = generation;
    try {
      const result = check(await call("liveObserve"));
      if (token === generation && active && !busy) renderObservation(result);
    } catch (e) {
      if (token === generation && active)
        message(`Preview unavailable: ${errorText(e)}`, "error");
    } finally {
      observing = false;
    }
  }
  async function windows() {
    try {
      const list = await call("liveWindows");
      const select = el("windows");
      const previous = select.value;
      select.replaceChildren();
      const placeholder = document.createElement("option");
      placeholder.value = "";
      placeholder.textContent = "Choose a window";
      select.append(placeholder);
      (Array.isArray(list) ? list : []).forEach((item) => {
        const option = document.createElement("option");
        option.value = item.id;
        option.textContent = item.name || "Untitled window";
        select.append(option);
      });
      if ([...select.options].some((option) => option.value === previous))
        select.value = previous;
      message(
        list?.length
          ? "Choose a window to begin."
          : "No windows found. Open an app and refresh the list.",
      );
      update();
    } catch (e) {
      message(`Could not list windows: ${errorText(e)}`, "error");
    }
  }
  async function start() {
    if (busy || active || !el("windows").value) return;
    busy = true;
    const token = ++generation;
    update();
    message("Connecting to window…");
    try {
      const result = check(
        await call("liveStart", { id: el("windows").value }),
      );
      if (token !== generation) return;
      active = true;
      el("title").textContent = result.title || "Selected window";
      message("Connected. You are in control.");
    } catch (e) {
      if (token === generation)
        message(`Could not start: ${errorText(e)}`, "error");
    } finally {
      if (token === generation) {
        busy = false;
        update();
        if (active) observe();
      }
    }
  }
  async function stop(close = false) {
    const wasActive = active || busy;
    ++generation;
    active = false;
    busy = false;
    update();
    if (close && dialog.open) {
      dialog.close();
      lastFocus?.focus();
    }
    clearSession();
    if (wasActive) {
      try {
        check(await call("liveStop"));
        message("Live session stopped.");
      } catch (e) {
        message(`Could not stop session: ${errorText(e)}`, "error");
      }
    }
  }
  async function act(action) {
    if (!active || busy) return;
    busy = true;
    const token = generation;
    update();
    message("Performing action…");
    try {
      const result = check(await call("liveAct", { action }));
      if (token !== generation || !active) return;
      if (result.observation) renderObservation(result.observation);
      message(
        result.changed
          ? "Action completed. A change was observed."
          : "Action completed. No visible change was observed.",
        result.changed ? "success" : "",
      );
    } catch (e) {
      if (token === generation)
        message(`Action failed: ${errorText(e)}`, "error");
    } finally {
      if (token === generation) {
        busy = false;
        update();
        observe();
      }
    }
  }
  async function run() {
    const goal = el("goal").value.trim();
    if (!goal || !active || busy) return;
    if (typeof window.kaiLiveRun !== "function") {
      message("Live goal runner is unavailable.", "error");
      return;
    }
    busy = true;
    const token = generation;
    update();
    el("progress").textContent = "Starting…";
    message("Working on your goal. Stop or press Escape to take over.");
    try {
      const result = await window.kaiLiveRun(goal, (progress, observation) => {
        if (token === generation && observation) renderObservation(observation);
        if (token === generation)
          el("progress").textContent =
            typeof progress === "string" ? progress : JSON.stringify(progress);
      });
      if (token === generation) {
        el("progress").textContent = String(result || "Finished.");
        message("Goal run finished.", "success");
      }
    } catch (e) {
      if (token === generation) {
        el("progress").textContent = errorText(e);
        message("Goal run stopped or failed.", "error");
      }
    } finally {
      if (token === generation) {
        busy = false;
        update();
        observe();
      }
    }
  }
  function build() {
    dialog = document.createElement("dialog");
    dialog.className = "kai-live";
    dialog.setAttribute("aria-labelledby", "kl-heading");
    dialog.innerHTML = `
      <div class="kl-shell">
        <header class="kl-header">
          <div>
            <span class="kl-eyebrow">KAI STUDIO · 1.9</span>
            <h1 id="kl-heading">Kai Live</h1>
            <p>Choose one window to preview and control.</p>
          </div>
          <button
            id="kl-close"
            class="kl-close"
            type="button"
            aria-label="Close Kai Live"
          >
            ×
          </button>
        </header>
        <div class="kl-body">
          <section class="kl-connect" aria-label="Window connection">
            <div class="kl-connect-top">
              <div>
                <span class="kl-label">WINDOW</span>
                <h2 id="kl-title">No window connected</h2>
              </div>
              <span id="kl-state" class="kl-state">Not connected</span>
            </div>
            <div class="kl-row">
              <label class="kl-sr" for="kl-windows">Select a window</label
              ><select id="kl-windows">
                <option value="">Choose a window</option></select
              ><button id="kl-refresh" type="button">Refresh</button
              ><button id="kl-start" class="kl-primary" type="button">
                Start live</button
              ><button id="kl-stop" class="kl-stop" type="button">
                Stop / take over
              </button>
            </div>
            <p id="kl-message" class="kl-message" role="status" aria-live="polite">
              Choose a window to begin.
            </p>
          </section>
          <div class="kl-grid">
            <section class="kl-card kl-view">
              <div class="kl-card-head">
                <div>
                  <span class="kl-label">LIVE VIEW</span>
                  <h2>Window preview</h2>
                </div>
                <span class="kl-hint">Click the preview to interact</span>
              </div>
              <div class="kl-preview">
                <img
                  id="kl-preview"
                  alt="Live view of selected window. Click to interact."
                  hidden
                />
                <div id="kl-empty-preview" class="kl-empty">
                  <span aria-hidden="true">◉</span>
                  <p>Your window will appear here</p>
                </div>
              </div>
              <div class="kl-manual">
                <label for="kl-type">Type in window</label>
                <div class="kl-row">
                  <input
                    id="kl-type"
                    type="text"
                    placeholder="Text to type"
                    data-active
                  /><button id="kl-send-type" type="button" data-active>Type</button
                  ><label class="kl-sr" for="kl-key">Key</label
                  ><select id="kl-key" data-active>
                    <option>Enter</option>
                    <option>Tab</option>
                    <option>Shift+Tab</option>
                    <option>Backspace</option>
                    <option>Delete</option>
                    <option>Space</option>
                    <option>Home</option>
                    <option>End</option>
                    <option>PageUp</option>
                    <option>PageDown</option>
                    <option>ArrowUp</option>
                    <option>ArrowDown</option>
                    <option>ArrowLeft</option>
                    <option>ArrowRight</option></select
                  ><button id="kl-send-key" type="button" data-active>
                    Press key
                  </button>
                </div>
              </div>
            </section>
            <div class="kl-side">
              <section class="kl-card">
                <div class="kl-card-head">
                  <div>
                    <span class="kl-label">ASSISTED CONTROL</span>
                    <h2>Give Kai a goal</h2>
                  </div>
                </div>
                <label class="kl-sr" for="kl-goal">Describe your goal</label
                ><textarea
                  id="kl-goal" maxlength="800"
                  rows="3"
                  placeholder="Describe what you want to do in this window…"
                  data-active
                ></textarea>
                <div class="kl-goal-bottom">
                  <span class="kl-hint">You can stop at any time.</span
                  ><button id="kl-run" class="kl-primary" type="button" data-active>
                    Run goal
                  </button>
                </div>
                <p
                  id="kl-progress"
                  class="kl-progress"
                  role="status"
                  aria-live="polite"
                ></p>
              </section>
              <section class="kl-card kl-controls-card">
                <div class="kl-card-head">
                  <div>
                    <span class="kl-label">ACCESSIBILITY</span>
                    <h2>Window controls</h2>
                  </div>
                  <span id="kl-control-count" class="kl-hint">0 available</span>
                </div>
                <div id="kl-controls" class="kl-controls">
                  <p class="kl-muted">Connect a window to see its controls.</p>
                </div>
              </section>
            </div>
          </div>
          <p class="kl-footer">
            Press Esc or choose Stop / take over to end the live session.
          </p>
        </div>
      </div>
    `;
    document.body.append(dialog);
    el("close").addEventListener("click", () => stop(true));
    el("stop").addEventListener("click", () => stop());
    dialog.addEventListener("cancel", (e) => {
      e.preventDefault();
      stop(true);
    });
    el("refresh").addEventListener("click", windows);
    el("windows").addEventListener("change", update);
    el("start").addEventListener("click", start);
    el("preview").addEventListener("click", (e) => {
      const rect = e.currentTarget.getBoundingClientRect();
      if (rect.width && rect.height)
        act({
          op: "click",
          x: Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)),
          y: Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height)),
        });
    });
    el("send-type").addEventListener("click", () =>
      act({ op: "type", text: el("type").value }),
    );
    el("send-key").addEventListener("click", () =>
      act({ op: "key", key: el("key").value }),
    );
    el("run").addEventListener("click", run);
    update();
    timer = setInterval(observe, 1800);
  }
  function open() {
    if (!dialog) build();
    lastFocus = document.activeElement;
    if (!dialog.open) dialog.showModal();
    windows();
  }
  function install() {
    const nav = document.querySelector(".bloom-nav");
    if (!nav || nav.querySelector(".kl-launcher")) return;
    launcher = document.createElement("button");
    launcher.type = "button";
    launcher.className = "kl-launcher";
    launcher.setAttribute("aria-label", "Kai Live");
    launcher.dataset.sidebarTooltip = "Kai Live";
    launcher.innerHTML =
      '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><rect x="3" y="4" width="18" height="13" rx="3"></rect><path d="M8 21h8M12 17v4"></path><circle cx="12" cy="10.5" r="2.3"></circle></svg><span>Kai Live</span>';
    launcher.addEventListener("click", open);
    nav.insertBefore(launcher, nav.querySelector(".bloom-nav__sep"));
  }
  if (typeof window.kai?.listen === "function")
    window.kai.listen((event) => {
      if (event?.event !== "liveStopped" || !dialog) return;
      ++generation;
      active = false;
      busy = false;
      update();
      clearSession();
      message(event.reason ? errorText(event.reason) : "Live session stopped.");
    });
  new MutationObserver(install).observe(document.documentElement, {
    childList: true,
    subtree: true,
  });
  install();
})();
