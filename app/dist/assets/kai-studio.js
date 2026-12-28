// Kai 1.5.0 Bloom Studio UI Modules (zero-build ES module using React 19 passed from kai.js)

const STEP_LABELS = {
  open_app: "Open app",
  open_folder: "Open folder",
  open_url: "Open website",
  search_files: "Search files",
  run_briefing: "Open Daily Briefing",
  organize_downloads_preview: "Preview Downloads organize",
  set_timer: "Start timer (minutes)",
  create_note: "Create note",
  notify: "Show notification",
  speak: "Speak text",
  ask_kai: "Ask Kai prompt",
};

const PERSONALITY_PRESETS = [
  { id: "calm", name: "Calm Mentor", desc: "Clear, balanced, reassuring", tone: "calm", responseLength: "balanced", languageMode: "auto", voiceId: "en_US-lessac-medium", speed: 1.0 },
  { id: "crisp", name: "Crisp Pro", desc: "Direct, concise, work-focused", tone: "crisp", responseLength: "brief", languageMode: "en", voiceId: "en_GB-alan-medium", speed: 1.08 },
  { id: "friendly", name: "Friendly Buddy", desc: "Warm and approachable", tone: "friendly", responseLength: "balanced", languageMode: "auto", voiceId: "en_US-ryan-medium", speed: 1.02 },
  { id: "hinglish", name: "Hinglish Dost", desc: "Natural EN + Hindi vibe", tone: "hinglish", responseLength: "balanced", languageMode: "hinglish", voiceId: "hi_IN-pratham-medium", speed: 1.0 },
  { id: "coach", name: "Study Coach", desc: "Step-by-step teaching", tone: "coach", responseLength: "detailed", languageMode: "auto", voiceId: "en_US-amy-medium", speed: 0.98 },
];

export function formatBytes(n) {
  const num = Number(n || 0);
  if (num < 1024) return `${num} B`;
  if (num < 1024 * 1024) return `${(num / 1024).toFixed(1)} KB`;
  return `${(num / (1024 * 1024)).toFixed(1)} MB`;
}

export function FilesPanel({ ht, call, notify, onAskFile, config, setConfig }) {
  const h = ht.createElement;
  const [query, setQuery] = ht.useState("");
  const [meta, setMeta] = ht.useState({ roots: [], count: 0, contentIndexed: 0, indexedAt: 0 });
  const [results, setResults] = ht.useState([]);
  const [busy, setBusy] = ht.useState(false);
  const [needsIndex, setNeedsIndex] = ht.useState(false);
  const [preview, setPreview] = ht.useState(null);
  const [filePreview, setFilePreview] = ht.useState(null);
  const [dups, setDups] = ht.useState(null);
  const [undoList, setUndoList] = ht.useState([]);
  const [filters, setFilters] = ht.useState(null);

  const selectedKeys = config.indexedFolders || ["documents", "downloads", "desktop"];

  async function loadMeta() {
    try {
      const [m, u] = await Promise.all([call("filesListRoots"), call("filesListUndo")]);
      if (m) setMeta(m);
      if (Array.isArray(u)) setUndoList(u);
      setNeedsIndex(!m?.count);
    } catch {}
  }

  async function runSearch(q = query) {
    setBusy(true);
    try {
      const res = await call("filesSearch", { query: q, limit: 35 });
      setMeta(res?.meta || meta);
      setResults(res?.results || []);
      setFilters(res?.filters || null);
      setNeedsIndex(Boolean(res?.needsIndex));
    } catch (e) {
      notify(e.message || "Search failed.");
    } finally {
      setBusy(false);
    }
  }

  async function runIndex() {
    setBusy(true);
    try {
      const m = await call("filesIndex", {});
      setMeta(m);
      setNeedsIndex(false);
      notify(`Indexed ${m.count} files (${m.contentIndexed || 0} with content snippets, ${m.reused || 0} cached).`);
      runSearch(query);
    } catch (e) {
      notify(e.message || "Indexing failed.");
    } finally {
      setBusy(false);
    }
  }

  async function openQuickPreview(path) {
    try {
      const p = await call("filesPreview", { path });
      setFilePreview(p);
    } catch (e) {
      notify(e.message || "Could not preview file.");
    }
  }

  async function scanDuplicates() {
    setBusy(true);
    try {
      const res = await call("filesDuplicates");
      setDups(res);
      if (!res?.totalGroups) notify("No duplicate files found in indexed folders.");
    } catch (e) {
      notify(e.message || "Duplicate scan failed.");
    } finally {
      setBusy(false);
    }
  }

  async function addCustomFolder() {
    const dir = await call("pickFolder");
    if (!dir) return;
    const prev = config.customIndexFolders || [];
    if (!prev.includes(dir)) {
      await setConfig({ customIndexFolders: [...prev, dir] });
      notify(`Added ${dir}. Click Index now to update.`);
    }
  }

  async function runPreview(folder = "") {
    setBusy(true);
    try {
      const p = await call("filesPreviewOrganize", folder ? { folder } : {});
      setPreview(p);
      if (!p?.total) notify("Folder already looks clean — no top-level files to move.");
    } catch (e) {
      notify(e.message || "Preview failed.");
    } finally {
      setBusy(false);
    }
  }

  async function applyPreview() {
    if (!preview?.moves?.length) return;
    setBusy(true);
    try {
      const res = await call("filesApplyOrganize", { root: preview.root, moves: preview.moves });
      setPreview(null);
      notify(`Organized ${res.applied} file${res.applied === 1 ? "" : "s"}. Undo available anytime.`);
      await loadMeta();
      runIndex();
    } catch (e) {
      notify(e.message || "Organize failed.");
    } finally {
      setBusy(false);
    }
  }

  async function undoBatch(batchId) {
    setBusy(true);
    try {
      const res = await call("filesUndoOrganize", { batchId });
      notify(`Restored ${res.restored} file${res.restored === 1 ? "" : "s"}.`);
      await loadMeta();
      runIndex();
    } catch (e) {
      notify(e.message || "Undo failed.");
    } finally {
      setBusy(false);
    }
  }

  ht.useEffect(() => {
    loadMeta().then(() => runSearch(""));
  }, []);

  const toggleFolder = (key) => {
    const next = selectedKeys.includes(key) ? selectedKeys.filter((k) => k !== key) : [...selectedKeys, key];
    setConfig({ indexedFolders: next });
  };

  return h("section", { className: "studio-page" },
    h("div", { className: "studio-head" },
      h("div", null,
        h("h1", null, "Semantic File Search"),
        h("p", null, "Search PDFs, DOCX, PPTX, XLSX, and code by filename, inside-text, meaning, size, or date — 100% offline.")
      ),
      h("div", { className: "studio-head-actions" },
        h("span", { className: "studio-badge local" }, `Offline · ${meta.count || 0} files · ${meta.contentIndexed || 0} text`),
        h("button", { type: "button", className: "soft", disabled: busy, onClick: scanDuplicates }, "Find duplicates"),
        h("button", { type: "button", className: "soft", onClick: addCustomFolder }, "Add folder"),
        h("button", { type: "button", className: "primary", disabled: busy, onClick: runIndex }, busy ? "Working…" : "Index now")
      )
    ),

    h("div", { className: "studio-card" },
      h("div", { className: "studio-row" },
        h("input", {
          type: "search",
          value: query,
          placeholder: "Try: 'pdf downloaded last Tuesday', 'car emissions', 'invoice', '> 5 mb', 'slides in Documents'…",
          onChange: (e) => setQuery(e.target.value),
          onKeyDown: (e) => { if (e.key === "Enter") runSearch(); },
        }),
        h("button", { type: "button", className: "primary", disabled: busy, onClick: () => runSearch() }, "Search")
      ),
      h("div", { className: "studio-chips" },
        ["documents", "downloads", "desktop", "pictures"].map((k) =>
          h("button", {
            key: k,
            type: "button",
            className: "studio-chip" + (selectedKeys.includes(k) ? " active" : ""),
            onClick: () => toggleFolder(k),
          }, (selectedKeys.includes(k) ? "✓ " : "") + k[0].toUpperCase() + k.slice(1))
        ),
        ["pdf in downloads", "large files", "yesterday", "last week", "slides", "invoice", "code"].map((ex) =>
          h("button", {
            key: ex,
            type: "button",
            className: "studio-chip",
            onClick: () => { setQuery(ex); runSearch(ex); },
          }, ex)
        )
      ),
      filters && (filters.hasDate || filters.hasSize || filters.folder || filters.types?.length > 0) &&
        h("small", { style: { color: "var(--muted)" } },
          `Parsed filters — ${filters.folder ? `folder: ${filters.folder} · ` : ""}${filters.types?.length ? `types: ${filters.types.slice(0, 4).join(", ")} · ` : ""}${filters.hasDate ? "date · " : ""}${filters.hasSize ? "size" : ""}`
        ),
      filePreview && h("div", { className: "studio-preview-box" },
        h("div", { className: "studio-head" },
          h("div", null,
            h("strong", null, filePreview.name),
            h("small", { style: { display: "block", color: "var(--muted)" } }, `${filePreview.ext} · ${formatBytes(filePreview.size)} · ${filePreview.status}`)
          ),
          h("div", { className: "studio-row" },
            h("button", { type: "button", className: "soft", onClick: () => call("openLocalFile", { path: filePreview.path }).catch((e) => notify(e.message)) }, "Open"),
            onAskFile && h("button", { type: "button", className: "soft", onClick: () => onAskFile(filePreview.path) }, "Add to Knowledge"),
            h("button", { type: "button", className: "soft", onClick: () => setFilePreview(null) }, "Close")
          )
        ),
        h("pre", null, filePreview.preview || "(No extractable text)")
      ),
      needsIndex
        ? h("div", { className: "studio-empty" }, "Click “Index now” to build an encrypted local index with PDF/DOCX/PPTX content extraction.")
        : h("div", { className: "studio-list" },
            results.length === 0 && h("div", { className: "studio-empty" }, "No files match that query yet."),
            results.map((f) =>
              h("div", { key: f.path, className: "studio-item" },
                h("div", { className: "studio-item__body" },
                  h("strong", null, f.name),
                  h("small", null, `${f.folder || ""} · ${formatBytes(f.size)} · ${new Date(f.mtime).toLocaleString()}`),
                  f.snippet && h("small", { style: { opacity: 0.82 } }, f.snippet.slice(0, 170))
                ),
                h("div", { className: "studio-item__acts" },
                  f.matchReason && h("span", { className: "studio-badge ok" }, f.matchReason),
                  h("button", { type: "button", className: "soft", onClick: () => openQuickPreview(f.path) }, "Preview"),
                  h("button", { type: "button", className: "soft", onClick: () => call("openLocalFile", { path: f.path }).catch((e) => notify(e.message)) }, "Open"),
                  h("button", { type: "button", className: "soft", onClick: () => call("revealLocalFile", { path: f.path }).catch((e) => notify(e.message)) }, "Reveal"),
                  onAskFile && h("button", { type: "button", className: "soft", onClick: () => onAskFile(f.path) }, "Knowledge")
                )
              )
            )
          )
    ),

    dups && dups.totalGroups > 0 && h("div", { className: "studio-card" },
      h("div", { className: "studio-head" },
        h("h3", null, `Duplicate Files (${dups.totalGroups} groups · ${formatBytes(dups.recoverableBytes)} recoverable)`),
        h("button", { type: "button", className: "soft", onClick: () => setDups(null) }, "Dismiss")
      ),
      h("div", { className: "studio-list" },
        dups.groups.slice(0, 12).map((g) =>
          h("div", { key: g.hash, className: "studio-item" },
            h("div", { className: "studio-item__body" },
              h("strong", null, `${g.files.length} identical copies · ${formatBytes(g.size)} each`),
              h("small", null, g.files.map((x) => `${x.folder}/${x.name}`).join("  |  "))
            ),
            h("button", { type: "button", className: "soft", onClick: () => call("revealLocalFile", { path: g.files[0].path }).catch(() => {}) }, "Reveal first")
          )
        )
      )
    ),

    h("div", { className: "studio-card" },
      h("div", { className: "studio-head" },
        h("div", null,
          h("h3", null, "Organize Folder (Preview & Undo)"),
          h("small", { style: { color: "var(--muted)" } }, "Sorts top-level files into Documents, Images, Videos, Code, Archives, and more. Nothing moves until you confirm.")
        ),
        h("div", { className: "studio-row" },
          h("button", { type: "button", className: "soft", disabled: busy, onClick: () => runPreview("") }, "Preview Downloads"),
          h("button", {
            type: "button", className: "soft", disabled: busy,
            onClick: async () => { const dir = await call("pickFolder"); if (dir) runPreview(dir); },
          }, "Pick folder")
        )
      ),
      preview && preview.total > 0 && h("div", null,
        h("div", { className: "studio-chips", style: { marginBottom: 10 } },
          Object.entries(preview.counts || {}).map(([cat, count]) =>
            h("span", { key: cat, className: "studio-badge ok" }, `${cat}: ${count}`)
          )
        ),
        h("div", { className: "studio-table-wrap" },
          h("table", { className: "studio-table" },
            h("thead", null, h("tr", null, h("th", null, "File"), h("th", null, "Category"), h("th", null, "Size"))),
            h("tbody", null, preview.moves.map((mv) =>
              h("tr", { key: mv.src },
                h("td", null, mv.name),
                h("td", null, mv.category),
                h("td", null, formatBytes(mv.size))
              )
            ))
          )
        ),
        h("div", { className: "studio-row", style: { marginTop: 10 } },
          h("button", { type: "button", className: "primary", disabled: busy, onClick: applyPreview }, `Apply ${preview.total} move${preview.total === 1 ? "" : "s"}`),
          h("button", { type: "button", className: "soft", onClick: () => setPreview(null) }, "Cancel")
        )
      ),
      undoList.length > 0 && h("div", { className: "studio-list" },
        h("h3", { style: { fontSize: 12, color: "var(--muted)" } }, "Undo history"),
        undoList.slice(0, 6).map((b) =>
          h("div", { key: b.id, className: "studio-item" },
            h("div", { className: "studio-item__body" },
              h("strong", null, `${b.count} files organized`),
              h("small", null, `${b.root} · ${new Date(b.at).toLocaleString()}`)
            ),
            h("button", { type: "button", className: "soft", disabled: busy, onClick: () => undoBatch(b.id) }, "Undo")
          )
        )
      )
    )
  );
}

