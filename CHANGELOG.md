# Changelog

All notable changes to **Kai for Windows** are documented in this file.

## [2.5.0]

- Opt in to a daily briefing shown once per local day while the workspace is open, with open tasks and reminders and a link to the full briefing.
- Create editable drafts and export documents, spreadsheets and presentations as DOCX, XLSX and PPTX.
- Search local files and the Knowledge library in Research, and review material for a cloud handoff.
- Record routines and queue Kai Live goals, with action and window approvals remaining in place.
- Update package guidance for upgrades through Kai 2.2.0.

## [2.2.0]

- Choose Ember, Midnight, Aurora or Frost in Appearance. The animated orb responds to voice input and playback, with reduced-motion support.
- Follow each Kai Live action in a timeline with elapsed time, verification and review states.
- Pause a running plan from the floating notch. The cursor highlights the selected target without intercepting clicks.

## [2.1.0]

- Animated Ember workspace with a glowing core and reactive voice waveforms.
- Local hands-free voice with follow-ups and playback interruption. Cloud voice auto-send is opt-in.
- Kai Live shows keyboard focus, available controls, and recent changes. It verifies supported control states before proceeding.
- Automatic routing chooses between installed Qwen2.5-VL models. Local chat can recall saved preferences and relevant project notes.

## [2.0.0-preview.1] — 2026-12-29

**Major Preview Release** — First preview of the Kai 2.0 platform. Together with releases `1.5.0`–`1.9.0` (committed to `main` since the last published GitHub release `v1.4.0`), this milestone spans **73 source, test, and doc files** and **~15,000+ lines added**.

### Added
- **Voice Steering for Kai Live (`app/dist/assets/live-voice.js`)** — Hands-free local Whisper voice control while guiding a window. Say *"pause the task"*, *"resume"*, *"stop"*, or speak a replacement instruction directly into the editable instruction box for review before resuming. Includes adaptive noise-floor speech detection, serialized microphone sensor activation/release, device fallback, and automatic cancellation on hide, stop, or sensor revocation.
- **Pause, Editable Resume & Global Pause Shortcut (`Ctrl+Alt+P`)** — Interrupt running goals with **Pause** or `Ctrl+Alt+P` (when Windows makes the shortcut available), edit the instruction, and **Resume** from a fresh observation of the latest window state. Pausing aborts pending approvals and queued actions immediately.
- **Cross-Window Handoff & Switching (`liveSwitch`)** — Plan multi-app workflows while keeping strict one-window-at-a-time consent. Kai proposes `handoff` context for the next window; users click **Switch window**, approve the target window, review editable context, and resume. Declining a switch ends the session cleanly.
- **Automatic Stale-Target Recovery (`LIVE_STALE_TARGET`)** — When a UI control moves, changes, or becomes disabled before execution, Kai re-observes the window once and proposes a fresh action rather than blindly clicking stale coordinates.
- **Read-Only Guardrail in Live Planner** — Explicit read-only prompts (`read-only`, `no actions needed`, `do not click/type/change`, `just read/describe/inspect`) reject any proposed input actions before they reach the window controller.
- **Bloom 2.0 Design Refresh (`app/dist/assets/bloom-2.css`)** — Calmer plum-obsidian surfaces (`#19131f` → `#251a29`), quieter borders, crisp rounded navigation, elevated **Kai Live** sidebar launcher, refined Light mode contrast, softer aurora glow, and cleaner writing/knowledge/images cards.
- **Preview-Aware Semver Comparison (`app/electron/updater.cjs`)** — `compareVersions` now ranks `-preview.N` numerically and ensures stable `2.0.0` cleanly supersedes `2.0.0-preview.1` while `2.0.0-preview.1` supersedes `1.9.0`.
- **New Automated Tests (`tests/live-voice.test.mjs`, expanded `live-session.test.cjs` & `live-planner.test.mjs`)** — Covers speech/silence gating, activation race cancellation, late transcript discard, sensor revocation, pause/resume, handoff context isolation, stale-target recovery, preview semver ordering, and read-only safety blocking.

### Changed
- Redesigned **Kai Live** layout and styling (`app/dist/assets/kai-live.css`, `app/dist/assets/kai-live.js`) with Selected Window header bar, inline `Switch window` / `Pause` / `Resume` / `Take over` controls, dedicated `Instruction` editor with mic toggle, `Current step` review card, and timestamped `Activity` feed.
- Updated `Install-Kai.ps1` to accept upgrading from `1.0.0` through `1.9.0` to `2.0.0-preview.1`.
- Updated `docs/build-installer.ps1`, `docs/package-update.py`, and `docs/sign-release.py` references for `2.0.0-preview.1`.

