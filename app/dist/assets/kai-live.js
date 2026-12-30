/* Kai Live workspace, scoped to a user-selected window. */
(() => {
  "use strict";

  const call = (op, data = {}) => window.kai.call(op, data);
  window.kaiLiveV2 = true;
  let steererPromise;
  let liveSteerer = null;
  let agendaTimer = null;
  const loadSteerer = () => {
    if (!steererPromise) {
      steererPromise = import("./live-steerer.js").then((m) => {
        liveSteerer = new m.IncrementalWordSteerer({ stride: 3 });
        return liveSteerer;
      }).catch(() => null);
    }
    return steererPromise;
  };
  void loadSteerer();
  const icons = {
    monitor: '<rect x="3" y="4" width="18" height="13" rx="2"/><path d="M8 21h8m-4-4v4"/><circle cx="12" cy="10.5" r="2"/>',
    window: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18m-14-2.5h.01m3-.01h.01"/>',
    switch: '<path d="M4 7h15m-4-4 4 4-4 4M20 17H5m4 4-4-4 4-4"/>',
    refresh: '<path d="M20 7v5h-5M4 17v-5h5"/><path d="M6 7a7 7 0 0 1 11.6-1L20 9M4 15l2.4 3A7 7 0 0 0 18 17"/>',
    close: '<path d="m6 6 12 12M18 6 6 18"/>',
    pause: '<path d="M9 5v14m6-14v14"/>',
    play: '<path d="m8 5 12 7-12 7Z"/>',
    stop: '<rect x="6" y="6" width="12" height="12" rx="2"/>',
    voice: '<rect x="9" y="3" width="6" height="12" rx="3"/><path d="M5 11a7 7 0 0 0 14 0m-7 7v3m-3 0h6"/>',
    arrow: '<path d="M4 12h15m-6-6 6 6-6 6"/>',
    history: '<circle cx="12" cy="12" r="8"/><path d="M12 8v4l3 1"/>',
    keyboard: '<rect x="3" y="6" width="18" height="12" rx="2"/><path d="M7 10h.01M12 10h.01M17 10h.01M7 14h.01M10 14h4m3 0h.01"/>',
    chevron: '<path d="m8 10 4 4 4-4"/>',
    target: '<path d="M5 9V5h4m6 0h4v4m0 6v4h-4m-6 0H5v-4"/><circle cx="12" cy="12" r="2"/>',
  };
  const icon = (name) =>
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    icons[name] + "</svg>";

  let panel, launcher, activeWindow, observation, observedImage;
  let connection = "", task = "idle", manual = false, switching = false, pausing = false;
  let handoffPending = false;
  let connectedGeneration = 0, runGeneration = 0, manualGeneration = 0, pickerGeneration = 0, voiceGeneration = 0;
  let observing, controlsSignature, lastActivity, contextSnapshot, voiceActive = false;
  let timelineStarted = 0, timelineEnded = 0, timelineCurrent = null;
  const goalQueue = [];
  const queueLimit = 12;
  const finishedQueueStates = new Set(["Finished", "Confirmed by you", "Skipped"]);
  let queueStep, availableWindows = [], previousGoal = "";

  const nextQueuedStep = () => goalQueue.find((item) => item.state === "Queued");
  const queueNeedsWindow = () => Boolean(queueStep && (!activeWindow ||
    (queueStep.windowId && queueStep.windowId !== activeWindow.id) ||
    queueStep.handoffFrom === activeWindow.id));

  const el = (id) => panel.querySelector("#kl-" + id);
  const errorText = (error) =>
    String(error?.message || error || "Something went wrong.").replace(
      /^Error invoking remote method ['"][^'"]+['"]:\s*(?:Error:\s*)?/i,
      "",
    );
  const check = (result) => {
    if (result?.ok === false) throw Error(result.error || result.message || "Action failed.");
    return result;
  };
  const message = (text, kind = "") => {
    el("message").textContent = text;
    el("message").dataset.kind = kind;
  };

  function update() {
    if (!panel) return;
    const connected = Boolean(activeWindow);
    const active = connected && !connection && !switching && !pausing;
    const working = task === "running" || manual;
    const goalReady = active && !working && !handoffPending && !queueNeedsWindow() && el("goal").value.trim();
    el("picker").hidden = connected && !switching && connection !== "switch";
    el("windows").disabled = Boolean(connection);
    el("refresh").disabled = Boolean(connection);
    el("cancel-switch").hidden = !switching;
    el("cancel-switch").disabled = Boolean(connection);
    el("start").disabled = !el("windows").value || Boolean(connection);
    el("start").querySelector("span").textContent = switching ? "Request switch" : "Connect window";
    el("switch").disabled = !connected || Boolean(connection) || manual || switching || pausing;
    el("pause").disabled = !active || (task !== "running" && !manual);
    el("resume").disabled = !goalReady || task !== "paused";
    el("resume").querySelector("span").textContent = queueStep ? "Resume step" : "Resume";
    el("stop").disabled = (!connected && connection !== "start") || connection === "stop";
    el("run").disabled = !goalReady || task === "paused";
    el("run").querySelector("span").textContent = queueStep ? "Run step" : "Run goal";
    el("goal").disabled = queueStep ? task === "running" : !connected;
    el("voice").disabled = Boolean(queueStep) || (!active && !voiceActive) || !window.kaiVoiceSteer;
    el("voice").setAttribute("aria-pressed", String(voiceActive));
    el("voice").setAttribute("aria-label", voiceActive ? "Turn off voice steering" : "Start voice steering");
    const manualReady = active && !working && !queueNeedsWindow() && Boolean(observation);
    panel.querySelectorAll("[data-active]").forEach((node) => {
      node.disabled = !manualReady;
    });
    el("preview").style.cursor = manualReady ? "crosshair" : "default";
    const state = connection ? "connecting" : !connected ? "offline" : task === "paused" ? "paused" : working ? "working" : "live";
    el("state").dataset.state = state;
    el("state").querySelector("span").textContent = {
      offline: "Disconnected", connecting: "Connecting", paused: "Paused", working: "Working", live: "Connected",
    }[state];
    panel.dataset.state = state;
    updateQueue();
  }

  function activity(text, kind = "") {
    if (!text || text === lastActivity) return;
    lastActivity = text;
    const row = document.createElement("li");
    row.dataset.kind = kind;
    const label = document.createElement("span");
    label.textContent = text;
    const time = document.createElement("time");
    const now = new Date();
    time.dateTime = now.toISOString();
    time.textContent = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" }).format(now);
    row.append(label, time);
    const list = el("activity-list");
    list.prepend(row);
    while (list.children.length > 24) list.lastElementChild.remove();
    el("activity-empty").hidden = true;
  }

  function elapsed(start, end = Date.now()) {
    const seconds = Math.max(0, Math.floor((end - start) / 1000));
    return Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0");
  }

  function tickTimeline() {
    if (!timelineStarted || !panel) return;
    el("timeline-elapsed").textContent = elapsed(timelineStarted, timelineEnded || Date.now());
    if (timelineCurrent) timelineCurrent.time.textContent = elapsed(timelineCurrent.started);
  }

  function finishTimeline(state) {
    if (!timelineCurrent) return;
    timelineCurrent.row.dataset.state = state.toLowerCase().replace(/ /g, "-");
    timelineCurrent.status.textContent = state;
    timelineCurrent.time.textContent = elapsed(timelineCurrent.started);
    timelineCurrent = null;
  }

  function addTimeline(label) {
    finishTimeline("Finished");
    if (!timelineStarted) timelineStarted = Date.now();
    timelineEnded = 0;
    const row = document.createElement("li");
    row.dataset.state = "waiting";
    const content = document.createElement("div");
    const title = document.createElement("strong");
    title.textContent = label;
    const status = document.createElement("span");
    status.className = "kl-timeline-status";
    status.textContent = "Awaiting action";
    const time = document.createElement("time");
    time.textContent = "0:00";
    time.setAttribute("aria-label", "Step elapsed time");
    content.append(title, status);
    row.append(content, time);
    const list = el("timeline-list");
    list.append(row);
    while (list.children.length > 24) list.firstElementChild.remove();
    list.scrollTop = list.scrollHeight;
    el("timeline-empty").hidden = true;
    timelineCurrent = { row, status, time, started: Date.now() };
    tickTimeline();
  }

  function timelineEvent(label, state) {
    addTimeline(label);
    finishTimeline(state);
  }

  function resetTimeline() {
    timelineStarted = timelineEnded = 0;
    timelineCurrent = null;
    el("timeline-list").replaceChildren();
    el("timeline-empty").hidden = false;
    el("timeline-elapsed").textContent = "0:00";
  }

  const fraction = (value) => Number.isFinite(value) && value >= 0 && value <= 1;

  function renderTarget(action) {
    const target = el("target");
    el("target-label").hidden = !action;
    if (!action) {
      target.hidden = true;
      return;
    }
    const controls = observation?.controls || [];
    const direct = action.id && controls.find((control) => control.id === action.id);
    const focus = !action.id && ["type", "key"].includes(action.op)
      ? controls.find((control) => control.focused)
      : null;
    const control = direct || focus;
    const label = control?.name || control?.role;
    const description = {
      click: "Click in the preview",
      dblclick: "Double-click in the preview",
      rclick: "Right-click in the preview",
      select: label ? "Select " + label : "Select item",
      toggle: label ? "Toggle " + label : "Toggle control",
      invoke: label ? "Activate " + label : "Activate control",
      setValue: label ? "Set value for " + label : "Set control value",
      type: label ? "Type into " + label : "Type in the window",
      key: "Press " + (action.key || "key"),
      scroll: "Scroll " + (action.direction || "") + (label ? " in " + label : ""),
    }[action.op] || "Review proposed action";
    el("target-label").textContent = description.trim();
    const point = ["click", "dblclick", "rclick"].includes(action.op) ? action : control;
    target.hidden = !observation?.image || !fraction(point?.x) || !fraction(point?.y);
    if (!target.hidden) {
      target.style.left = (point.x * 100) + "%";
      target.style.top = (point.y * 100) + "%";
    }
  }

  function step(text, action, view) {
    if (view) renderObservation(view);
    el("progress").textContent = typeof text === "string" ? text : String(text?.message || "");
    renderTarget(action);
    if (action) {
      activity(el("target-label").textContent, "action");
      addTimeline(el("target-label").textContent);
    }
  }

  function actionButton(text, label, action) {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = text;
    button.dataset.active = "";
    button.setAttribute("aria-label", label);
    button.addEventListener("click", () => act(action()));
    return button;
  }

  function renderControls(controls) {
    const list = el("controls");
    el("control-count").textContent = controls.length + " available";
    const signature = JSON.stringify(controls);
    if (signature === controlsSignature || list.contains(document.activeElement)) return;
    controlsSignature = signature;
    const scrollTop = list.scrollTop;
    list.replaceChildren();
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
      const actions = document.createElement("div");
      actions.className = "kl-control-actions";
      (control.actions || []).forEach((op) => {
        const target = { op, id: control.id };
        if (op === "setValue") {
          const input = document.createElement("input");
          input.type = "text";
          input.placeholder = "New value";
          input.dataset.active = "";
          input.setAttribute("aria-label", "New value for " + name.textContent);
          actions.append(input, actionButton("Set", "Set value for " + name.textContent, () => ({ ...target, text: input.value })));
        } else if (op === "scroll") {
          for (const direction of ["up", "down"]) {
            actions.append(actionButton("Scroll " + direction, "Scroll " + name.textContent + " " + direction,
              () => ({ ...target, direction })));
          }
        } else if (op === "invoke") {
          actions.append(actionButton("Activate", "Activate " + name.textContent, () => target));
        }
      });
      row.append(info, actions);
      list.append(row);
    });
    if (!controls.length) {
      const empty = document.createElement("p");
      empty.className = "kl-muted";
      empty.textContent = activeWindow ? "No accessible controls found." : "Connect a window to view its controls.";
      list.append(empty);
    }
    list.scrollTop = scrollTop;
  }

  function renderContext(view, controls) {
    const focused = controls.find((control) => control.focused);
    const focusLabel = focused ? [focused.name || "Unnamed control", focused.role].filter(Boolean).join(" · ") : "No focused control detected";
    const title = view.title || activeWindow.title;
    const controlNames = controls.map((control) => [control.id, control.name, control.role].join("\u0000")).sort().join("\u0001");
    const next = { title, focus: focused ? [focused.id, focused.name, focused.role].join("\u0000") : "", controlNames, count: controls.length };
    el("context-focus").textContent = focusLabel;
    el("context-controls").textContent = controls.length + (controls.length === 1 ? " accessible control" : " accessible controls");
    if (!contextSnapshot) {
      el("context-change").textContent = "First observation captured.";
    } else {
      const changes = [];
      if (next.title !== contextSnapshot.title) changes.push("Window title changed");
      if (next.focus !== contextSnapshot.focus) changes.push(focused ? "Focus moved to " + focusLabel : "Focus no longer detected");
      if (next.controlNames !== contextSnapshot.controlNames) changes.push("Accessible controls changed");
      if (view.cvDelta?.isVisualChange) changes.push("Preview changed");
      if (changes.length) el("context-change").textContent = changes.join(" · ") + ".";
    }
    contextSnapshot = next;
  }

  function renderObservation(view) {
    if (!view || !activeWindow) return;
    observation = view;
    el("title").textContent = view.title || activeWindow.title;
    if (view.image !== observedImage) {
      observedImage = view.image;
      if (view.image) el("preview").src = view.image.startsWith("data:image/")
        ? view.image : "data:image/jpeg;base64," + view.image;
      else el("preview").removeAttribute("src");
    }
    el("frame").hidden = !view.image;
    el("empty-preview").hidden = Boolean(view.image);
    el("preview-caption").textContent = view.image ? "Click the preview to interact" : "Preview unavailable";
    updateCvBadge(view);
    const controls = Array.isArray(view.controls) ? view.controls : [];
    renderControls(controls);
    renderContext(view, controls);
    update();
  }

  function clearPreview() {
    observation = observedImage = controlsSignature = contextSnapshot = undefined;
    el("context-focus").textContent = "Waiting for an observation";
    el("context-controls").textContent = "No controls observed";
    el("context-change").textContent = "Changes will appear here.";
    el("frame").hidden = true;
    el("preview").removeAttribute("src");
    el("empty-preview").hidden = false;
    el("preview-caption").textContent = activeWindow ? "Waiting for a preview" : "No window connected";
    el("title").textContent = activeWindow?.title || "No window selected";
    el("type").value = "";
    renderControls([]);
    renderTarget();
  }

  function observe() {
    if (!activeWindow || connection || switching || pausing || task === "running" || manual || observing) return observing;
    const token = connectedGeneration;
    const request = Promise.resolve().then(() => call("liveObserve")).then((result) => {
      if (token !== connectedGeneration || !activeWindow || task === "running" || manual) return;
      renderObservation(check(result));
    }).catch((error) => {
      if (token === connectedGeneration && activeWindow && !connection && task !== "running")
        message("Preview unavailable. " + errorText(error), "error");
    }).finally(() => {
      if (observing === request) observing = undefined;
    });
    observing = request;
    return request;
  }

  async function windows(preserveStatus = false) {
    const token = ++pickerGeneration;
    if (!preserveStatus) message("Looking for open windows…");
    try {
      const result = check(await call("liveWindows"));
      if (token !== pickerGeneration || panel.hidden) return;
      const select = el("windows");
      const previous = select.value;
      select.replaceChildren(new Option("Choose a window", ""));
      availableWindows = (Array.isArray(result) ? result : []).filter((item) => item.id);
      const choices = availableWindows.filter((item) => item.id !== activeWindow?.id);
      choices.forEach((item) => select.append(new Option(item.name || "Untitled window", item.id)));
      if (choices.some((item) => item.id === previous)) select.value = previous;
      renderQueueWindows();
      if (!preserveStatus) message(activeWindow && !switching ? "Open windows refreshed." : choices.length
        ? switching ? "Choose another window. Kai will ask for permission to connect." : "Choose an open app window to begin."
        : "No available windows. Open an app and refresh the list.");
    } catch (error) {
      if (token === pickerGeneration && !preserveStatus) message("Could not list windows. " + errorText(error), "error");
    } finally {
      if (token === pickerGeneration) update();
    }
  }

  function renderQueueWindows() {
    const select = el("queue-window");
    const previous = select.value;
    select.replaceChildren(new Option("Use the connected window", ""));
    availableWindows.forEach(({ id, name }) => select.append(new Option(name || "Untitled window", id)));
    if (availableWindows.some((item) => item.id === previous)) select.value = previous;
  }

  let queueSignature = "";
  function updateQueue() {
    const next = nextQueuedStep();
    const working = task === "running" || manual || pausing || Boolean(connection);
    const needsWindow = queueNeedsWindow();
    const state = queueStep?.state;
    el("queue-add").disabled = goalQueue.length >= queueLimit || !el("queue-goal").value.trim();
    el("queue-refresh").disabled = Boolean(connection);
    el("queue-review").hidden = !next || Boolean(queueStep);
    el("queue-review").disabled = working || switching || task !== "idle";
    el("queue-choose").hidden = !needsWindow;
    el("queue-choose").disabled = working;
    el("queue-use-current").hidden = !needsWindow || !activeWindow || queueStep?.handoffFrom === activeWindow.id;
    el("queue-use-current").disabled = working || switching;
    el("queue-confirm").hidden = state !== "Needs review";
    el("queue-confirm").disabled = working || switching || needsWindow;
    el("queue-skip").hidden = !queueStep || task === "running";
    el("queue-skip").disabled = working || switching;
    el("queue-clear").hidden = !goalQueue.some((item) => finishedQueueStates.has(item.state));

    let status = "Add instructions in the order they should run.";
    if (queueStep && needsWindow) status = queueStep.windowTitle
      ? "Connect and approve " + queueStep.windowTitle + " before continuing."
      : queueStep.handoffFrom ? "Approve a different window for this handoff." : "Connect and approve a window for this step.";
    else if (state === "Running") status = "Approve each action as Kai works through this step.";
    else if (state === "Needs review") status = "Check the result before resuming, confirming completion, or skipping.";
    else if (state === "Paused") status = "Review the instruction and window before resuming.";
    else if (state === "Ready") status = "Review the instruction above, then select Run step.";
    else if (next) status = "Review the next step when you’re ready.";
    else if (goalQueue.length) status = "The queue has no steps left to run.";
    if (goalQueue.length >= queueLimit) status += " Remove a step or clear finished steps to add more.";
    if (el("queue-status").textContent !== status) el("queue-status").textContent = status;

    const signature = JSON.stringify([goalQueue, needsWindow]);
    if (signature === queueSignature) return;
    queueSignature = signature;
    const list = el("queue-list");
    list.replaceChildren();
    list.hidden = !goalQueue.length;
    goalQueue.forEach((item) => {
      const row = document.createElement("li");
      const body = document.createElement("div");
      const label = document.createElement("strong");
      label.textContent = item.goal;
      const meta = document.createElement("small");
      const itemState = item === queueStep && needsWindow ? "Waiting for window" : item.state;
      row.dataset.state = itemState;
      meta.textContent = (item.windowTitle || (item.handoffFrom ? "Different window" : "Connected window")) + " · " + itemState;
      body.append(label, meta);
      row.append(body);
      if (item.state === "Queued") {
        const remove = document.createElement("button");
        remove.type = "button";
        remove.textContent = "Remove";
        remove.setAttribute("aria-label", "Remove queued step " + (goalQueue.indexOf(item) + 1));
        remove.addEventListener("click", () => {
          goalQueue.splice(goalQueue.indexOf(item), 1);
          update();
          el("queue-goal").focus();
        });
        row.append(remove);
      }
      list.append(row);
    });
  }

  function addQueuedStep() {
    const input = el("queue-goal");
    const goal = input.value.trim();
    if (!goal || goalQueue.length >= queueLimit) return;
    const select = el("queue-window");
    goalQueue.push({ goal, state: "Queued", windowId: select.value,
      windowTitle: select.value ? select.selectedOptions[0].textContent : "", handoffFrom: "" });
    input.value = "";
    select.value = "";
    update();
    input.focus();
  }

  function reviewQueuedStep() {
    const next = nextQueuedStep();
    if (!next || queueStep || task !== "idle" || manual || pausing || switching || connection) return;
    stopVoice();
    previousGoal = el("goal").value;
    queueStep = next;
    queueStep.state = "Ready";
    el("goal").value = queueStep.goal;
    step(queueNeedsWindow() ? "Waiting for an approved window" : "Ready to run this queued step");
    update();
    (queueNeedsWindow() ? el("queue-choose") : el("goal")).focus();
  }

  async function chooseQueueWindow() {
    if (!queueNeedsWindow() || connection || manual || pausing || task === "running") return;
    const item = queueStep;
    if (activeWindow && !switching) await showSwitch();
    else await windows();
    if (queueStep !== item || panel.hidden || !queueNeedsWindow() || (activeWindow && !switching)) return;
    const select = el("windows");
    if (availableWindows.some(({ id }) => id === item.windowId && id !== activeWindow?.id)) select.value = item.windowId;
    update();
    select.focus();
  }

  function setQueuedWindow() {
    if (!queueNeedsWindow() || !activeWindow || queueStep.handoffFrom === activeWindow.id || connection || switching || pausing || manual || task === "running") return;
    queueStep.windowId = activeWindow.id;
    queueStep.windowTitle = activeWindow.title;
    update();
    el("goal").focus();
  }

  function finishQueuedStep(state, record = false) {
    if (!queueStep) return;
    if (record) timelineEvent("Queued step · " + (queueStep.windowTitle || "Window unassigned"), state);
    queueStep.state = state;
    queueStep = undefined;
    task = "idle";
    el("goal").value = previousGoal;
    previousGoal = "";
    update();
  }

  async function pause(text, fromBridge = false) {
    if (!activeWindow || (task !== "running" && !manual)) return;
    const token = connectedGeneration;
    const wasGoal = task === "running";
    ++runGeneration;
    ++manualGeneration;
    manual = false;
    observation = undefined;
    if (wasGoal) task = "paused";
    if (wasGoal && queueStep) queueStep.state = "Paused";
    pausing = !fromBridge;
    finishTimeline("Paused");
    if (wasGoal && queueStep) timelineEvent("Queued step in " + activeWindow.title, "Paused");
    step("Paused");
    message(text || (wasGoal ? "Goal paused. You can edit your instruction before resuming." : "Manual action paused."));
    activity(wasGoal ? "Goal paused" : "Manual action paused");
    update();
    try {
      if (!fromBridge) {
        if (typeof window.kaiLivePause === "function") await window.kaiLivePause();
        else await call("livePause");
      }
    } catch (error) {
      if (token === connectedGeneration) {
        message("Could not pause the session. " + errorText(error), "error");
        throw error;
      }
    } finally {
      if (token === connectedGeneration) {
        pausing = false;
        update();
        observe();
      }
    }
  }

  async function showSwitch() {
    if (!activeWindow || connection || manual || pausing) return;
    try { await pause(); } catch { return; }
    if (!activeWindow || connection || panel.hidden) return;
    stopVoice();
    switching = true;
    update();
    el("windows").focus();
    await windows();
  }

  async function connect() {
    const id = el("windows").value;
    if (connection || !id || (activeWindow && !switching)) return;
    const operation = activeWindow ? "switch" : "start";
    const title = el("windows").selectedOptions[0].textContent;
    const token = ++connectedGeneration;
    ++pickerGeneration;
    observing = undefined;
    connection = operation;
    update();
    message("Waiting for window approval…");
    try {
      const result = check(await call(operation === "switch" ? "liveSwitch" : "liveStart", { id }));
      if (token !== connectedGeneration) return;
      if (operation === "start" && !queueStep) resetTimeline();
      activeWindow = { id, title: result?.title || title };
      switching = false;
      handoffPending = false;
      if (queueStep?.handoffFrom && !queueNeedsWindow()) {
        queueStep.windowId = id;
        queueStep.windowTitle = activeWindow.title;
      }
      const shortcut = result?.pauseShortcut;
      el("pause-shortcut").hidden = !shortcut;
      el("pause-shortcut").querySelector("kbd").textContent = shortcut || "";
      clearPreview();
      renderObservation(result?.observation);
      step(task === "paused" ? "Paused" : "Ready for an instruction");
      message(queueStep ? "Window approved. Review the queued instruction before continuing."
        : "Connected. Each desktop action requires your approval.");
      activity((operation === "switch" ? "Switched to " : "Connected to ") + activeWindow.title, "success");
      if (queueStep) timelineEvent("Window approved · " + activeWindow.title, "Approved");
    } catch (error) {
      if (token === connectedGeneration) message("Could not connect. " + errorText(error), "error");
    } finally {
      if (token === connectedGeneration) {
        connection = "";
        update();
        observe();
      }
    }
  }

  function disconnect(reason) {
    ++connectedGeneration;
    ++runGeneration;
    ++manualGeneration;
    ++pickerGeneration;
    finishTimeline("Stopped");
    if (queueStep && task === "running") {
      queueStep.state = "Needs review";
      timelineEvent("Queued step in " + activeWindow.title, "Needs review");
    }
    if (timelineStarted) timelineEnded = Date.now();
    tickTimeline();
    activeWindow = undefined;
    observing = undefined;
    task = queueStep && queueStep.state !== "Ready" ? "paused" : "idle";
    manual = switching = pausing = handoffPending = false;
    stopVoice();
    el("pause-shortcut").hidden = true;
    clearPreview();
    step("Waiting for a window");
    message(reason);
    activity(reason);
  }

  async function stop(close = false) {
    if (close) {
      panel.hidden = true;
      launcher?.classList.remove("selected");
      launcher?.setAttribute("aria-expanded", "false");
    }
    if (connection === "stop") return;
    const hadSession = Boolean(activeWindow || connection);
    if (!hadSession) {
      ++pickerGeneration;
      return;
    }
    connection = "stop";
    disconnect("Live session ended. You have control.");
    update();
    try {
      check(await call("liveStop"));
    } catch (error) {
      message("Could not end the session. " + errorText(error), "error");
    } finally {
      connection = "";
      update();
      if (!panel.hidden) void windows(true);
    }
  }

  async function act(action) {
    if (!activeWindow || connection || switching || pausing || task === "running" || manual || !observation || queueNeedsWindow()) return;
    if (action.op === "type" && !action.text) return;
    manual = true;
    const token = ++manualGeneration;
    update();
    step("Waiting for action approval", action);
    try {
      const result = check(await call("liveAct", { action, ...(queueStep ? { requireApproval: true } : {}) }));
      if (token !== manualGeneration) return;
      if (result?.observation) renderObservation(result.observation);
      const status = result?.outcome?.status;
      const resultText = status === "verified" ? "Action verified."
        : status === "observed_change" ? "Action completed. Window changed; the result was not verified."
        : status === "unverified" ? "Action completed, but the result could not be verified."
        : result?.changed ? "Action completed. Window changed." : "Action completed. No visible change.";
      finishTimeline(status === "verified" ? "Verified" : "Review result");
      activity(resultText, status === "verified" ? "success" : "");
      step(task === "paused" ? "Paused" : "Ready for an instruction");
      message(resultText, status === "verified" ? "success" : "");
    } catch (error) {
      if (token === manualGeneration) {
        finishTimeline("Needs review");
        step(task === "paused" ? "Paused" : "Review the window");
        message(errorText(error), "error");
      }
    } finally {
      if (token === manualGeneration) {
        manual = false;
        update();
        observe();
      }
    }
  }

  async function run() {
    const goal = el("goal").value.trim();
    if (!goal || !activeWindow || connection || switching || pausing || manual || handoffPending || queueNeedsWindow() || task === "running") return;
    if (typeof window.kaiLiveRun !== "function") {
      message("Goal runner unavailable. Check your AI connection.", "error");
      return;
    }
    const token = ++runGeneration;
    task = "running";
    if (queueStep) {
      queueStep.goal = goal;
      queueStep.windowId = activeWindow.id;
      queueStep.windowTitle = activeWindow.title;
      queueStep.handoffFrom = "";
      queueStep.state = "Running";
      timelineEvent("Queued step · " + activeWindow.title, "Started");
    }
    update();
    activity("Goal started");
    step("Reading the selected window…");
    message("Review each action when prompted.");
    try {
      await observing;
      if (token !== runGeneration) return;
      let needsReview = false;
      const result = await window.kaiLiveRun(goal, (progress, view, action, outcome) => {
        if (token === runGeneration) {
          if (outcome) {
            finishTimeline(outcome === "verified" ? "Verified" :
              outcome === "observed_change" ? "Window changed" : "Needs review");
          } else if (!action && timelineCurrent) {
            if (/review the window|target changed/i.test(String(progress))) finishTimeline("Needs review");
            else if (/checking the result/i.test(String(progress))) finishTimeline("Finished");
          }
          step(progress, action, view);
        }
      }, () => { needsReview = true; }, { requireApproval: Boolean(queueStep) });
      if (token !== runGeneration) return;
      const final = String(result || "Goal finished.");
      const handoff = window.kaiLiveTakeHandoff?.();
      finishTimeline(handoff || needsReview ? "Needs review" : "Finished");
      step(final);
      if (handoff) {
        task = "paused";
        el("goal").value = String(handoff).slice(0, 800);
        if (queueStep) {
          queueStep.goal = el("goal").value;
          queueStep.handoffFrom = activeWindow.id;
          queueStep.windowId = queueStep.windowTitle = "";
          queueStep.state = "Paused";
          timelineEvent("Handoff requested · " + activeWindow.title, "Waiting for window");
        } else handoffPending = true;
        message("Switch windows, then review or edit the instruction and resume.");
        activity("Waiting for a window switch");
      } else if (needsReview) {
        task = "paused";
        if (queueStep) {
          queueStep.state = "Needs review";
          timelineEvent("Queued step · " + activeWindow.title, "Needs review");
        }
        message("Review the window and instruction before resuming.");
        activity(final);
      } else {
        if (queueStep) {
          finishQueuedStep("Finished", true);
          message(nextQueuedStep() ? "Step finished. Review the next step when ready." : "Queued step finished.", "success");
        } else message("Goal run finished.", "success");
        activity(final, "success");
      }
    } catch (error) {
      if (token === runGeneration) {
        finishTimeline("Needs review");
        if (queueStep) {
          task = "paused";
          queueStep.state = "Needs review";
          timelineEvent("Queued step · " + activeWindow.title, "Needs review");
        }
        step("Review the window");
        message(errorText(error), "error");
        activity(errorText(error), "error");
      }
    } finally {
      if (token === runGeneration) {
        if (task === "running") task = "idle";
        update();
        observe();
      }
    }
  }

  function voiceText(transcript, isPartial = false) {
    if (typeof transcript !== "string" || !transcript.trim()) return;
    const text = transcript.trim();
    const steer = liveSteerer
      ? (isPartial ? liveSteerer.onPartial(text) : liveSteerer.onFinal(text))
      : { type: "finalize", signal: "speech", full: text };
    if (steer.type === "none" || steer.type === "prepare") {
      if (steer.type === "prepare") el("voice-status").textContent = "Listening (ready)…";
      return;
    }
    if (steer.signal === "stop" || steer.type === "stop") {
      void stop();
      return;
    }
    if (steer.signal === "clear_stack" || steer.type === "clear_stack") {
      window.kaiLiveAgenda?.clear?.();
      renderAgenda();
      message("Paused task stack cleared.");
      activity("Cleared paused tasks (0 ms local)");
      return;
    }
    if (steer.signal === "pause" || steer.type === "hold") {
      void pause().catch(() => {});
      return;
    }
    if (steer.signal === "resume" || steer.type === "resume") {
      if (task === "paused") void run();
      return;
    }
    if (steer.type === "partial" && steer.full) {
      const localPartial = window.kaiLiveLocalHandle?.(steer.full, observation);
      if (localPartial?.kind === "action" && activeWindow && !manual && task !== "running") {
        void act(localPartial.action);
        return;
      }
      el("goal").value = steer.full.slice(0, 800);
      el("voice-status").textContent = `Live steer (rev ${steer.revision})…`;
      update();
      return;
    }
    // Final transcript: check 0-ms local commands first, then push interrupted goal to LIFO agenda.
    const localCmd = window.kaiLiveLocalHandle?.(text, observation);
    if (localCmd?.kind === "meta") {
      if (localCmd.op === "hide_notch") { void call("liveNotch", { show: false }); return; }
      if (localCmd.op === "show_notch") { void call("liveNotch", { show: true }); return; }
      if (localCmd.op === "stop_listening") { stopVoice(); update(); return; }
      if (localCmd.op === "drop_prev") { window.kaiLiveAgenda?.dropLatest?.(); renderAgenda(); message(localCmd.summary); return; }
    }
    if (localCmd?.kind === "annotate") {
      void call("liveAnnotate", { id: localCmd.control.id, label: localCmd.control.name || localCmd.control.role });
      message(localCmd.summary, "success");
      activity(localCmd.summary, "success");
      return;
    }
    if (localCmd?.kind === "action" && activeWindow && !manual && task !== "running") {
      void act(localCmd.action);
      return;
    }
    const prevGoal = el("goal").value.trim();
    if (task === "running" && prevGoal && prevGoal.toLowerCase() !== text.toLowerCase()) {
      window.kaiLiveAgenda?.push?.({ goal: prevGoal, windowId: activeWindow?.id || "", windowTitle: activeWindow?.title || "" });
      renderAgenda();
      void pause().catch(() => {});
    } else if (task === "running") {
      void pause().catch(() => {});
    }
    el("goal").value = text.slice(0, 800);
    message(task === "paused" ? "Voice instruction updated. Review it before resuming." : "Voice instruction added. Review it before running.");
    update();
  }

  function renderAgenda() {
    const host = el("agenda");
    const list = el("agenda-list");
    if (!host || !list) return;
    const items = window.kaiLiveAgenda?.list?.() || [];
    host.hidden = items.length === 0;
    list.replaceChildren();
    items.slice().reverse().forEach((item) => {
      const li = document.createElement("li");
      const label = document.createElement("span");
      label.textContent = item.goal;
      const resumeBtn = document.createElement("button");
      resumeBtn.type = "button";
      resumeBtn.textContent = "Resume";
      resumeBtn.addEventListener("click", () => {
        if (queueStep || handoffPending || connection || switching || pausing || manual || task === "running") return;
        if (!activeWindow || (item.windowId && item.windowId !== activeWindow.id)) {
          message("Connect to " + (item.windowTitle || "the original window") + " before resuming this goal.");
          return;
        }
        window.kaiLiveAgenda?.dropById?.(item.id);
        el("goal").value = item.goal;
        renderAgenda();
        update();
        void run();
      });
      const dropBtn = document.createElement("button");
      dropBtn.type = "button";
      dropBtn.textContent = "Drop";
      dropBtn.addEventListener("click", () => {
        window.kaiLiveAgenda?.dropById?.(item.id);
        renderAgenda();
      });
      li.append(label, resumeBtn, dropBtn);
      list.append(li);
    });
  }

  function syncDiveOptions() {
    if (!panel || !window.kaiLiveSetOptions) return;
    const opts = {
      controlMode: el("opt-mode").value === "smart" ? "smart" : "always",
      showNotch: el("opt-notch").checked,
      showCursor: el("opt-cursor").checked,
      partialSteer: el("opt-partial").checked,
      speculativeNav: el("opt-specnav").checked,
      compactRil: el("opt-ril").checked,
      instantCursor: el("opt-instant").checked,
      reflexUrl: el("opt-reflex").value.trim(),
    };
    window.kaiLiveSetOptions(opts);
    void call("liveReflexStatus", { endpoint: opts.reflexUrl }).then((st) => {
      if (el("reflex-status")) el("reflex-status").textContent = st?.summary || "Not configured";
    }).catch(() => {});
  }

  function updateCvBadge(view) {
    const badge = el("cv-badge");
    if (!badge || !view) return;
    const parts = [];
    if (view.cvDelta) parts.push(`${view.cvDelta.changedTiles}/48 tiles`);
    if (view.imageDeduped) parts.push("deduped");
    if (view.diff?.added?.length || view.diff?.removed) parts.push(`UIA +${view.diff.added?.length || 0}/-${view.diff.removed || 0}`);
    badge.textContent = parts.join(" · ") || "Ready";
  }

  function stopVoice() {
    ++voiceGeneration;
    const listening = voiceActive;
    voiceActive = false;
    if (listening) window.kaiVoiceSteer?.stop();
    el("voice-status").textContent = "";
  }

  async function toggleVoice() {
    if (voiceActive) {
      stopVoice();
      update();
      return;
    }
    if (queueStep || !activeWindow || connection || switching || !window.kaiVoiceSteer) return;
    const token = ++voiceGeneration;
    voiceActive = true;
    el("voice-status").textContent = "Starting microphone…";
    update();
    try {
      const opts = window.kaiLiveGetOptions?.() || {};
      const started = await window.kaiVoiceSteer.start(
        (transcript) => { if (token === voiceGeneration) voiceText(transcript, false); },
        (state) => {
          if (token !== voiceGeneration) return;
          voiceActive = window.kaiVoiceSteer.active ?? voiceActive;
          el("voice-status").textContent = state === "Microphone off." ? "" : state;
          update();
        },
        {
          partialEnabled: Boolean(opts.partialSteer),
          onPartial: (partial) => { if (token === voiceGeneration) voiceText(partial, true); },
        },
      );
      if (token === voiceGeneration && started === false) {
        voiceActive = false;
        update();
      }
    } catch (error) {
      if (token === voiceGeneration) {
        stopVoice();
        message(errorText(error), "error");
        update();
      }
    }
  }

  function build(main) {
    panel = document.createElement("section");
    panel.className = "kai-live";
    panel.id = "kai-live-workspace";
    panel.hidden = true;
    panel.setAttribute("aria-labelledby", "kl-heading");
    const button = (id, symbol, label, css = "") =>
      '<button id="kl-' + id + '" class="' + css + '" type="button">' + icon(symbol) + "<span>" + label + "</span></button>";
    panel.innerHTML = '<div class="kl-shell">' +
      '<header class="kl-header"><div class="kl-heading"><span class="kl-brand">' + icon("monitor") + '</span>' +
      '<div><h1 id="kl-heading" tabindex="-1">Kai Live</h1><p>Guide approved windows one at a time</p></div></div>' +
      '<div class="kl-header-actions">' +
      '<span id="kl-state" class="kl-state" role="status"><span>Disconnected</span></span>' +
      '<button id="kl-close" class="kl-icon" type="button" aria-label="Close Kai Live">' + icon("close") + '</button></div></header>' +
      '<section class="kl-session" aria-label="Live session controls">' +
      '<div class="kl-session-top"><div class="kl-window"><span class="kl-window-icon">' + icon("window") + '</span>' +
      '<div><span class="kl-label">Selected window</span><h2 id="kl-title">No window selected</h2></div></div>' +
      '<div class="kl-session-actions">' + button("switch", "switch", "Switch window") +
      button("pause", "pause", "Pause") + button("resume", "play", "Resume") + button("stop", "stop", "Take over", "kl-stop") + '</div></div>' +
      '<div id="kl-picker" class="kl-picker"><label class="kl-sr" for="kl-windows">Select a window</label>' +
      '<select id="kl-windows"><option value="">Choose a window</option></select>' +
      '<button id="kl-refresh" class="kl-icon" type="button" aria-label="Refresh windows">' + icon("refresh") + '</button>' +
      button("start", "arrow", "Connect window", "kl-primary") +
      '<button id="kl-cancel-switch" type="button" hidden>Cancel</button></div>' +
      '<p id="kl-message" role="status" class="kl-message">Choose an open app window to begin.</p></section>' +
      '<div class="kl-grid"><div class="kl-column"><section class="kl-card kl-view">' +
      '<div class="kl-card-head"><h2><span class="kl-view-dot"></span> Live preview</h2><span id="kl-preview-caption" class="kl-muted">No window connected</span></div>' +
      '<div class="kl-preview"><div id="kl-frame" class="kl-frame" hidden>' +
      '<img id="kl-preview" alt="Live preview of the selected window"><span id="kl-target" class="kl-target" aria-hidden="true" hidden></span></div>' +
      '<div id="kl-empty-preview" class="kl-empty"><span class="kl-empty-icon">' + icon("monitor") + '</span>' +
      '<strong>Window preview</strong><p>Connect an open window to see it here.</p></div></div></section>' +
      '<details class="kl-card kl-manual"><summary>' + icon("keyboard") + '<span>Manual controls</span>' + icon("chevron") + '</summary>' +
      '<div class="kl-manual-content"><div class="kl-manual-fields"><div><label for="kl-type">Type text</label>' +
      '<div class="kl-field"><input id="kl-type" maxlength="1000" placeholder="Text to send" data-active>' +
      '<button id="kl-send-type" type="button" data-active>Type</button></div></div>' +
      '<div><label for="kl-key">Keyboard input</label><div class="kl-field">' +
      '<select id="kl-key" data-active>' + ["Enter", "Tab", "Shift+Tab", "Backspace", "Delete", "Space", "Home", "End", "PageUp", "PageDown", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].map((key) => "<option>" + key + "</option>").join("") + '</select>' +
      '<button id="kl-send-key" type="button" data-active>Press key</button></div></div></div>' +
      '<div class="kl-control-heading"><h3>Accessible controls</h3><span id="kl-control-count" class="kl-muted">0 available</span></div>' +
      '<div id="kl-controls" class="kl-controls"></div></div></details></div>' +
      '<div class="kl-column"><section class="kl-card kl-context"><div class="kl-card-head"><h2>Window context</h2></div>' +
      '<div class="kl-card-body"><dl><div><dt>Focused</dt><dd id="kl-context-focus">Waiting for an observation</dd></div>' +
      '<div><dt>Controls</dt><dd id="kl-context-controls">No controls observed</dd></div>' +
      '<div><dt>Latest change</dt><dd id="kl-context-change">Changes will appear here.</dd></div></dl></div></section>' +
      '<section class="kl-card kl-goal-card"><div class="kl-card-head"><h2><label for="kl-goal">Instruction</label></h2>' +
      '<button id="kl-voice" class="kl-icon kl-voice" type="button" aria-pressed="false" aria-label="Start voice steering">' + icon("voice") + '</button></div>' +
      '<div class="kl-card-body"><textarea id="kl-goal" rows="3" maxlength="800" placeholder="What should Kai do in this window?"></textarea>' +
      '<div class="kl-goal-actions"><span id="kl-voice-status" class="kl-muted" role="status"></span>' +
      button("run", "arrow", "Run goal", "kl-primary") + '</div></div></section>' +
      '<section class="kl-card kl-queue" aria-labelledby="kl-queue-heading"><div class="kl-card-head">' +
      '<h2 id="kl-queue-heading">Goal queue</h2><button id="kl-queue-clear" type="button" hidden>Clear finished</button></div>' +
      '<div class="kl-card-body"><label for="kl-queue-goal">Step instruction</label>' +
      '<textarea id="kl-queue-goal" rows="2" maxlength="800"></textarea>' +
      '<label for="kl-queue-window">Target window (optional)</label><div class="kl-queue-target">' +
      '<select id="kl-queue-window"><option value="">Use the connected window</option></select>' +
      '<button id="kl-queue-refresh" class="kl-icon" type="button" aria-label="Refresh target windows">' + icon("refresh") + '</button>' +
      '<button id="kl-queue-add" type="button">Add step</button></div>' +
      '<ol id="kl-queue-list" aria-label="Queued steps" hidden></ol>' +
      '<p id="kl-queue-status" class="kl-muted" role="status"></p>' +
      '<div class="kl-queue-actions">' + button("queue-review", "play", "Review next step", "kl-primary") +
      button("queue-choose", "window", "Choose window for step") +
      '<button id="kl-queue-use-current" type="button">Use connected window</button>' +
      '<button id="kl-queue-confirm" type="button">Mark step complete</button>' +
      '<button id="kl-queue-skip" type="button">Skip step</button></div></div></section>' +
      '<section class="kl-card kl-step"><div class="kl-card-head"><h2>' + icon("target") + ' Current step</h2></div>' +
      '<div class="kl-card-body"><p id="kl-progress" role="status">Waiting for a window</p>' +
      '<p id="kl-target-label" class="kl-target-label" hidden></p></div></section>' +
      '<section class="kl-card kl-timeline"><div class="kl-card-head"><h2>' + icon("history") + ' Step timeline</h2><span class="kl-muted">Timeline elapsed <time id="kl-timeline-elapsed">0:00</time></span></div>' +
      '<div class="kl-card-body"><ol id="kl-timeline-list" aria-label="Action steps"></ol><p id="kl-timeline-empty" class="kl-muted">Actions will appear here as they run.</p></div></section>' +
      '<section class="kl-card kl-activity"><div class="kl-card-head"><h2>' + icon("history") + ' Activity</h2><span id="kl-cv-badge" class="kl-muted"></span></div>' +
      '<div class="kl-card-body"><ol id="kl-activity-list"></ol><p id="kl-activity-empty" class="kl-muted">Session activity appears here.</p>' +
      '<div class="kl-trace-actions"><button id="kl-export-md" type="button">Export .md</button><button id="kl-export-json" type="button">Export .json</button></div></div></section>' +
      '<section id="kl-agenda" class="kl-card kl-agenda" hidden><div class="kl-card-head"><h2>Paused task stack</h2></div><div class="kl-card-body"><ul id="kl-agenda-list"></ul></div></section>' +
      '<details class="kl-card kl-dive"><summary>' + icon("target") + '<span>Dive Engine · Speed, Safety &amp; Reflex</span>' + icon("chevron") + '</summary>' +
      '<div class="kl-dive-body">' +
      '<label class="kl-dive-row"><span>Approval mode</span><select id="kl-opt-mode"><option value="always">Confirm every action</option><option value="smart">Smart confirm (consequential only)</option></select></label>' +
      '<label class="kl-dive-check"><input id="kl-opt-notch" type="checkbox" checked><span>Floating Notch overlay</span></label>' +
      '<label class="kl-dive-check"><input id="kl-opt-cursor" type="checkbox" checked><span>Click-through cursor &amp; pre-glide</span></label>' +
      '<label class="kl-dive-check"><input id="kl-opt-partial" type="checkbox" checked><span>Mid-speech ~3-word steering</span></label>' +
      '<label class="kl-dive-check"><input id="kl-opt-specnav" type="checkbox"><span>Speculative reversible nav</span></label>' +
      '<label class="kl-dive-check"><input id="kl-opt-ril" type="checkbox"><span>Compact RIL v2 dialect</span></label>' +
      '<label class="kl-dive-check"><input id="kl-opt-instant" type="checkbox"><span>Instant cursor (0 ms glide)</span></label>' +
      '<label class="kl-dive-row"><span>Local reflex URL (loopback)</span><input id="kl-opt-reflex" type="url" placeholder="http://127.0.0.1:8080"></label>' +
      '<p id="kl-reflex-status" class="kl-muted">Not configured (optional loopback llama-server)</p>' +
      '</div></details></div></div>' +
      '<footer class="kl-footer"><kbd>Esc</kbd> ends the live session<span id="kl-pause-shortcut" hidden> · <kbd></kbd> pauses actions</span></footer></div>';
    main.append(panel);
    el("close").addEventListener("click", () => {
      void stop(true);
      launcher?.focus();
    });
    el("stop").addEventListener("click", () => void stop());
    el("switch").addEventListener("click", showSwitch);
    el("cancel-switch").addEventListener("click", () => {
      switching = false;
      ++pickerGeneration;
      message(task === "paused" ? "Window switch canceled. Your goal is paused." : "Window switch canceled.");
      update();
      el("switch").focus();
    });
    el("refresh").addEventListener("click", () => windows());
    el("windows").addEventListener("change", update);
    el("start").addEventListener("click", connect);
    el("pause").addEventListener("click", () => void pause().catch(() => {}));
    el("resume").addEventListener("click", run);
    el("goal").addEventListener("input", () => {
      if (queueStep) queueStep.goal = el("goal").value;
      update();
    });
    el("voice").addEventListener("click", toggleVoice);
    el("run").addEventListener("click", run);
    el("queue-goal").addEventListener("input", update);
    el("queue-refresh").addEventListener("click", () => void windows());
    el("queue-add").addEventListener("click", addQueuedStep);
    el("queue-review").addEventListener("click", reviewQueuedStep);
    el("queue-choose").addEventListener("click", () => void chooseQueueWindow());
    el("queue-use-current").addEventListener("click", setQueuedWindow);
    el("queue-confirm").addEventListener("click", () => finishQueuedStep("Confirmed by you", true));
    el("queue-skip").addEventListener("click", () => finishQueuedStep("Skipped", true));
    el("queue-clear").addEventListener("click", () => {
      for (let index = goalQueue.length - 1; index >= 0; index--) {
        if (finishedQueueStates.has(goalQueue[index].state)) goalQueue.splice(index, 1);
      }
      update();
      el("queue-goal").focus();
    });
    el("preview").addEventListener("click", (event) => {
      const rect = event.currentTarget.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const clamp = (number) => Math.max(0, Math.min(1, number));
      void act({ op: "click", x: clamp((event.clientX - rect.left) / rect.width), y: clamp((event.clientY - rect.top) / rect.height) });
    });
    el("send-type").addEventListener("click", () => act({ op: "type", text: el("type").value }));
    el("send-key").addEventListener("click", () => act({ op: "key", key: el("key").value }));
    ["opt-mode", "opt-notch", "opt-cursor", "opt-partial", "opt-specnav", "opt-ril", "opt-instant", "opt-reflex"].forEach((id) => {
      el(id).addEventListener("change", syncDiveOptions);
    });
    el("export-md").addEventListener("click", () => {
      void call("liveExportTrace", { format: "md", save: true }).then((r) => {
        if (r?.ok) message("Saved trace to " + r.filePath, "success");
      }).catch((e) => message(errorText(e), "error"));
    });
    el("export-json").addEventListener("click", () => {
      void call("liveExportTrace", { format: "json", save: true }).then((r) => {
        if (r?.ok) message("Saved trace to " + r.filePath, "success");
      }).catch((e) => message(errorText(e), "error"));
    });
    syncDiveOptions();
    renderAgenda();
    clearPreview();
    update();
    setInterval(observe, 1800);
    setInterval(tickTimeline, 1000);
  }

  function install() {
    const nav = document.querySelector(".bloom-nav");
    const main = document.querySelector(".bloom-main");
    if (!nav || !main) return;
    if (!panel) build(main);
    else if (panel.parentElement !== main) main.append(panel);
    if (nav.querySelector(".kl-launcher")) return;
    launcher = document.createElement("button");
    launcher.type = "button";
    launcher.className = "kl-launcher";
    launcher.setAttribute("aria-label", "Kai Live");
    launcher.setAttribute("aria-controls", "kai-live-workspace");
    launcher.setAttribute("aria-expanded", String(!panel.hidden));
    launcher.dataset.sidebarTooltip = "Kai Live";
    launcher.innerHTML = icon("monitor") + "<span>Kai Live</span>";
    launcher.addEventListener("click", () => {
      if (!panel.hidden) return;
      panel.hidden = false;
      launcher.classList.add("selected");
      launcher.setAttribute("aria-expanded", "true");
      el("heading").focus();
      if (!activeWindow && !connection) void windows();
    });
    nav.insertBefore(launcher, nav.querySelector(".bloom-nav__sep"));
  }

  document.addEventListener("click", (event) => {
    if (!panel || panel.hidden) return;
    const other = event.target.closest(".bloom-sidebar button");
    if (other && other !== launcher) void stop(true);
  });
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || !panel || panel.hidden) return;
    event.preventDefault();
    if (activeWindow || connection) void stop();
    else {
      void stop(true);
      launcher?.focus();
    }
  });
  window.kai?.listen?.((event) => {
    if (!panel) return;
    if (event?.event === "livePaused") {
      void pause(event.reason, true);
    } else if (event?.event === "liveStopped" && connection !== "stop") {
      connection = "";
      disconnect(event.reason ? errorText(event.reason) : "Live session ended.");
      update();
      if (!panel.hidden) void windows(true);
    }
  });
  new MutationObserver(install).observe(document.documentElement, { childList: true, subtree: true });
  install();
})();