function parseFlashcards(raw) {
  const cards = [];
  const blocks = String(raw || "").split(/\n(?=(?:Q\d*[:.]|\*\*\s*Q|Card\s+\d+|Front:))/i);
  for (const b of blocks) {
    const qm = b.match(/(?:Q\d*[:.]|Front:|\*\*Q[^*]*\*\*:?)\s*(.+)/i);
    const am = b.match(/(?:A\d*[:.]|Back:|\*\*A[^*]*\*\*:?)\s*([\s\S]+)/i);
    if (qm && am) {
      cards.push({ q: qm[1].replace(/\*\*/g, "").trim(), a: am[1].replace(/\*\*/g, "").trim() });
    }
  }
  return cards.slice(0, 12);
}

export function KnowledgePanel({ ht, call, notify, config, services, initialPath = "", onClearInitial }) {
  const h = ht.createElement;
  const [docs, setDocs] = ht.useState([]);
  const [collections, setCollections] = ht.useState([{ name: "General", count: 0 }]);
  const [activeCol, setActiveCol] = ht.useState("All");
  const [newColName, setNewColName] = ht.useState("");
  const [selected, setSelected] = ht.useState([]);
  const [question, setQuestion] = ht.useState("");
  const [chatLog, setChatLog] = ht.useState([]);
  const [excerpts, setExcerpts] = ht.useState([]);
  const [activeCitation, setActiveCitation] = ht.useState(null);
  const [flashcards, setFlashcards] = ht.useState([]);
  const [cardIdx, setCardIdx] = ht.useState(0);
  const [cardFlipped, setCardFlipped] = ht.useState(false);
  const [semStatus, setSemStatus] = ht.useState({ engine: "Hybrid Semantic" });
  const [busy, setBusy] = ht.useState(false);

  const isCloud = services?.active && services.active !== "local" && !config.offlineMode;
  const chatScope = activeCol === "All" ? "General" : activeCol;
  const visibleDocs = activeCol === "All" ? docs : docs.filter((d) => (d.collection || "General") === activeCol);

  async function refresh() {
    try {
      const [list, cols, sem] = await Promise.all([
        call("knowledgeList"),
        call("knowledgeCollections"),
        call("semanticStatus"),
      ]);
      if (Array.isArray(list)) setDocs(list);
      if (Array.isArray(cols) && cols.length) setCollections(cols);
      if (sem) setSemStatus(sem);
    } catch {}
  }

  async function loadChat(colName) {
    try {
      const saved = await call("knowledgeChatLoad", { collection: colName });
      setChatLog(Array.isArray(saved) ? saved : []);
    } catch {}
  }

  async function addFiles() {
    const paths = await call("pickDocuments");
    if (!paths?.length) return;
    setBusy(true);
    try {
      const res = await call("knowledgeAdd", { paths, collection: chatScope });
      await refresh();
      const ok = res.added?.length || 0;
      const err = res.errors?.length || 0;
      notify(`Indexed ${ok} document${ok === 1 ? "" : "s"}${err ? ` (${err} skipped)` : ""} into ${chatScope}.`);
    } catch (e) {
      notify(e.message || "Could not index documents.");
    } finally {
      setBusy(false);
    }
  }

  async function addFolder() {
    const folder = await call("pickFolder");
    if (!folder) return;
    setBusy(true);
    try {
      const res = await call("knowledgeAddFolder", { folder, collection: chatScope });
      await refresh();
      notify(`Indexed ${res.added} file${res.added === 1 ? "" : "s"} into ${chatScope}.`);
    } catch (e) {
      notify(e.message || "Could not index folder.");
    } finally {
      setBusy(false);
    }
  }

  async function syncChanged() {
    setBusy(true);
    try {
      const res = await call("knowledgeSync");
      await refresh();
      const s = res?.stats || {};
      notify(`Synced: ${s.reindexed || 0} updated, ${s.unchanged || 0} unchanged, ${s.missing || 0} missing.`);
    } catch (e) {
      notify(e.message || "Sync failed.");
    } finally {
      setBusy(false);
    }
  }

  async function embedDocs() {
    setBusy(true);
    try {
      const res = await call("knowledgeEmbed");
      if (res?.ok) {
        notify(`Embedded ${res.embeddedDocs} doc(s) with ${res.model}.`);
        await refresh();
      } else {
        notify(res?.reason || "No local embedding model installed.");
      }
    } catch (e) {
      notify(e.message || "Embedding failed.");
    } finally {
      setBusy(false);
    }
  }

  async function moveDocCollection(id, col) {
    try {
      await call("knowledgeSetCollection", { id, collection: col });
      await refresh();
      notify(`Moved to ${col}.`);
    } catch (e) {
      notify(e.message || "Could not move document.");
    }
  }

  async function removeDoc(id) {
    await call("knowledgeRemove", { id });
    setSelected((prev) => prev.filter((x) => x !== id));
    await refresh();
    notify("Removed from Knowledge.");
  }

  async function askKnowledge(mode = "qa", overridePrompt = "") {
    if (!visibleDocs.length) {
      notify("Add a PDF, DOCX, PPTX, note, or folder to this notebook first.");
      return;
    }
    const q = overridePrompt || question.trim() || (mode === "notes" ? "key concepts definitions formulas" : mode === "quiz" || mode === "flashcards" ? "main topics concepts definitions" : "summary overview");
    if (isCloud && config.cloudKnowledge !== true) {
      notify("Enable “Share Knowledge with cloud AI” in Settings → Privacy, or switch to Local AI.");
      return;
    }
    setBusy(true);
    const userLabel = mode === "qa" ? (question.trim() || q) : `(${mode}) ${question.trim() || chatScope}`;
    try {
      const found = await call("knowledgeSearch", {
        query: q,
        limit: mode === "compare" ? 8 : 6,
        docIds: selected.length ? selected : undefined,
        collection: activeCol === "All" ? "" : activeCol,
        cloud: Boolean(isCloud),
      });
      const list = found?.excerpts || [];
      setExcerpts(list);
      const context = found?.context || "";
      if (!context) {
        const msg = "No readable text excerpts matched yet. (Scanned PDFs need OCR before Kai can read them.)";
        setChatLog((prev) => [...prev, { role: "assistant", content: msg, citations: [], at: Date.now() }]);
        return;
      }
      const prompts = {
        qa: `Answer this question using ONLY the document excerpts below. Cite sources like [1] Title (Page X).\n\nQuestion: ${question || q}`,
        notes: "Create clean, structured revision notes with bullet points, key definitions, and citations [1], [2].",
        quiz: "Create a 5-question mock test (mix of MCQ and short answer) from these excerpts with an answer key at the end.",
        flashcards: "Create 6 concise study flashcards formatted EXACTLY as:\nQ1: <question>\nA1: <short answer>\n\nQ2: ...\nA2: ...",
        schedule: `Build a practical study schedule covering the topics in these excerpts.${question ? ` Focus/exam info: ${question}` : ""}`,
        compare: "Compare and synthesize the key ideas, agreements, and differences across these document excerpts with citations [1], [2].",
        summary: "Summarize the key findings and takeaways concisely with citations [1], [2].",
        review: "Review this code/documentation for bugs, improvements, and missing edge cases with citations.",
      };
      const finalPrompt = `${prompts[mode] || prompts.qa}\n\n--- EXCERPTS ---\n${context}`;
      const reqId = crypto.randomUUID();
      let reply;
      if (isCloud) {
        const prov = (services.providers || []).find((x) => x.id === services.active);
        reply = await call("cloudChat", { provider: services.active, model: prov?.model, text: finalPrompt }, reqId);
      } else {
        reply = await call("chat", { model: config.model || "qwen2.5vl:3b", text: finalPrompt, knowledge: context }, reqId);
      }
      const ansText = typeof reply === "string" ? reply : "Done.";
      if (mode === "flashcards") {
        const parsed = parseFlashcards(ansText);
        if (parsed.length) {
          setFlashcards(parsed);
          setCardIdx(0);
          setCardFlipped(false);
        }
      }
      const nextLog = [
        ...chatLog,
        { role: "user", content: userLabel, citations: [], at: Date.now() },
        { role: "assistant", content: ansText, citations: list.slice(0, 6).map((x, idx) => ({ num: idx + 1, title: x.title, locator: x.locator, path: x.path, snippet: x.highlight || x.text.slice(0, 260) })), at: Date.now() },
      ].slice(-30);
      setChatLog(nextLog);
      setQuestion("");
      call("knowledgeChatSave", { collection: chatScope, messages: nextLog }).catch(() => {});
    } catch (e) {
      setChatLog((prev) => [...prev, { role: "assistant", content: `Error: ${e.message || "Request failed."}`, citations: [], at: Date.now() }]);
    } finally {
      setBusy(false);
    }
  }

  async function exportLastMd() {
    const last = [...chatLog].reverse().find((m) => m.role === "assistant");
    if (!last) return;
    const cites = (last.citations || []).map((c) => `- [${c.num}] ${c.title} (${c.locator})`).join("\n");
    const md = `# Kai Knowledge Notes — ${chatScope}\n\n${last.content}\n${cites ? `\n## Sources\n${cites}\n` : ""}`;
    try {
      const res = await call("saveMarkdown", { title: `Kai-${chatScope}-Notes`, content: md });
      if (res?.ok) notify(`Exported to ${res.path}`);
    } catch (e) {
      notify(e.message || "Export cancelled.");
    }
  }

  ht.useEffect(() => { refresh(); }, []);
  ht.useEffect(() => { loadChat(chatScope); }, [chatScope]);
  ht.useEffect(() => {
    if (initialPath) {
      call("knowledgeAdd", { paths: [initialPath], collection: chatScope })
        .then(() => { refresh(); notify(`Added file to ${chatScope}.`); })
        .catch((e) => notify(e.message || "Could not add file."))
        .finally(() => onClearInitial?.());
    }
  }, [initialPath]);

  const toggleDoc = (id) => setSelected((prev) => prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]);
  const colNames = [...new Set(["General", ...collections.map((c) => c.name)])];

  return h("section", { className: "studio-page" },
    h("div", { className: "studio-head" },
      h("div", null,
        h("h1", null, "Personal Knowledge"),
        h("p", null, "Document intelligence with PDF/DOCX/PPTX/XLSX extraction, notebooks, flashcards & hybrid semantic search.")
      ),
      h("div", { className: "studio-head-actions" },
        h("span", { className: "studio-badge local", title: "Active local retrieval engine" }, semStatus.embeddingModel ? `Neural: ${semStatus.embeddingModel}` : "Hybrid Semantic"),
        h("span", { className: "studio-badge " + (isCloud ? "cloud" : "local") }, isCloud ? `Cloud (${config.cloudKnowledge ? "Opt-in ON" : "Blocked"})` : "Encrypted Local"),
        h("button", { type: "button", className: "soft", disabled: busy, onClick: syncChanged }, "Sync changed"),
        h("button", { type: "button", className: "soft", disabled: busy, onClick: addFolder }, "Add folder"),
        h("button", { type: "button", className: "primary", disabled: busy, onClick: addFiles }, "Add documents")
      )
    ),

    h("div", { className: "studio-card" },
      h("div", { className: "studio-row" },
        h("div", { className: "studio-chips" },
          h("button", { type: "button", className: "studio-chip" + (activeCol === "All" ? " active" : ""), onClick: () => setActiveCol("All") }, `All (${docs.length})`),
          colNames.map((cn) => {
            const cnt = docs.filter((d) => (d.collection || "General") === cn).length;
            return h("button", { key: cn, type: "button", className: "studio-chip" + (activeCol === cn ? " active" : ""), onClick: () => setActiveCol(cn) }, `${cn} (${cnt})`);
          })
        ),
        h("input", {
          type: "text",
          style: { maxWidth: 170 },
          placeholder: "New notebook…",
          value: newColName,
          onChange: (e) => setNewColName(e.target.value),
          onKeyDown: (e) => {
            if (e.key === "Enter" && newColName.trim()) {
              const name = newColName.trim().slice(0, 32);
              setCollections((prev) => prev.some((x) => x.name === name) ? prev : [...prev, { name, count: 0 }]);
              setActiveCol(name);
              setNewColName("");
            }
          },
        }),
        semStatus.embeddingModel && h("button", { type: "button", className: "soft", disabled: busy, onClick: embedDocs }, "Embed docs")
      )
    ),

    h("div", { className: "studio-card" },
      h("div", { className: "studio-row" },
        h("input", {
          type: "text",
          value: question,
          placeholder: `Ask ${activeCol === "All" ? "all documents" : activeCol}, e.g. 'Explain key takeaways' or 'Compare chapter 1 and 2'…`,
          onChange: (e) => setQuestion(e.target.value),
          onKeyDown: (e) => { if (e.key === "Enter") askKnowledge("qa"); },
        }),
        h("button", { type: "button", className: "primary", disabled: busy, onClick: () => askKnowledge("qa") }, busy ? "Thinking…" : "Ask")
      ),
      h("div", { className: "studio-chips" },
        h("button", { type: "button", className: "studio-chip", disabled: busy, onClick: () => askKnowledge("notes") }, "Revision notes"),
        h("button", { type: "button", className: "studio-chip", disabled: busy, onClick: () => askKnowledge("quiz") }, "Mock test"),
        h("button", { type: "button", className: "studio-chip", disabled: busy, onClick: () => askKnowledge("flashcards") }, "Flashcards"),
        h("button", { type: "button", className: "studio-chip", disabled: busy, onClick: () => askKnowledge("schedule") }, "Study schedule"),
        h("button", { type: "button", className: "studio-chip", disabled: busy, onClick: () => askKnowledge("compare") }, "Compare docs"),
        h("button", { type: "button", className: "studio-chip", disabled: busy, onClick: () => askKnowledge("summary") }, "Summarize"),
        h("button", { type: "button", className: "studio-chip", disabled: busy, onClick: () => askKnowledge("review") }, "Review code"),
        chatLog.length > 0 && h("button", { type: "button", className: "studio-chip", onClick: exportLastMd }, "Export .md"),
        chatLog.length > 0 && h("button", { type: "button", className: "studio-chip", onClick: async () => { setChatLog([]); await call("knowledgeChatClear", { collection: chatScope }); } }, "Clear chat")
      ),

      flashcards.length > 0 && h("div", { className: "studio-flashcard-wrap" },
        h("div", { className: "studio-head" },
          h("strong", null, `Flashcard ${cardIdx + 1} / ${flashcards.length}`),
          h("div", { className: "studio-row" },
            h("button", { type: "button", className: "soft", onClick: () => { setCardFlipped(false); setCardIdx((i) => (i - 1 + flashcards.length) % flashcards.length); } }, "← Prev"),
            h("button", { type: "button", className: "soft", onClick: () => { setCardFlipped(false); setCardIdx((i) => (i + 1) % flashcards.length); } }, "Next →"),
            h("button", { type: "button", className: "soft", onClick: () => setFlashcards([]) }, "Close")
          )
        ),
        h("button", { type: "button", className: "studio-flashcard", onClick: () => setCardFlipped((f) => !f) },
          h("small", null, cardFlipped ? "Answer (click to flip)" : "Question (click to reveal)"),
          h("span", null, cardFlipped ? flashcards[cardIdx].a : flashcards[cardIdx].q)
        )
      ),

      chatLog.length > 0 && h("div", { className: "studio-chat-log" },
        chatLog.map((m, idx) =>
          h("div", { key: idx, className: "studio-chat-msg " + m.role },
            h("div", null, m.content),
            m.citations?.length > 0 && h("div", { className: "studio-cite-row" },
              m.citations.map((c) =>
                h("button", { key: c.num, type: "button", className: "studio-cite-btn", onClick: () => setActiveCitation(c) }, `[${c.num}] ${c.title} · ${c.locator}`)
              )
            )
          )
        )
      ),

      activeCitation && h("div", { className: "studio-preview-box" },
        h("div", { className: "studio-head" },
          h("strong", null, `[${activeCitation.num}] ${activeCitation.title} — ${activeCitation.locator}`),
          h("div", { className: "studio-row" },
            h("button", { type: "button", className: "soft", onClick: () => call("revealLocalFile", { path: activeCitation.path }).catch(() => {}) }, "Reveal"),
            h("button", { type: "button", className: "soft", onClick: () => setActiveCitation(null) }, "Close")
          )
        ),
        h("pre", null, activeCitation.snippet)
      )
    ),

    h("div", { className: "studio-card" },
      h("h3", null, `Sources (${visibleDocs.length})`, selected.length > 0 && h("span", { className: "studio-badge ok" }, `${selected.length} filtered`)),
      visibleDocs.length === 0
        ? h("div", { className: "studio-empty" }, "Add PDF, DOCX, PPTX, XLSX, Markdown, TXT, or code files. Kai extracts tables, speaker notes, summaries, and topic tags automatically.")
        : h("div", { className: "studio-list" },
            visibleDocs.map((d) =>
              h("div", { key: d.id, className: "studio-item" },
                h("div", { className: "studio-item__body" },
                  h("strong", null, d.title),
                  h("small", null, `${d.ext} · ${d.chunkCount} chunks · ${d.wordCount || 0} words · ${d.readingMin || 1} min read · ${formatBytes(d.size)} · ${d.status === "ok" ? "Readable" : d.status === "needs_ocr" ? "Needs OCR" : d.status}`),
                  (d.summary || d.preview) && h("small", { style: { opacity: 0.78 } }, (d.summary || d.preview).slice(0, 180)),
                  d.topics?.length > 0 && h("div", { className: "studio-topic-row" },
                    d.topics.slice(0, 5).map((t) => h("span", { key: t, className: "studio-topic" }, t))
                  )
                ),
                h("div", { className: "studio-item__acts" },
                  d.hasEmbeddings && h("span", { className: "studio-badge local" }, "Neural"),
                  h("span", { className: "studio-badge " + (d.status === "ok" ? "ok" : "warn") }, d.status === "ok" ? "Indexed" : d.status),
                  h("select", { className: "studio-col-select", "aria-label": "Notebook", value: d.collection || "General", onChange: (e) => moveDocCollection(d.id, e.target.value) },
                    colNames.map((cn) => h("option", { key: cn, value: cn }, cn))
                  ),
                  h("button", { type: "button", className: "studio-chip" + (selected.includes(d.id) ? " active" : ""), onClick: () => toggleDoc(d.id) }, selected.includes(d.id) ? "Selected" : "Filter"),
                  h("button", { type: "button", className: "soft", onClick: () => removeDoc(d.id) }, "Remove")
                )
              )
            )
          )
    )
  );
}