### Honest Preview Notes
- Single approved window at a time; goals stop after 8 actions, on unchanged screen state, or after 5 minutes of inactivity.
- Cloud vision planning prompts for per-screenshot permission (including instruction and visible control labels). Manual controls work without a model.
- Package is unsigned (SmartScreen warning on fresh downloads requires a CA-issued EV/OV Authenticode certificate passed to `build-installer.ps1 -CertPath`).

---

## [1.9.0] — 2026-12-29

### Added
- **Kai Live (Single-Window Vision & UI Automation Control)** — Added `app/backend/kai/live.ps1`, `app/electron/live-session.cjs`, `app/dist/assets/kai-live.js`, `app/dist/assets/kai-live.css`, and `app/dist/assets/live-planner.js`.
- Live window picker, per-window capture consent, interactive preview click marker, Windows UI Automation control actions (`invoke`, `setValue`, `scroll`), keyboard navigation (`Tab`, `Enter`, `Space`, arrows, etc.), manual controls without an AI model, multi-step vision goal runner (up to 8 actions), per-action confirmation, and immediate `Escape` takeover.
- Full session/planner unit test coverage (`app/tests/live-session.test.cjs`, `tests/live-planner.test.mjs`).

---

## [1.8.0] — 2026-12-29

### Added
- **Built-in Offline OCR for Scanned PDFs (`app/backend/kai/ocr.ps1`)** — Automatic Windows 10/11 WinRT `PdfDocument` + `OcrEngine` extraction for image-only PDFs with zero third-party downloads.
- **Meeting System Audio Loopback** — Captures **Microphone only**, **Windows System Audio (Zoom/Teams/Meet/Browser)**, or **Mic + System Audio (Mixed)** via Electron 44 WASAPI loopback (video track dropped immediately).
- **Phone & Cross-Device Companion Sync (`app/electron/sync.cjs`)** — Opt-in local Wi-Fi server with 6-digit rate-limited pairing code and installable mobile PWA (Notes, Tasks, Reminders, Briefing, recent conversations), plus AES-256-GCM passphrase-encrypted `.kaisync` offline bundles. Auto-stops in Offline Mode.
- **Ed25519 Signed Auto-Updater & Release Signing (`app/electron/updater.cjs`, `docs/sign-release.py`)** — Checks GitHub Releases, verifies SHA-256 + Ed25519 detached signatures (`SHA256SUMS.sig`), stages, backs up `resources\app`, swaps atomically, and relaunches. `build-installer.ps1` adds `-CertPath` / `-PfxPassword` Authenticode signing via `signtool.exe`.
- **End-to-End Routine Automation** — `search_files`, `organize_downloads_preview`, and `run_briefing` run inside target views, await completion, and report actual results.
- **Long-Meeting Map-Reduce Summaries** — Overlapping chunking (`chunkTranscript`) and hierarchical consolidation into a deduplicated Summary / Key Decisions / Action Items report.
- **Knowledge Chat Follow-Up Memory & Watched Folders** — Bounded history with PII redaction for follow-ups, plus persistent **Watched folders** in encrypted SQLite with `Sync changed` and throttled auto-sync.
- **Dynamic Windows App Discovery (`app/electron/apps.cjs`)** — Safe discovery via Start Menu `.lnk` shortcuts and Registry `App Paths` (new apps default to **Ask**).
- **Current-Location Weather (`app/backend/kai/location.ps1`)** — Windows WinRT `Geolocator` first with consent-gated `ipwho.is` fallback.
- **Two-Stage Low-CPU Wake-Word Detection (`app/backend/kai/wake.py`, `wake_win.ps1`)** — JS DSP gate paired with Windows `System.Speech` constrained phrase grammar.

---

## [1.7.0] — 2026-12-28

*Includes both **1.6 — Spotlight 2.0** and **1.7 — Knowledge 2.0 & Semantic File Search**.*

### Added (1.6 — Spotlight 2.0)
- Keyboard-first global command bar (`Alt + Space`) with `↑`/`↓` navigation, `Tab` mode cycling, `Ctrl+1..4` mode jumps, empty-input recall, and conflict fallbacks (`Ctrl+Alt+Space`, `Alt+K`).
- Unified live search palette across math, apps, routines, Knowledge excerpts, semantic files, and saved memories.
- Window picker + drag-to-crop screen understanding with multi-turn follow-up thread.
- Selected-text AI 2.0 (`Alt + Shift + S`) with auto-classification (`Error / Log`, `Code`, `Email`, `Long text`), smart chip highlight, PII redaction badges, side-by-side **Compare diff**, and confirmation-gated **Replace selection** with clipboard restore.

