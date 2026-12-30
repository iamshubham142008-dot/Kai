// Kai 2.5 Office workspace. Content stays editable as plain text until export.
const FORMATS = {
  docx: { label: "Document", extension: ".docx", icon: "W", color: "blue", title: "Untitled document", example: "Project overview\n\nPurpose\nDescribe what you want to accomplish and why it matters.\n\nNext steps\n- Define the scope\n- Assign owners\n- Set a timeline", hint: "Use blank lines to separate paragraphs." },
  xlsx: { label: "Spreadsheet", extension: ".xlsx", icon: "X", color: "green", title: "Untitled spreadsheet", example: "Task,Owner,Status\nResearch,Alex,In progress\nDraft,Sam,Not started\nReview,Jordan,Not started", hint: "Use commas between cells and a new line for each row. Put cells containing commas in quotes." },
  pptx: { label: "Presentation", extension: ".pptx", icon: "P", color: "orange", title: "Untitled presentation", example: "Project overview\nA clear plan for what comes next\n---\nThe opportunity\n- What we know\n- Why it matters\n---\nNext steps\n- Agree on priorities\n- Assign owners", hint: "Separate slides with a line containing three dashes (---). The first line is the slide title." },
};

let rememberedDrafts = null;
let appliedSeed = null;

export function OfficePanel({ ht, call, notify, config = {}, seed }) {
  const h = ht.createElement;
  const validKind = (value) => Object.prototype.hasOwnProperty.call(FORMATS, value) ? value : "docx";
  const initialKind = validKind(seed?.kind);
  const [kind, setKind] = ht.useState(initialKind);
  const [drafts, setDrafts] = ht.useState(() => rememberedDrafts || ({
    docx: { title: FORMATS.docx.title, content: FORMATS.docx.example },
    xlsx: { title: FORMATS.xlsx.title, content: FORMATS.xlsx.example },
    pptx: { title: FORMATS.pptx.title, content: FORMATS.pptx.example },

  }));
  const [prompt, setPrompt] = ht.useState("");
  const [busy, setBusy] = ht.useState("");
  const [error, setError] = ht.useState("");
  const [saved, setSaved] = ht.useState("");
  ht.useEffect(() => { rememberedDrafts = drafts; }, [drafts]);
  ht.useEffect(() => {
    if (!seed || seed === appliedSeed) return;
    appliedSeed = seed;
    const nextKind = validKind(seed.kind);
    const current = drafts[nextKind];
    if (current.content.trim() && current.content !== FORMATS[nextKind].example && !window.confirm("Replace the existing " + FORMATS[nextKind].label.toLowerCase() + " draft with this content?")) return;
    setDrafts((prev) => ({ ...prev, [nextKind]: { title: seed.title || FORMATS[nextKind].title, content: seed.content || "" } }));
    setKind(nextKind); setError(""); setSaved("");
  }, [seed]);
  const format = FORMATS[kind];
  const draft = drafts[kind];
  function update(patch) {
    setDrafts((prev) => ({ ...prev, [kind]: { ...prev[kind], ...patch } }));
    setSaved("");
  }
  async function generate() {
    if (!prompt.trim() || busy) return;
    if (draft.content.trim() && draft.content !== format.example && !window.confirm("Replace the current content with a new AI draft?")) return;
    setBusy("generate"); setError(""); setSaved("");
    const instructions = {
      docx: "Write a useful, clearly structured document in plain text. Use paragraphs and short headings.",
      xlsx: "Create spreadsheet data as valid CSV. Use a header row, comma-separated cells, and quote cells containing commas. Return only CSV.",
      pptx: "Create presentation slides in plain text. Separate slides with a line containing exactly ---. For each slide, put the title on the first line, followed by concise content. Return only the slides.",
    };
    try {
      const result = await call("chat", { model: config.model || "auto", text: `${instructions[kind]}\n\nRequest: ${prompt.trim()}\n\nReturn only the content, without a code fence.` });
      if (typeof result !== "string" || !result.trim()) throw new Error("Kai returned an empty response. Try again with a different prompt.");
      const content = result.trim().replace(/^```(?:csv|text|markdown)?\s*\n/i, "").replace(/\n```\s*$/, "");
      setDrafts((prev) => ({ ...prev, [kind]: { ...prev[kind], content } }));
    } catch (e) { setError(e?.message || "Could not generate content. Check your local model and try again."); }
    finally { setBusy(""); }
  }
  async function save() {
    if (busy) return;
    if (!draft.content.trim()) { setError("Add some content before saving."); return; }
    setBusy("save"); setError(""); setSaved("");
    try {
      const result = await call("exportOffice", { kind, title: draft.title.trim() || format.title, content: draft.content });
      if (result?.canceled) return;
      if (result?.error) throw new Error(result.error);
      if (!result?.filePath) throw new Error("The file could not be saved. Please try again.");
      setSaved(result.filePath);
      notify?.(`Saved ${format.label.toLowerCase()} successfully.`);
    } catch (e) { setError(e?.message || "Could not save the file. Please try again."); }
    finally { setBusy(""); }
  }
  return h("section", { className: "office25" },
    h("header", { className: "office25-header" },
      h("div", null, h("div", { className: "office25-eyebrow" }, "KAI WORKSPACE"), h("h1", null, "Create with Office"), h("p", null, "Turn your ideas into files ready to share.")),
      h("span", { className: "office25-header-tag" }, "CREATE & EXPORT")
    ),
    h("div", { className: "office25-layout" },
      h("aside", { className: "office25-sidebar" },
        h("div", { className: "office25-section-label" }, "CHOOSE A FORMAT"),
        h("div", { className: "office25-types", role: "group", "aria-label": "Office format" },
          ...Object.entries(FORMATS).map(([id, item]) => h("button", { key: id, type: "button", disabled: !!busy, className: `office25-type ${kind === id ? "active" : ""}`, onClick: () => { setKind(id); setError(""); setSaved(""); }, "aria-pressed": kind === id },
            h("span", { className: `office25-icon ${item.color}` }, item.icon), h("span", { className: "office25-type-copy" }, h("strong", null, item.label), h("small", null, item.extension)), h("span", { className: "office25-chevron", "aria-hidden": "true" }, "›")
          ))
        ),
        h("div", { className: "office25-ai" },
          h("div", { className: "office25-ai-heading" }, h("span", { className: "office25-spark", "aria-hidden": "true" }, "✦"), h("strong", null, "Draft with Kai")),
          h("p", null, "Describe what you need and Kai will create a starting point."),
          h("label", { className: "office25-sr", htmlFor: "office25-prompt" }, "Describe your draft"),
          h("textarea", { id: "office25-prompt", value: prompt, disabled: !!busy, onChange: (e) => setPrompt(e.target.value), placeholder: "e.g. A project kickoff plan for a new app", rows: 4 }),
          h("button", { type: "button", className: "office25-generate", disabled: !!busy || !prompt.trim(), onClick: generate }, busy === "generate" ? "Generating…" : "✦  Generate draft"),
          h("small", null, "Generating replaces the current content.")
        )
      ),
      h("main", { className: "office25-editor" },
        h("div", { className: "office25-editor-top" },
          h("div", { className: "office25-editor-heading" }, h("span", { className: `office25-icon ${format.color}` }, format.icon), h("div", null, h("strong", null, format.label), h("small", null, `Ready to export as ${format.extension}`))),
          h("button", { type: "button", className: "office25-save", disabled: !!busy, onClick: save }, busy === "save" ? "Saving…" : "Save as " + format.extension)
        ),
        h("div", { className: "office25-paper" },
          h("label", { className: "office25-field-label", htmlFor: "office25-title" }, "FILE TITLE"),
          h("input", { id: "office25-title", className: "office25-title", value: draft.title, disabled: !!busy, onChange: (e) => update({ title: e.target.value }), placeholder: format.title }),
          h("div", { className: "office25-divider" }),
          h("div", { className: "office25-content-heading" }, h("label", { className: "office25-field-label", htmlFor: "office25-content" }, "CONTENT"), h("span", null, "EDITABLE DRAFT")),
          h("textarea", { id: "office25-content", className: `office25-content ${kind}`, value: draft.content, disabled: !!busy, onChange: (e) => update({ content: e.target.value }), spellCheck: kind !== "xlsx", placeholder: "Start writing here…", "aria-describedby": "office25-hint" })
        ),
        h("div", { className: "office25-footer" }, h("span", { id: "office25-hint" }, format.hint), h("span", null, `${draft.content.length} characters`)),
        error && h("div", { className: "office25-message error", role: "alert" }, error),
        saved && h("div", { className: "office25-message success", role: "status" }, `Saved to ${saved}`)
      )
    )
  );
}