export function RoutinesPanel({ ht, call, notify, defaults = [], custom = [], apps = [], onSave, onDelete, onRunRoutine, autoRunTrigger = "", onClearAutoRun }) {
  const h = ht.createElement;
  const all = [...defaults, ...custom];
  const [editing, setEditing] = ht.useState(null);
  const [runState, setRunState] = ht.useState(null);

  async function run(r) {
    setRunState({ name: r.name, steps: r.steps.map((s) => ({ ...s, status: "pending" })) });
    try {
      await onRunRoutine(r, (idx, status, detail) => {
        setRunState((prev) => prev && {
          ...prev,
          steps: prev.steps.map((s, i) => i === idx ? { ...s, status, detail } : s),
        });
      });
      notify(`Routine “${r.name}” finished.`);
    } catch (e) {
      notify(e.message || "Routine stopped.");
    }
  }

  ht.useEffect(() => {
    if (!autoRunTrigger) return;
    const match = all.find((r) => r.trigger?.toLowerCase() === autoRunTrigger.toLowerCase());
    if (match) run(match);
    onClearAutoRun?.();
  }, [autoRunTrigger]);

  const startNew = () => setEditing({
    name: "",
    trigger: "",
    description: "",
    steps: [{ type: "open_app", value: apps[0] || "vs code", label: "" }],
  });

  const saveEdit = async () => {
    if (!editing) return;
    try {
      await onSave(editing);
      setEditing(null);
      notify("Routine saved.");
    } catch (e) {
      notify(e.message || "Could not save routine.");
    }
  };

  return h("section", { className: "studio-page" },
    h("div", { className: "studio-head" },
      h("div", null,
        h("h1", null, "Smart Routines"),
        h("p", null, "Run multiple approved desktop and Kai actions with a single phrase. Zero arbitrary shell execution.")
      ),
      h("button", { type: "button", className: "primary", onClick: startNew }, "+ New routine")
    ),

    runState && h("div", { className: "studio-card" },
      h("h3", null, `Running: ${runState.name}`),
      runState.steps.map((s, i) =>
        h("div", { key: i, className: "studio-step " + s.status },
          h("span", { className: "studio-badge " + (s.status === "done" ? "ok" : s.status === "error" ? "danger" : "") }, s.status),
          h("strong", null, s.label || STEP_LABELS[s.type] || s.type),
          s.detail && h("small", { style: { color: "var(--muted)", marginLeft: "auto" } }, s.detail)
        )
      )
    ),

    editing && h("div", { className: "studio-card" },
      h("h3", null, editing.id ? "Edit routine" : "Build custom routine"),
      h("div", { className: "studio-grid-2" },
        h("div", { className: "studio-field" },
          h("label", null, "Name"),
          h("input", { type: "text", placeholder: "e.g. Exam Prep", value: editing.name, onChange: (e) => setEditing({ ...editing, name: e.target.value }) })
        ),
        h("div", { className: "studio-field" },
          h("label", null, "Trigger phrase"),
          h("input", { type: "text", placeholder: "e.g. exam prep", value: editing.trigger, onChange: (e) => setEditing({ ...editing, trigger: e.target.value }) })
        )
      ),
      h("div", { className: "studio-field" },
        h("label", null, "Description"),
        h("input", { type: "text", placeholder: "Optional summary", value: editing.description, onChange: (e) => setEditing({ ...editing, description: e.target.value }) })
      ),
      h("div", { className: "studio-list" },
        editing.steps.map((st, idx) =>
          h("div", { key: idx, className: "studio-row" },
            h("select", {
              value: st.type,
              onChange: (e) => {
                const next = [...editing.steps];
                next[idx] = { type: e.target.value, value: e.target.value === "open_folder" ? "documents" : e.target.value === "open_app" ? (apps[0] || "vs code") : e.target.value === "set_timer" ? "25" : "", label: "" };
                setEditing({ ...editing, steps: next });
              },
            }, Object.entries(STEP_LABELS).map(([k, v]) => h("option", { key: k, value: k }, v))),
            st.type === "open_app"
              ? h("select", {
                  value: st.value,
                  onChange: (e) => {
                    const next = [...editing.steps];
                    next[idx] = { ...st, value: e.target.value };
                    setEditing({ ...editing, steps: next });
                  },
                }, (apps.length ? apps : ["vs code", "terminal", "notepad", "chrome", "edge"]).map((a) => h("option", { key: a, value: a }, a)))
              : st.type === "open_folder"
                ? h("select", {
                    value: st.value,
                    onChange: (e) => {
                      const next = [...editing.steps];
                      next[idx] = { ...st, value: e.target.value };
                      setEditing({ ...editing, steps: next });
                    },
                  }, ["documents", "downloads", "desktop", "pictures", "music"].map((f) => h("option", { key: f, value: f }, f)))
                : ["run_briefing", "organize_downloads_preview"].includes(st.type)
                  ? h("span", { style: { flex: 1, fontSize: 12, color: "var(--muted)" } }, "No extra input required")
                  : h("input", {
                      type: "text",
                      placeholder: st.type === "set_timer" ? "Minutes (1–240)" : st.type === "open_url" ? "https://..." : "Value",
                      value: st.value,
                      onChange: (e) => {
                        const next = [...editing.steps];
                        next[idx] = { ...st, value: e.target.value };
                        setEditing({ ...editing, steps: next });
                      },
                    }),
            h("button", {
              type: "button", className: "soft",
              disabled: editing.steps.length <= 1,
              onClick: () => setEditing({ ...editing, steps: editing.steps.filter((_, i) => i !== idx) }),
            }, "✕")
          )
        ),
        h("div", { className: "studio-row" },
          h("button", {
            type: "button", className: "soft",
            disabled: editing.steps.length >= 12,
            onClick: () => setEditing({ ...editing, steps: [...editing.steps, { type: "notify", value: "Step complete", label: "" }] }),
          }, "+ Add step"),
          h("button", { type: "button", className: "primary", onClick: saveEdit }, "Save routine"),
          h("button", { type: "button", className: "soft", onClick: () => setEditing(null) }, "Cancel")
        )
      )
    ),

    h("div", { className: "studio-grid-2" },
      all.map((r) => {
        const isStarter = r.id.startsWith("starter-");
        return h("div", { key: r.id, className: "studio-card" },
          h("div", { className: "studio-head" },
            h("div", null,
              h("h3", null, r.name, isStarter && h("span", { className: "studio-badge" }, "Template")),
              h("small", { style: { color: "var(--muted)" } }, `Say or type: “${r.trigger}”`)
            ),
            h("button", { type: "button", className: "primary", onClick: () => run(r) }, "Run")
          ),
          r.description && h("p", { style: { margin: 0, fontSize: 12.5, color: "var(--ink-dim)" } }, r.description),
          h("div", { className: "studio-chips" },
            (r.steps || []).map((s, idx) => h("span", { key: idx, className: "studio-badge" }, `${idx + 1}. ${s.label || STEP_LABELS[s.type] || s.type}`))
          ),
          !isStarter && h("div", { className: "studio-row" },
            h("button", { type: "button", className: "soft", onClick: () => setEditing(JSON.parse(JSON.stringify(r))) }, "Edit"),
            h("button", { type: "button", className: "soft", onClick: () => onDelete(r.id) }, "Delete")
          )
        );
      })
    )
  );
}