### Added (1.7 — Knowledge 2.0 & Semantic File Search)
- **Hybrid Local Semantic Search (`app/backend/kai/semantic.py`)** — 100% offline blend of BM25 + Porter-style stemming + curated student/dev/everyday concept synonyms + character 3-gram similarity, plus auto-detection of optional local Ollama embeddings (`nomic-embed-text`, `mxbai-embed-large`, `all-minilm`, `bge-m3`).
- **Document Intelligence** — DOCX tables, PPTX speaker notes, XLSX sheet names, PDF ligature cleanup, auto-summary, key topics, word count, reading time, **Notebooks/Collections**, incremental **Sync changed**, persistent per-notebook chat, clickable `[1]` citation previews, **Compare docs**, interactive **Flip-Card Flashcards**, and **Export `.md`**.
- **Semantic File Search 2.0** — Inside-text snippets across PDF/DOCX/PPTX/XLSX with incremental caching, size filters (`> 5 mb`, `large`, `empty`), relative dates (`"N weeks ago"`), match-reason pills, **Quick File Preview** drawer, and read-only **Duplicate Finder**.

---

## [1.5.0] — 2026-12-28

### Added
- **Three Bloom Modes** — **Spotlight** (`Alt + Space`), draggable animated **Floating Orb** (`orb.html`/`orb.cjs`), and full **Workspace** (`Home`, `Knowledge`, `Files`, `Routines`, `Briefing`, `Meeting`, `Memory`, `Projects`, `Browser`, `Activity`).
- **Ask my screen (`Alt + Shift + Space`)** — Display capture under cursor with visible badge, preview thumbnail, and separate cloud consent.
- **Universal File Search & Safe Organizer (`app/backend/kai/files.py`)** — Natural-language file search over encrypted local index plus **Preview & Undo** Downloads organizer.
- **Personal Knowledge (`app/backend/kai/knowledge.py`)** — Local encrypted indexing of PDF, DOCX, PPTX, XLSX, Markdown, TXT, and code with cited `[1] Title · Page X` chat and 1-click study tools.
- **Smart Routines (`app/electron/routines.cjs`)** — 5 starter templates + visual builder with 11 safe step types (no arbitrary shell execution).
- **Daily Briefing & Meeting Assistant** — Tasks/reminders/projects/weather digest plus consent-gated in-memory local Whisper transcription with editable segments and Markdown export.
- **Personality & Continuous Voice** — 5 presets (`Calm Mentor`, `Crisp Pro`, `Friendly Buddy`, `Hinglish Dost`, `Study Coach`), language modes (`Auto`, `English`, `Hinglish`, `Hindi`), custom wake word, and local-only hands-free Continuous Voice.
- **60-Second Hardware Onboarding** — Auto-detects RAM, CPU threads, disk, and GPU/VRAM to recommend the best local Ollama model.
- **Trust & Privacy Center (`app/electron/redact.cjs`, `policy.cjs`)** — Master **Offline Mode** kill-switch, automatic sensitive-info redaction (API keys, JWTs, passwords, Luhn cards, SSNs, Aadhaar), encrypted Privacy & Access Log, Per-App Permissions (`Allow`/`Ask`/`Deny`), active sensor indicators with **Stop all**, and global shortcut conflict detection.

---

## [1.4.0] — 2026-12-26
- Everyday offline/online assistant skills (world time, dates, weather, currency conversion, dictionary, random/password generator, expanded calculator & unit conversions, clock alarms/reminders, shopping list).
- English + Hinglish command fluency, multi-site verb inheritance with parallel tabs, and intent-router safety guardrails.
- In-app news links, HTTP `429` transient retry, privacy copy updates, CSP `font-src` fix, and layout polish.

## [1.3.6] — 2026-12-26
- Fixed NVIDIA NIM reasoning model empty replies (`nemotron`), live Google/BBC RSS news with follow-up refs, parallel multi-tab reporting, and YouTube playback hardening.

## [1.3.5] — 2026-12-26
- 3-layer encrypted chat memory, context-aware media/YouTube controls (0 ms fast-path), NVIDIA NIM JSON fallback, and DAG parallel task scheduler.

## [1.3.4] — 2026-12-26
- Maintenance and stability release.

## [1.3.3] — 2026-12-26
- Multilingual Whisper voice input (`small`/`base`/`medium`), Voice Output Studio (8 Piper voices + real-time DSP EQ & presets), and Bloom lotus app logo.

## [1.3.2] — 2026-12-26
- Velvet Plum Bloom UI/UX redesign, transparent glass lotus companion, local artwork, Dark/Pearl Light + 5 Accent themes, and media showcase.

## [1.3.1] — 2026-12-25
- Obsidian Optical Studio UI/UX redesign.

## [1.3.0] — 2026-12-25
- Brave default built-in browser, multi-tab & Kai windows, Intent Router, Electron 44 webview fixes, and NVIDIA NIM cloud provider.

## [1.2.0] — 2026-12-25
- Browser-aware commands, Spotify search, and editable Gmail drafts.

## [1.1.0] — 2026-12-25
- Initial public Windows desktop companion release with Ollama local AI, encrypted notes/reminders, calculator, unit conversions, and voice pack support.
