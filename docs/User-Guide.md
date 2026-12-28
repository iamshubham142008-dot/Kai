# Kai 1.7.0 for Windows

> **Kai — Your personal AI, right on your desktop.**
> Ask about your screen. Find your files. Automate your work. Keep your data private.

## What's New in 1.6 (Spotlight) & 1.7 (Knowledge)

### 1.6 — Spotlight 2.0
- **Keyboard-first global command bar (`Alt + Space`)**: `↑`/`↓` navigate, `Tab` cycles modes, `Ctrl+1..4` jumps to Command / Screen / Text AI / Files, `↑` on empty input recalls your last query, `Esc` stops streaming or hides Spotlight. Quick conflict fallbacks (`Ctrl+Alt+Space`, `Alt+K`) appear automatically in Settings → Privacy.
- **Unified live search palette**: live instant math preview plus real-time results across approved apps, routines, Knowledge excerpts, semantic files, and saved memories.
- **Window picker + drag-to-crop screen understanding**: pick a specific open window or full display, drag a box over an error/equation/snippet to zoom before asking, and continue in a multi-turn follow-up thread.
- **Selected-text AI 2.0 (`Alt + Shift + S`)**: auto-classifies `Error / Log`, `Code`, `Email`, `Long text`, highlights the smartest chip, shows PII redaction badges, **Compare diff** side-by-side, and **Replace selection** (confirmation-gated, restores clipboard!).

### 1.7 — Knowledge 2.0 & Semantic File Search
- **Hybrid Local Semantic Search (`100% offline`)**: blends BM25 + Porter-style stemming + curated student/dev/everyday concept synonyms + character 3-gram similarity (typos/abbreviations/Hinglish), plus automatic detection of optional local Ollama embedding models (`nomic-embed-text`, `mxbai-embed-large`, `all-minilm`, `bge-m3`).
- **Document Intelligence**: DOCX tables, PPTX speaker notes, XLSX sheet names, PDF ligature cleanup, auto-summary, key topics, word count, reading time, **Notebooks/Collections**, incremental **Sync changed**, persistent per-notebook chat, **clickable `[1]` citation previews**, **Compare docs**, **interactive Flip-Card Flashcards**, and **Export `.md`**.
- **Semantic File Search 2.0**: PDF/DOCX/PPTX/XLSX inside-text snippets with incremental caching, size filters (`> 5 mb`, `large`, `empty`), `"N weeks ago"`, match-reason pills (`Filename` / `Content` / `Semantic` / `Date` / `Size`), **Quick File Preview** drawer, and read-only **Duplicate Finder**.

## What's New in 1.5.0

### Three Bloom Modes
- **Spotlight (`Alt + Space`)** — Lightweight floating command bar over any app for instant math/conversions, natural-language file search, Ask my screen, AI text selection, routines, and quick chat.
- **Floating Orb** — Compact draggable animated companion with live `Resting`, `Listening`, `Thinking`, `Speaking`, `Offline`, and sensor indicator states. Click for Spotlight, right-click for quick menu.
- **Workspace** — Full Bloom desktop app with **Home**, **Knowledge**, **Files**, **Routines**, **Briefing**, **Meeting**, **Memory**, **Projects**, **Browser**, and **Activity**.

### Top Capabilities
1. **Ask my screen (`Alt + Shift + Space`)** — Captures the display under your cursor, shows a visible capture badge and preview thumbnail, and explains errors, code, or study questions locally (or via cloud with separate provider-named consent).
2. **Universal File Search & Safe Organizer** — Natural-language queries (`"pdf in Downloads"`, `"yesterday"`, `"last Tuesday"`, `"python scripts"`), local encrypted index over approved folders, plus **Preview & Undo** Downloads organization.
3. **Personal Knowledge** — Index PDFs, DOCX, PPTX, XLSX, Markdown, TXT, and code folders (pure-Python, encrypted locally). Chat with cited `[1] Title · Page X` excerpts and run 1-click **Revision notes**, **Mock test**, **Study schedule**, **Summarize**, and **Code review**. Scanned PDFs are flagged `Needs OCR`.
4. **AI Text Selection (`Alt + Shift + S`)** — Non-destructive clipboard snapshot/restore reads highlighted text from any app for **Rewrite**, **Explain**, **Translate EN↔HI**, **Summarize**, **Review code**, or **Explain error**.
5. **Smart Routines** — Starter templates (`Student Study Mode`, `Developer Morning Setup`, `Morning Briefing`, `Organize Downloads (Preview)`, `Focus Reset`) plus a visual routine builder with 11 safe step types (no arbitrary shell execution).
6. **Daily Briefing** — Tasks, overdue/upcoming reminders, unfinished projects, weather, proactive local highlights, and AI summary.
7. **Meeting Assistant** — Consent-gated local Whisper live transcription (in-memory audio, never saved to disk), editable segments, Summary/Decisions/Action Items, Save to Tasks, and Markdown export.
8. **Personality & Continuous Voice** — 5 presets (`Calm Mentor`, `Crisp Pro`, `Friendly Buddy`, `Hinglish Dost`, `Study Coach`), tone/length/language mode (`Auto`, `English`, `Hinglish`, `Hindi`), custom wake word, and optional hands-free **Continuous Voice** (local AI only — cloud dictation always pauses for manual send).
9. **60-Second Onboarding** — Auto-detects RAM, CPU threads, disk, and GPU/VRAM, recommends the best local Ollama model, and lets you start immediately without an API key.

### Trust & Privacy Center
- **Complete Offline Mode** — Master kill-switch blocking outbound browser, weather, news, and cloud AI requests immediately.
- **Automatic Sensitive-Info Redaction** — Strips API keys (`sk-`, `nvapi-`, `AIza`, `ghp_`, etc.), JWTs, passwords, Luhn payment cards, SSNs, and Aadhaar numbers before cloud sends (optional email/phone toggle).
- **Privacy & Access Log** — Encrypted audit trail in **Activity** covering screen, mic, camera, clipboard, files, Knowledge, apps, routines, offline toggles, and cloud calls with redaction counts.
- **Per-Application Permissions** — Set each approved Windows app to **Allow**, **Ask**, or **Deny**.
- **Active Sensor Indicators** — Visible Mic / Camera / Screen badges across Workspace, Spotlight, and Orb with 1-click **Stop all active sensors**.
- **Global Shortcut Conflict Detection** — View live registration status for `Alt+Space`, `Alt+Shift+Space`, `Alt+Shift+S`, and `Ctrl+Shift+Space` inside Settings → Privacy.

### Honest Scope Notes
- **Cross-device mobile sync** requires an external relay server and mobile client and is deferred to a future release (encrypted JSON Memory Export/Import is available today).
- **Signed auto-updates & Authenticode `.exe` installer** require your own code-signing certificate and update feed URL. Use `build-installer.ps1` to package a standalone Windows x64 ZIP and **Settings → Voice → Verify update manifest** to check update SHA-256 manifests locally.
- **Scanned image-only PDFs** require OCR before text extraction.
- **Meeting Assistant** captures microphone input (no OS system-audio loopback driver is bundled).

## Upgrade from 1.0.0–1.4.1
1. Quit Kai from its tray menu (**Quit Kai**).
2. Extract `Kai-1.5.0-Update.zip`.
3. Run `.\Install-Kai.ps1` in PowerShell.
4. Launch Kai from your desktop shortcut. To undo, quit Kai and restore the `app-backup-<id>` folder in `%LOCALAPPDATA%\Programs\Kai\resources`.