export function BriefingPanel({ ht, call, notify, config, onNavigate }) {
  const h = ht.createElement;
  const [data, setData] = ht.useState(null);
  const [summary, setSummary] = ht.useState("");
  const [busy, setBusy] = ht.useState(false);

  async function load() {
    try {
      const d = await call("briefingData");
      setData(d);
    } catch (e) {
      notify(e.message || "Could not load briefing.");
    }
  }

  async function summarizeBriefing() {
    if (!data) return;
    setBusy(true);
    try {
      const facts = [
        `Open tasks (${data.tasks.length}): ${data.tasks.slice(0, 6).map((t) => t.text).join("; ") || "none"}`,
        `Overdue reminders (${data.overdue.length}): ${data.overdue.slice(0, 4).map((t) => t.text).join("; ") || "none"}`,
        `Due today (${data.todayDue.length}): ${data.todayDue.slice(0, 4).map((t) => t.text).join("; ") || "none"}`,
        `Active projects (${data.projects.length}): ${data.projects.slice(0, 4).map((p) => p.text.split("\n")[0]).join("; ") || "none"}`,
        data.forecast?.data?.current ? `Weather in ${data.forecast.place?.name}: ${data.forecast.data.current.temperature_2m}°` : "Weather: not set",
      ].join("\n");
      const text = await call("chat", {
        model: config.model || "qwen2.5vl:3b",
        text: `Give a crisp, energizing 4-bullet daily briefing plan from these facts:\n${facts}`,
      });
      setSummary(typeof text === "string" ? text : "");
    } catch (e) {
      setSummary(`Could not generate summary: ${e.message}`);
    } finally {
      setBusy(false);
    }
  }

  ht.useEffect(() => { load(); }, []);

  const hour = new Date().getHours();
  const greet = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";

  return h("section", { className: "studio-page" },
    h("div", { className: "studio-head" },
      h("div", null,
        h("h1", null, `${greet}${data?.name ? ", " + data.name : ""}`),
        h("p", null, "Your private desktop briefing — tasks, reminders, weather, and unfinished work.")
      ),
      h("div", { className: "studio-head-actions" },
        h("span", { className: "studio-badge " + (data?.offline ? "warn" : "local") }, data?.offline ? "Offline mode" : "Local briefing"),
        h("button", { type: "button", className: "soft", onClick: load }, "Refresh"),
        h("button", { type: "button", className: "primary", disabled: busy, onClick: summarizeBriefing }, busy ? "Summarizing…" : "AI summary")
      )
    ),
    summary && h("div", { className: "studio-card" },
      h("h3", null, "Suggested Focus Plan"),
      h("div", { className: "studio-answer" }, summary)
    ),
    data && h("div", { className: "studio-grid-3" },
      h("div", { className: "studio-stat" }, h("strong", null, data.overdue.length), h("small", null, "Overdue reminders")),
      h("div", { className: "studio-stat" }, h("strong", null, data.tasks.length), h("small", null, "Open tasks")),
      h("div", { className: "studio-stat" }, h("strong", null, data.projects.length), h("small", null, "Active projects")),
      h("div", { className: "studio-stat" }, h("strong", null, data.knowledgeCount || 0), h("small", null, "Knowledge docs")),
      h("div", { className: "studio-stat" }, h("strong", null, data.fileIndex?.count || 0), h("small", null, "Indexed files")),
      h("div", { className: "studio-stat" }, h("strong", null, data.forecast?.data?.current ? `${Math.round(data.forecast.data.current.temperature_2m)}°` : "—"), h("small", null, data.forecast?.place?.name || "Weather not set"))
    ),
    data?.suggestions?.length > 0 && h("div", { className: "studio-card" },
      h("h3", null, "Proactive highlights"),
      h("div", { className: "studio-chips" }, data.suggestions.map((s, i) => h("span", { key: i, className: "studio-badge ok" }, s)))
    ),
    data && h("div", { className: "studio-grid-2" },
      h("div", { className: "studio-card" },
        h("h3", null, "Upcoming Reminders & Tasks"),
        data.reminders.length === 0 && data.tasks.length === 0
          ? h("div", { className: "studio-empty" }, "All clear! No pending tasks or reminders.")
          : h("div", { className: "studio-list" },
              [...data.reminders, ...data.tasks.filter((t) => !t.due)].slice(0, 8).map((item) =>
                h("div", { key: item.id, className: "studio-item" },
                  h("div", { className: "studio-item__body" },
                    h("strong", null, item.text),
                    h("small", null, item.due ? new Date(item.due).toLocaleString() : item.kind)
                  ),
                  item.due && item.due < Date.now() && h("span", { className: "studio-badge warn" }, "Overdue")
                )
              )
            )
      ),
      h("div", { className: "studio-card" },
        h("h3", null, "Unfinished Projects & Quick Jumps"),
        data.projects.length === 0
          ? h("div", { className: "studio-empty" }, "Save a Project in Memory to track it here.")
          : h("div", { className: "studio-list" },
              data.projects.map((p) => h("div", { key: p.id, className: "studio-item" },
                h("div", { className: "studio-item__body" }, h("strong", null, p.text.split("\n")[0]), h("small", null, p.text.split("\n")[1] || "Active project"))
              ))
            ),
        h("div", { className: "studio-chips" },
          h("button", { type: "button", className: "studio-chip", onClick: () => onNavigate("Files") }, "Search files"),
          h("button", { type: "button", className: "studio-chip", onClick: () => onNavigate("Knowledge") }, "Open Knowledge"),
          h("button", { type: "button", className: "studio-chip", onClick: () => onNavigate("Routines") }, "Run routine"),
          h("button", { type: "button", className: "studio-chip", onClick: () => onNavigate("Meeting") }, "Meeting notes")
        )
      )
    )
  );
}

