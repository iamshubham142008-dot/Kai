function readKaiDraft(text) {
  if (typeof text !== "string" || !text.trim()) {
    throw Error("Kai returned an empty draft. Try again or write your message here.");
  }

  const reply = text.trim().replace(/\r\n?/g, "\n");
  const unwrapped = reply.replace(/^```[^\n]*\n([\s\S]*?)\n?```$/, "$1").trim();
  if (unwrapped.startsWith("{")) {
    try {
      const fields = JSON.parse(unwrapped);
      if (typeof fields.body === "string" && fields.body.trim()) {
        return {
          subject: typeof fields.subject === "string"
            ? fields.subject.replace(/\s*\n\s*/g, " ").trim()
            : "",
          body: fields.body.trim(),
        };
      }
    } catch {
      // A normal message body may also start with a brace.
    }
  }

  const subjectHeader = /^\s*(?:#{1,6}\s+)?(\*{0,2})Subject\*{0,2}\s*:\*{0,2}\s*(.*?)\s*$/i;
  const bodyHeader = /^\s*(?:#{1,6}\s+)?\*{0,2}(?:Body|Message)\*{0,2}\s*:\*{0,2}[ \t]*/i;
  const lines = unwrapped.split("\n");
  const headerIndex = lines.slice(0, 10).findIndex((line) => subjectHeader.test(line));
  const match = headerIndex < 0 ? null : lines[headerIndex].match(subjectHeader);
  let subject = match ? match[2].trim() : "";
  if (match && match[1] === "**" && subject.endsWith("**")) subject = subject.slice(0, -2).trim();
  else if (/^\*\*[^*]+\*\*$/.test(subject)) subject = subject.slice(2, -2).trim();
  const body = lines.slice(headerIndex + 1).join("\n").replace(bodyHeader, "").trim();
  if (!body) throw Error("Kai returned a draft without a message. Try again or write it here.");
  return { subject, body };
}

function KaiDraftIcon({ kind }) {
  const paths = {
    mail: "M4 5h16a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1Z M3 7l9 6 9-6",
    sparkle: "M12 2c0 6-3 9-9 9 6 0 9 3 9 9 0-6 3-9 9-9-6 0-9-3-9-9Z M19 17v5m-2.5-2.5h5",
    close: "m6 6 12 12M6 18 18 6",
    open: "M13 5h6v6m0-6-8 8m6 0v5a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1h5",
  };
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={paths[kind]} />
    </svg>
  );
}

function KaiDraft({ draft, onClose, generate, openGmail, modelLabel }) {
  const id = ht.useId();
  const dialog = ht.useRef(null);
  const recipient = ht.useRef(null);
  const operation = ht.useRef("");
  const revision = ht.useRef(0);
  const [fields, setFields] = ht.useState(() => ({
    to: draft.to || "",
    subject: draft.subject || "",
    body: draft.body || "",
    instruction: draft.instruction || "",
    browser: ["brave", "chrome", "edge"].includes(draft.browser) ? draft.browser : "default",
  }));
  const [reviewed, setReviewed] = ht.useState(false);
  const [pending, setPending] = ht.useState("");
  const [writeError, setWriteError] = ht.useState("");
  const [openError, setOpenError] = ht.useState("");
  const [status, setStatus] = ht.useState("");
  const [suggestion, setSuggestion] = ht.useState(null);
  const opening = pending === "open";
  const hasMessage = Boolean(fields.subject.trim() || fields.body.trim());
  const canWrite = Boolean(generate && (fields.instruction.trim() || hasMessage));

  ht.useLayoutEffect(() => {
    const modal = dialog.current;
    modal.showModal();
    recipient.current.focus();
    return () => modal.close();
  }, []);

  function close() {
    if (operation.current !== "open") onClose();
  }

  function change(key, value) {
    if (["instruction", "subject", "body"].includes(key)) revision.current++;
    setFields((current) => ({ ...current, [key]: value }));
    if (["to", "subject", "body"].includes(key)) setReviewed(false);
    if (key !== "instruction") setOpenError("");
  }

  function applySuggestion(next) {
    setFields((current) => ({
      ...current,
      subject: next.subject || current.subject,
      body: next.body,
    }));
    setSuggestion(null);
    setReviewed(false);
    setOpenError("");
    setStatus("Review Kai’s wording in the message fields.");
  }

  async function write() {
    if (!canWrite || operation.current) return;
    const requestRevision = revision.current;
    operation.current = "write";
    setPending("write");
    setWriteError("");
    setStatus("Kai is writing your draft…");
    try {
      const response = await generate([
        "Draft an email using the user's instructions and any existing draft below.",
        "Return only the email, with 'Subject: …' on the first line and the plain-text message after a blank line.",
        "Keep user-provided facts accurate. Use placeholders for any missing details.",
        JSON.stringify({
          instructions: fields.instruction.trim(),
          subject: fields.subject,
          body: fields.body,
        }),
      ].join("\n"));
      if (!dialog.current?.open) return;
      const next = readKaiDraft(response);
      if (!hasMessage && revision.current === requestRevision) {
        applySuggestion(next);
      } else {
        setSuggestion(next);
        setStatus("Kai’s suggestion is ready to review.");
      }
    } catch (error) {
      if (!dialog.current?.open) return;
      setWriteError(error?.message || "Kai couldn’t write a draft. Try again or edit the message here.");
      setStatus("");
    } finally {
      operation.current = "";
      if (dialog.current?.open) setPending("");
    }
  }

  async function open() {
    if (!reviewed || operation.current) return;
    operation.current = "open";
    setPending("open");
    setOpenError("");
    const { to, subject, body, browser } = fields;
    try {
      await openGmail({ to: to.trim(), subject, body, browser });
      if (dialog.current?.open) onClose();
    } catch (error) {
      if (dialog.current?.open) {
        setOpenError(error?.message || "Kai couldn’t open Gmail. Try again.");
      }
    } finally {
      operation.current = "";
      if (dialog.current?.open) setPending("");
    }
  }

  return (
    <dialog className="kai-draft" ref={dialog} aria-labelledby={`${id}-title`}
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}>
      <div className="kai-draft__header">
        <span className="kai-draft__mark"><KaiDraftIcon kind="mail" /></span>
        <div>
          <h2 id={`${id}-title`}>Gmail draft</h2>
          <p>Edit your message here, then finish in Gmail.</p>
        </div>
        <button type="button" className="kai-draft__close" aria-label="Close Gmail draft"
          onClick={close} disabled={opening}>
          <KaiDraftIcon kind="close" />
        </button>
      </div>

      <div className="kai-draft__content">
        <div className="kai-draft__message">
          <div className="kai-draft__field">
            <label htmlFor={`${id}-to`}>To</label>
            <input id={`${id}-to`} ref={recipient} type="text" autoComplete="off"
              placeholder="name@example.com" value={fields.to} disabled={opening}
              onChange={(event) => change("to", event.target.value)} />
          </div>
          <div className="kai-draft__field">
            <label htmlFor={`${id}-subject`}>Subject</label>
            <input id={`${id}-subject`} type="text" placeholder="Add a subject" value={fields.subject}
              disabled={opening} onChange={(event) => change("subject", event.target.value)} />
          </div>
          <div className="kai-draft__field">
            <label htmlFor={`${id}-body`}>Message</label>
            <textarea id={`${id}-body`} className="kai-draft__body" rows={7} placeholder="Write your message…"
              value={fields.body} disabled={opening}
              onChange={(event) => change("body", event.target.value)} />
          </div>
        </div>

        <div className="kai-draft__assist">
          <h3><KaiDraftIcon kind="sparkle" /> Writing help</h3>
          <div className="kai-draft__field">
            <label htmlFor={`${id}-instruction`}>Instructions for Kai</label>
            <textarea id={`${id}-instruction`} rows={3} placeholder="Describe what you want to say…"
              value={fields.instruction} disabled={opening}
              onChange={(event) => change("instruction", event.target.value)} />
          </div>
          <button type="button" className="kai-draft__write" onClick={write}
            aria-describedby={`${id}-model`} disabled={!!pending || !canWrite}>
            {pending === "write" ? "Writing…" : "Write with Kai"}
          </button>
          <p id={`${id}-model`} className="kai-draft__hint">
            {generate
              ? <>Kai gives <strong>{modelLabel || "the active model"}</strong> your instructions, subject, and message.</>
              : "Choose a model in Settings to use writing help."}
          </p>
          <div role="status" className="kai-draft__status">{status}</div>
          {writeError && <p className="kai-draft__error" role="alert">{writeError}</p>}
          {suggestion && (
            <div className="kai-draft__suggestion">
              <h4>Kai’s suggestion</h4>
              {suggestion.subject && <strong>{suggestion.subject}</strong>}
              <p>{suggestion.body}</p>
              <button type="button" className="kai-draft__write" disabled={!!pending}
                onClick={() => applySuggestion(suggestion)}>
                Use suggestion
              </button>
            </div>
          )}
        </div>
      </div>

      <div className="kai-draft__footer">
        <label className="kai-draft__review">
          <input type="checkbox" checked={reviewed} disabled={opening}
            onChange={(event) => setReviewed(event.target.checked)} />
          I’ve reviewed the recipients, subject, and message.
        </label>
        <p className="kai-draft__hint" id={`${id}-history`}>
          The Gmail compose link contains your draft details and may appear in browser history.
        </p>
        {openError && <p className="kai-draft__error" role="alert">{openError}</p>}
        <div className="kai-draft__actions">
          <div className="kai-draft__browser">
            <label htmlFor={`${id}-browser`}>Browser</label>
            <select id={`${id}-browser`} value={fields.browser} disabled={opening}
              onChange={(event) => change("browser", event.target.value)}>
              <option value="default">Default browser</option>
              <option value="brave">Brave</option>
              <option value="chrome">Google Chrome</option>
              <option value="edge">Microsoft Edge</option>
            </select>
          </div>
          <button type="button" className="kai-draft__open" aria-describedby={`${id}-history`}
            disabled={!reviewed || !!pending} onClick={open}>
            {opening ? "Opening Gmail…" : "Open Gmail"}
            <KaiDraftIcon kind="open" />
          </button>
        </div>
      </div>
    </dialog>
  );
}