export function MeetingPanel({ ht, call, notify, config, onSaveTask }) {
  const h = ht.createElement;
  const [consent, setConsent] = ht.useState(false);
  const [recording, setRecording] = ht.useState(false);
  const [title, setTitle] = ht.useState("Team meeting");
  const [segments, setSegments] = ht.useState([]);
  const [summary, setSummary] = ht.useState("");
  const [busy, setBusy] = ht.useState(false);
  const [statusMsg, setStatusMsg] = ht.useState("Audio stays in memory for local Whisper transcription and is never written to disk.");
  const recRef = ht.useRef({ stream: null, ctx: null, proc: null, timer: null, buf: [], active: false });

  function encode16k(floatBuf, srcRate) {
    const ratio = srcRate / 16000;
    const len = Math.max(1, Math.round(floatBuf.length / ratio));
    const pcm = new Int16Array(len);
    for (let i = 0; i < len; i++) {
      const idx = Math.min(floatBuf.length - 1, Math.floor(i * ratio));
      pcm[i] = Math.max(-32768, Math.min(32767, Math.round(floatBuf[idx] * 32767)));
    }
    const bytes = new Uint8Array(pcm.buffer);
    let bin = "";
    for (let i = 0; i < bytes.length; i += 0x8000) {
      bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    }
    return btoa(bin);
  }

  async function flushChunk() {
    const r = recRef.current;
    if (!r.buf.length || !r.ctx) return;
    const total = r.buf.reduce((a, b) => a + b.length, 0);
    if (total < r.ctx.sampleRate * 1.2) return;
    const merged = new Float32Array(total);
    let off = 0;
    for (const chunk of r.buf) { merged.set(chunk, off); off += chunk.length; }
    r.buf = [];
    try {
      const res = await call("stt", {
        data: encode16k(merged, r.ctx.sampleRate),
        language: config.sttLang || "auto",
        sttModel: config.sttModel || "small",
        meta: true,
      });
      const text = (typeof res === "string" ? res : res?.text || "").trim();
      if (text) {
        setSegments((prev) => [...prev, { id: crypto.randomUUID(), at: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" }), text }]);
      }
    } catch (e) {
      setStatusMsg(e.message || "Transcription chunk skipped.");
    }
  }

  async function stopRecording() {
    const r = recRef.current;
    r.active = false;
    clearInterval(r.timer);
    await flushChunk();
    try { r.proc?.disconnect(); } catch {}
    try { r.stream?.getTracks().forEach((t) => t.stop()); } catch {}
    try { await r.ctx?.close(); } catch {}
    recRef.current = { stream: null, ctx: null, proc: null, timer: null, buf: [], active: false };
    call("device", { name: "microphone", on: false }).catch(() => {});
    setRecording(false);
    setStatusMsg("Recording stopped. Microphone released.");
  }

  async function startRecording() {
    if (!consent) {
      notify("Confirm participant consent before starting recording.");
      return;
    }
    try {
      await call("device", { name: "microphone", on: true });
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
      const ctx = new AudioContext();
      const src = ctx.createMediaStreamSource(stream);
      const proc = ctx.createScriptProcessor(4096, 1, 1);
      const mute = ctx.createGain(); mute.gain.value = 0;
      const state = { stream, ctx, proc, timer: null, buf: [], active: true };
      proc.onaudioprocess = (ev) => {
        if (!state.active) return;
        state.buf.push(Float32Array.from(ev.inputBuffer.getChannelData(0)));
      };
      src.connect(proc); proc.connect(mute); mute.connect(ctx.destination);
      state.timer = setInterval(() => { if (state.active) flushChunk(); }, 6500);
      recRef.current = state;
      setRecording(true);
      setStatusMsg("Listening locally with Whisper… (Mic active)");
    } catch (e) {
      call("device", { name: "microphone", on: false }).catch(() => {});
      notify(e.message || "Could not access microphone.");
    }
  }

  async function generateNotes() {
    const transcript = segments.map((s) => `[${s.at}] ${s.text}`).join("\n");
    if (!transcript.trim()) {
      notify("Record or paste transcript lines first.");
      return;
    }
    setBusy(true);
    try {
      const reply = await call("chat", {
        model: config.model || "qwen2.5vl:3b",
        text: `Summarize this meeting transcript into three sections:\n1. Summary\n2. Key Decisions\n3. Action Items (bullet list)\n\nTitle: ${title}\nTranscript:\n${transcript.slice(0, 6000)}`,
      });
      setSummary(typeof reply === "string" ? reply : "");
    } catch (e) {
      notify(e.message || "Summary failed.");
    } finally {
      setBusy(false);
    }
  }

  async function saveActionItems() {
    if (!summary) return;
    const lines = summary.split("\n").filter((l) => /^[-*•]\s+/.test(l.trim())).slice(0, 6);
    for (const line of lines) {
      await onSaveTask(line.trim().replace(/^[-*•]\s+/, ""));
    }
    notify(`Saved ${lines.length} items to Tasks in Memory.`);
  }

  async function exportMarkdown() {
    const md = `# ${title}\n\n## Summary & Action Items\n${summary || "(not generated)"}\n\n## Transcript\n${segments.map((s) => `- **${s.at}** ${s.text}`).join("\n")}\n`;
    await call("copy", { text: md });
    notify("Copied meeting notes Markdown to clipboard.");
  }

  ht.useEffect(() => () => { if (recRef.current.active) stopRecording(); }, []);

  return h("section", { className: "studio-page" },
    h("div", { className: "studio-head" },
      h("div", null,
        h("h1", null, "Meeting Assistant"),
        h("p", null, "Local Whisper transcription, summary & action items — consent-first. Captures microphone input (no loopback driver bundled).")
      ),
      h("div", { className: "studio-head-actions" },
        recording && h("span", { className: "studio-badge danger" }, h("i", { className: "studio-rec-dot" }), "MIC RECORDING"),
        h("span", { className: "studio-badge local" }, "In-Memory Audio")
      )
    ),
    h("div", { className: "studio-card" },
      h("div", { className: "studio-row" },
        h("input", { type: "text", value: title, placeholder: "Meeting title", onChange: (e) => setTitle(e.target.value) }),
        recording
          ? h("button", { type: "button", className: "primary", onClick: stopRecording }, "Stop recording")
          : h("button", { type: "button", className: "primary", disabled: !consent, onClick: startRecording }, "Start recording"),
        h("button", { type: "button", className: "soft", onClick: () => setSegments((p) => [...p, { id: crypto.randomUUID(), at: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }), text: "" }]) }, "+ Add line")
      ),
      h("label", { className: "studio-consent-box" },
        h("input", { type: "checkbox", checked: consent, onChange: (e) => setConsent(e.target.checked), style: { marginTop: 3 } }),
        h("span", null, "I confirm all participants have consented to local transcription. Raw audio stays in RAM and is discarded after each Whisper chunk.")
      ),
      h("small", { style: { color: "var(--muted)" } }, statusMsg)
    ),
    h("div", { className: "studio-card" },
      h("div", { className: "studio-head" },
        h("h3", null, `Transcript (${segments.length} segments)`),
        h("div", { className: "studio-row" },
          h("button", { type: "button", className: "primary", disabled: busy, onClick: generateNotes }, busy ? "Generating…" : "Generate summary & actions"),
          h("button", { type: "button", className: "soft", onClick: exportMarkdown }, "Copy Markdown")
        )
      ),
      segments.length === 0
        ? h("div", { className: "studio-empty" }, "Start recording after confirming consent, or add transcript lines manually to summarize.")
        : h("div", { className: "studio-transcript" },
            segments.map((seg) =>
              h("div", { key: seg.id, className: "studio-segment" },
                h("time", null, seg.at),
                h("input", {
                  type: "text",
                  value: seg.text,
                  onChange: (e) => setSegments((prev) => prev.map((x) => x.id === seg.id ? { ...x, text: e.target.value } : x)),
                }),
                h("button", { type: "button", className: "soft", onClick: () => setSegments((prev) => prev.filter((x) => x.id !== seg.id)) }, "✕")
              )
            )
          )
    ),
    summary && h("div", { className: "studio-card" },
      h("div", { className: "studio-head" },
        h("h3", null, "Summary, Decisions & Action Items"),
        h("button", { type: "button", className: "soft", onClick: saveActionItems }, "Save bullets to Tasks")
      ),
      h("div", { className: "studio-answer" }, summary)
    )
  );
}

export function AccessLogView({ ht, call, notify }) {
  const h = ht.createElement;
  const [rows, setRows] = ht.useState([]);
  const [cat, setCat] = ht.useState("all");

  async function load(c = cat) {
    try {
      const list = await call("accessLog", { category: c === "all" ? "" : c, limit: 200 });
      setRows(Array.isArray(list) ? list : []);
    } catch {}
  }

  ht.useEffect(() => { load(cat); }, [cat]);

  return h("div", { className: "studio-card", style: { marginTop: 16 } },
    h("div", { className: "studio-head" },
      h("div", null,
        h("h3", null, "Privacy & Access Log"),
        h("small", { style: { color: "var(--muted)" } }, "Audit trail of what Kai accessed: screen, mic, camera, files, Knowledge, apps, and outbound cloud calls.")
      ),
      h("div", { className: "studio-row" },
        h("button", { type: "button", className: "soft", onClick: () => load(cat) }, "Refresh"),
        h("button", { type: "button", className: "soft", onClick: async () => { await call("accessLogClear"); setRows([]); notify("Access log cleared."); } }, "Clear")
      )
    ),
    h("div", { className: "studio-chips" },
      ["all", "screen", "mic", "camera", "cloud", "file", "knowledge", "app", "clipboard", "routine", "offline"].map((c) =>
        h("button", { key: c, type: "button", className: "studio-chip" + (cat === c ? " active" : ""), onClick: () => setCat(c) }, c)
      )
    ),
    rows.length === 0
      ? h("div", { className: "studio-empty" }, "No recorded events in this category yet.")
      : h("div", { className: "studio-list" },
          rows.slice(0, 80).map((r) =>
            h("div", { key: r.id, className: "studio-item" },
              h("div", { className: "studio-item__body" },
                h("strong", null, `${r.category.toUpperCase()} · ${r.target}`),
                h("small", null, `${r.detail} · ${new Date(r.at).toLocaleString()}`)
              ),
              h("div", { className: "studio-item__acts" },
                r.redacted > 0 && h("span", { className: "studio-badge warn" }, `${r.redacted} redacted`),
                h("span", { className: "studio-badge " + (r.local ? "local" : "cloud") }, r.local ? "Local" : "Cloud")
              )
            )
          )
        )
  );
}

export function TrustCenterExtras({ ht, call, notify, config, setConfig, apps = [], shortcuts = {} }) {
  const h = ht.createElement;
  const [sample, setSample] = ht.useState("");
  const [preview, setPreview] = ht.useState(null);

  const appPerms = config.appPermissions || {};
  const setAppPerm = (name, mode) => setConfig({ appPermissions: { ...appPerms, [name]: mode } });

  async function testRedact() {
    const res = await call("redactPreview", { text: sample });
    setPreview(res);
  }

  return h("div", { className: "studio-trust-section" },
    h("h3", null, "Trust & Security Center"),
    h("div", { className: "studio-item" },
      h("div", { className: "studio-item__body" },
        h("strong", null, "Complete offline mode"),
        h("small", null, "Master kill-switch: immediately stops browser, weather, news, and all cloud AI requests. Local AI and files keep working.")
      ),
      h("input", {
        type: "checkbox",
        "aria-label": "Complete offline mode",
        checked: config.offlineMode === true,
        onChange: (e) => setConfig({ offlineMode: e.target.checked }),
      })
    ),
    h("div", { className: "studio-item" },
      h("div", { className: "studio-item__body" },
        h("strong", null, "Automatic sensitive-information redaction"),
        h("small", null, "Strips API keys, JWTs, passwords, Luhn payment cards, SSNs, and Aadhaar numbers before outbound cloud prompts.")
      ),
      h("input", {
        type: "checkbox",
        "aria-label": "Automatic sensitive-information redaction",
        checked: config.redactSensitive !== false,
        onChange: (e) => setConfig({ redactSensitive: e.target.checked }),
      })
    ),
    h("div", { className: "studio-item" },
      h("div", { className: "studio-item__body" },
        h("strong", null, "Also redact email addresses & phone numbers"),
        h("small", null, "Optional extra protection for cloud prompts. Off by default so email rewriting still works.")
      ),
      h("input", {
        type: "checkbox",
        checked: config.redactContacts === true,
        onChange: (e) => setConfig({ redactContacts: e.target.checked }),
      })
    ),
    h("div", { className: "studio-item" },
      h("div", { className: "studio-item__body" },
        h("strong", null, "Share Knowledge sources with cloud AI"),
        h("small", null, "Off by default. When off, Personal Knowledge Q&A runs locally only.")
      ),
      h("input", {
        type: "checkbox",
        checked: config.cloudKnowledge === true,
        onChange: (e) => setConfig({ cloudKnowledge: e.target.checked }),
      })
    ),
    h("div", { className: "studio-row" },
      h("input", { type: "text", value: sample, placeholder: "Test redaction with a fake key like sk-abc123456789012345678…", onChange: (e) => setSample(e.target.value) }),
      h("button", { type: "button", className: "soft", onClick: testRedact }, "Test redaction")
    ),
    preview && h("small", { style: { color: "var(--muted)" } }, `Redacted ${preview.count} item(s): ${preview.text}`),

    h("h3", { style: { marginTop: 6 } }, "Per-application permissions"),
    h("div", { className: "studio-perm-grid" },
      apps.map((name) =>
        h("div", { key: name, className: "studio-perm-row" },
          h("span", null, name),
          h("select", { value: appPerms[name] || "allow", onChange: (e) => setAppPerm(name, e.target.value) },
            h("option", { value: "allow" }, "Allow"),
            h("option", { value: "ask" }, "Ask"),
            h("option", { value: "deny" }, "Deny")
          )
        )
      )
    ),

    h("h3", { style: { marginTop: 6 } }, "Global shortcuts"),
    h("div", { className: "studio-chips" },
      Object.entries(shortcuts || {}).map(([name, info]) =>
        h("span", { key: name, className: "studio-badge " + (info?.registered ? "ok" : "warn") },
          `${name}: ${info?.accel || "off"} (${info?.registered ? "active" : "conflict"})`
        )
      )
    ),
    shortcuts?.spotlight && !shortcuts.spotlight.registered && h("div", { className: "studio-row" },
      h("small", { style: { color: "var(--muted)" } }, "Spotlight hotkey conflict? Switch quickly:"),
      h("button", { type: "button", className: "soft", onClick: () => setConfig({ spotlightShortcut: "Ctrl+Alt+Space" }) }, "Use Ctrl+Alt+Space"),
      h("button", { type: "button", className: "soft", onClick: () => setConfig({ spotlightShortcut: "Alt+K" }) }, "Use Alt+K")
    ),
    h("div", { className: "studio-row" },
      h("button", { type: "button", className: "soft", onClick: () => call("killSensors").then(() => notify("All active sensors stopped.")) }, "Stop all active sensors")
    )
  );
}

export function PersonalityExtras({ ht, call, notify, config, setConfig }) {
  const h = ht.createElement;
  const activePreset = config.personality || "calm";

  return h("div", { className: "studio-trust-section" },
    h("h3", null, "Companion Personality & Modes"),
    h("div", { className: "studio-preset-grid" },
      PERSONALITY_PRESETS.map((p) =>
        h("button", {
          key: p.id,
          type: "button",
          className: "studio-preset" + (activePreset === p.id ? " active" : ""),
          onClick: () => {
            setConfig({
              personality: p.id,
              tone: p.tone,
              responseLength: p.responseLength,
              languageMode: p.languageMode,
              voiceId: p.voiceId,
              voiceSpeed: p.speed,
            });
            notify(`Applied ${p.name} personality.`);
          },
        }, h("strong", null, p.name), h("small", null, p.desc))
      )
    ),
    h("div", { className: "studio-grid-3" },
      h("div", { className: "studio-field" },
        h("label", null, "Response length"),
        h("select", { value: config.responseLength || "balanced", onChange: (e) => setConfig({ responseLength: e.target.value }) },
          h("option", { value: "brief" }, "Brief"),
          h("option", { value: "balanced" }, "Balanced"),
          h("option", { value: "detailed" }, "Detailed")
        )
      ),
      h("div", { className: "studio-field" },
        h("label", null, "Language style"),
        h("select", { value: config.languageMode || "auto", onChange: (e) => setConfig({ languageMode: e.target.value }) },
          h("option", { value: "auto" }, "Auto (match me)"),
          h("option", { value: "en" }, "English"),
          h("option", { value: "hinglish" }, "Hinglish"),
          h("option", { value: "hi" }, "Hindi")
        )
      ),
      h("div", { className: "studio-field" },
        h("label", null, "Custom wake word"),
        h("input", { type: "text", maxLength: 20, placeholder: "Kai", value: config.wakeWord || "Kai", onChange: (e) => setConfig({ wakeWord: e.target.value }) })
      )
    ),
    h("div", { className: "studio-item" },
      h("div", { className: "studio-item__body" },
        h("strong", null, "Continuous voice conversation (Local AI only)"),
        h("small", null, "Re-arms listening automatically after Kai finishes speaking so you can ask follow-ups hands-free. Cloud mode always pauses for transcript review.")
      ),
      h("input", { type: "checkbox", checked: config.continuousVoice === true, onChange: (e) => setConfig({ continuousVoice: e.target.checked }) })
    ),
    h("div", { className: "studio-item" },
      h("div", { className: "studio-item__body" },
        h("strong", null, "Proactive suggestions"),
        h("small", null, "Show gentle local reminders in Briefing (overdue tasks, unfinished projects). Off by default.")
      ),
      h("input", { type: "checkbox", checked: config.proactive === true, onChange: (e) => setConfig({ proactive: e.target.checked }) })
    ),
    h("div", { className: "studio-row" },
      h("button", { type: "button", className: "soft", onClick: () => call("orbToggle").then((on) => notify(on ? "Floating Orb enabled." : "Floating Orb hidden.")) }, "Toggle floating Orb"),
      h("button", { type: "button", className: "soft", onClick: () => call("spotlightShow") }, "Open Spotlight (Alt+Space)"),
      h("button", {
        type: "button", className: "soft",
        onClick: async () => {
          const res = await call("checkUpdateManifest");
          if (!res?.canceled) notify(`Verified ${res.validHashes}/${res.fileCount} SHA-256 hashes. ${res.note}`);
        },
      }, "Verify update manifest")
    )
  );
}

export function OnboardingModal({ ht, call, notify, hardware, modelStatus, onPull, onVerify, onComplete, config, setConfig }) {
  const h = ht.createElement;
  const rec = hardware?.recommendedModel || "qwen2.5vl:3b";
  const [step, setStep] = ht.useState(0);
  const [busy, setBusy] = ht.useState(false);

  async function finish(useOrb = false) {
    await setConfig({ onboarded: true, model: config.model || rec, orbEnabled: useOrb });
    if (useOrb) call("orbShow").catch(() => {});
    onComplete?.();
  }

  return h("div", { className: "overlay" },
    h("section", { className: "dialog wide", role: "dialog", "aria-modal": "true", "aria-label": "Welcome to Kai 1.5" },
      h("div", { className: "heading" },
        h("h2", null, "Welcome to Kai — Ready in 60 seconds"),
        h("button", { type: "button", className: "soft", onClick: () => finish(false) }, "Skip")
      ),
      h("div", { className: "studio-onboard-steps" },
        ["1. Hardware & AI", "2. Modes & Privacy", "3. First quick win"].map((label, idx) =>
          h("button", { key: label, type: "button", className: "studio-chip" + (step === idx ? " active" : ""), onClick: () => setStep(idx) }, label)
        )
      ),
      step === 0 && h("div", { className: "studio-onboard-box" },
        h("strong", null, hardware?.installNote || "Detecting your PC specs…"),
        h("div", { className: "studio-grid-3" },
          h("div", { className: "studio-stat" }, h("strong", null, `${hardware?.ramGB || "—"} GB`), h("small", null, "System RAM")),
          h("div", { className: "studio-stat" }, h("strong", null, `${hardware?.cpuCores || "—"}`), h("small", null, "CPU Threads")),
          h("div", { className: "studio-stat" }, h("strong", null, hardware?.vram ? `${hardware.vram} GB` : "CPU"), h("small", null, hardware?.gpu || "Graphics"))
        ),
        h("div", { className: "studio-row" },
          h("span", { className: "studio-badge local" }, `Recommended: ${rec}`),
          h("span", { className: "studio-badge " + (modelStatus?.installed ? "ok" : "warn") }, modelStatus?.installed ? "Model ready!" : modelStatus?.online ? "Ollama running" : "Ollama offline")
        ),
        h("div", { className: "studio-row" },
          h("button", {
            type: "button", className: "soft", disabled: busy,
            onClick: async () => {
              setBusy(true);
              try {
                await call("ollama");
                await new Promise((r) => setTimeout(r, 1500));
                await onVerify?.();
              } finally { setBusy(false); }
            },
          }, modelStatus?.online ? "Re-check Ollama" : "Start / Install Ollama"),
          !modelStatus?.installed && modelStatus?.online && h("button", {
            type: "button", className: "primary",
            onClick: () => { setConfig({ model: rec }); onPull?.(rec); },
          }, `Download ${rec}`),
          h("button", { type: "button", className: "primary", onClick: () => setStep(1) }, "Next →")
        ),
        h("small", { style: { color: "var(--muted)" } }, "No API key required. Calculator, file search, notes, timers, Knowledge indexing, and routines work right now even before a model downloads.")
      ),
      step === 1 && h("div", { className: "studio-onboard-box" },
        h("strong", null, "Three ways to use Kai — all private by default"),
        h("div", { className: "studio-list" },
          h("div", { className: "studio-item" }, h("div", { className: "studio-item__body" }, h("strong", null, "Spotlight (Alt + Space)"), h("small", null, "Lightweight floating bar over any app for quick asks, screen QA, text selection, and file search."))),
          h("div", { className: "studio-item" }, h("div", { className: "studio-item__body" }, h("strong", null, "Floating Orb"), h("small", null, "Compact animated companion you can drag anywhere on your desktop."))),
          h("div", { className: "studio-item" }, h("div", { className: "studio-item__body" }, h("strong", null, "Trust & Privacy"), h("small", null, "Complete Offline Mode, automatic secret redaction, per-app permissions, and visible sensor badges.")))
        ),
        h("div", { className: "studio-row" },
          h("button", { type: "button", className: "soft", onClick: () => setStep(0) }, "← Back"),
          h("button", { type: "button", className: "primary", onClick: () => setStep(2) }, "Next →")
        )
      ),
      step === 2 && h("div", { className: "studio-onboard-box" },
        h("strong", null, "You’re all set — try one right away!"),
        h("p", { style: { margin: 0, fontSize: 13, color: "var(--ink-dim)" } }, "Press Alt + Space anytime for Spotlight, Alt + Shift + Space to ask about your screen, or Alt + Shift + S for selected text AI."),
        h("div", { className: "studio-row" },
          h("button", { type: "button", className: "primary", onClick: () => finish(true) }, "Start with Orb + Workspace"),
          h("button", { type: "button", className: "soft", onClick: () => finish(false) }, "Start Workspace only")
        )
      )
    )
  );
}
