# Kai 2.5 for Windows

## Workspace appearance

Open **Settings → Appearance** to choose Ember, Midnight, Aurora or Frost. The palette is saved on this PC. Drag the orb to tilt it, scroll to zoom and double-click to reset. The orb responds to microphone and playback levels. Use the still animation setting or Windows reduced motion for a static view.

## Daily briefing

Turn on **Daily briefing** in Settings to see a briefing once per local day while the workspace is open. It uses your current open tasks and reminders. Dismiss it or choose **Open briefing** for the full view. The setting is off by default.

## Office exports

Open **Office** to create a document, spreadsheet or presentation. Edit the title and content, or ask Kai to generate a draft, then review it and save it as `.docx`, `.xlsx` or `.pptx`. For spreadsheets, enter comma-separated rows; quote cells containing commas. For presentations, separate slides with a line containing `---`, and put each slide title on its first line.

## Research

Use **Research** to search your local files and Knowledge library. Review the results and any material selected for a cloud handoff before sending it; cloud access remains subject to your existing settings and permissions.

## Recording routines and queuing goals

In **Routines**, record a routine and review its steps before using it. In **Kai Live**, add goals to the queue to work through them in order. Continue to review and approve requested actions and window access as Kai runs; use Pause or Take over whenever needed.

## Conversation and memory

In **Settings → Voice**, enable continuous conversation to ask follow-up questions with Local AI. Start a session with the microphone. Use the microphone again to interrupt a spoken reply. Cloud transcripts stay in the composer for review by default. Enable cloud voice auto-send only if you want recognized speech sent to your selected cloud provider automatically.

In **Settings → AI models**, choose **Automatic** for local routing. Kai uses installed Qwen2.5-VL 3B and 7B models according to the task and available hardware. Selecting a specific model keeps it pinned.

With saved context enabled, local chat can use active preferences and relevant project notes. Review or delete them in **Memory**.

## Try Kai Live

1. Enable **Screen capture** and **Screen task control** in **Settings → Privacy**. Select **Kai Live** in the sidebar and connect an open window.
2. Enter an instruction and run it. A vision model is required for goal planning. Cloud models request permission to share each screenshot along with the instruction and available control labels. The manual controls work without a model.
3. Review the proposed action and the marker in the preview. Approve the action to continue. If the target changes before input, Kai can inspect it again and propose a fresh action.
4. Choose **Pause** to interrupt a goal. Edit the instruction and choose **Resume** to plan from the latest window state. **Ctrl+Alt+P** also pauses when Windows makes the shortcut available.
5. For a second app, choose **Switch window**, select the next window and approve it. Review any suggested text in the instruction box before resuming. Kai works in one approved window at a time. A declined switch ends the session.
6. Press **Escape** or choose **Take over** to end the session. Completed edits stay in the target application. Pausing during a native Windows operation can end the session.

The step timeline records the current action, elapsed time and outcome. The floating notch keeps progress, Pause and Stop within reach when another window is in front. A click-through cursor highlights action targets. You can turn off the notch and cursor in Kai Live.

The window context panel shows keyboard focus, the number of accessible controls and the latest change. A verified result means Kai checked the target state. A visible change alone can require another observation. If verification fails, review the window before continuing. Confirm every action is the default. In Smart confirm mode, Kai can retry one eligible text-field replacement once if the field remained unchanged.

## Voice steering

Enable the microphone under **Settings → Privacy** and install a Whisper model under **Settings → Voice**. Connect a window, turn on voice steering and say “pause the task”, “resume” or “stop”. Speak a replacement instruction to put it in the editor for review. Wait for Listening before speaking again. Recognition runs locally after a short silence. Use Escape for immediate takeover.

A goal stops after eight actions or if Kai detects no change. A visible change can be as small as a blinking cursor, so check the result. The session expires after five minutes without an action. Some applications restrict screen capture or expose few accessible controls.

## What's New in 1.8.0
- **Built-in Offline OCR for Scanned PDFs** — Automatically runs Windows 10/11 WinRT `PdfDocument` + `OcrEngine` ([ocr.ps1](../app/backend/kai/ocr.ps1)) on image-only PDFs with zero third-party downloads. OCR'd pages are indexed as `OCR Indexed` and searchable via hybrid semantic search. (Additional languages can be enabled via Windows Settings → Time & language → Language & region.)
- **Meeting System Audio Loopback** — Meeting Assistant now captures **Microphone only**, **Windows System Audio (Zoom / Teams / Meet / Browser)**, or **Mic + System Audio (Mixed)** via Electron 44 WASAPI loopback (`getDisplayMedia` with video track dropped immediately so no screen pixels are recorded).
- **Phone & Cross-Device Companion Sync (LAN PWA + Encrypted Bundles)** — Opt-in **Sync** view starts a local Wi-Fi server with a 6-digit rate-limited pairing code and an installable mobile PWA (syncs Notes, Tasks, Reminders, Briefing, and recent conversations with zero cloud server). Also supports AES-256-GCM passphrase-encrypted `.kaisync` offline bundles. Automatically stops in **Offline Mode**.
- **Ed25519 Signed Auto-Updater & Release Signing** — **Settings → General → Updates & Signed Verification** checks GitHub Releases, verifies **SHA-256 + Ed25519 detached signatures** (`SHA256SUMS.sig`), stages, backs up `resources\app`, swaps atomically, and relaunches. `sign-release.py` manages Ed25519 keypairs & signing; `build-installer.ps1` supports `-CertPath` / `-PfxPassword` Authenticode signing via `signtool.exe`.
- **End-to-End Routine Automation** — `search_files`, `organize_downloads_preview`, and `run_briefing` now execute inside their target views, await completion, and report actual results (file count, dry-run move count, or live AI briefing summary status).
- **Full Long-Meeting Summaries (Map-Reduce)** — Meeting Assistant chunks transcripts of any length with line overlap (`chunkTranscript`), summarizes every part, hierarchically consolidates large meetings, and outputs one deduplicated Summary / Key Decisions / Action Items report with full character coverage shown.
- **Knowledge Chat Follow-Up Memory** — Personal Knowledge passes bounded conversation history to both local Ollama and cloud providers (with automatic PII redaction) and expands short follow-ups (e.g. `"explain the second point"`) using prior context and citations.
- **Automatic Knowledge Folder Updates** — Folders added to Knowledge are persisted as **Watched folders** in encrypted SQLite; **Sync changed** and throttled auto-sync on open discover newly dropped files automatically.
- **Dynamic Windows App Discovery** — Discovers installed Windows apps safely from Start Menu `.lnk` shortcuts and Registry `App Paths` beyond the 11 built-in apps (excludes uninstallers/updaters/shell interpreters). Newly discovered apps default to **Ask** in Per-application permissions.
- **Current-Location Weather** — Optional **Use my location** button in Weather queries Windows WinRT `Geolocator` first, with a consent-gated `ipwho.is` approximate IP fallback if Windows Location Services are disabled.
- **Two-Stage Low-CPU Wake-Word Detection** — Combines a JS DSP voice-band/ZCR/duration gate with Windows built-in `System.Speech` constrained phrase grammar (`wake_win.ps1`) so Whisper runs only when the wake word matches with trailing speech or falls back cleanly.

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
- **Public CA Authenticode trust (zero-SmartScreen download warning)** requires purchasing an EV/OV code-signing certificate from a trusted CA and passing `-CertPath` to `build-installer.ps1`; self-signed certificates or Ed25519 alone verify updater integrity inside Kai but do not silence Windows SmartScreen for brand-new `.exe` downloads.
- **Internet-wide remote sync (outside home Wi-Fi)** uses encrypted `.kaisync` bundle transfer; live LAN Phone Sync runs over your local Wi-Fi with zero third-party cloud relay.
- **Non-English OCR** requires the corresponding Windows OCR language pack installed in Windows Settings.

## Upgrade from 1.0.0–2.2.0
1. Quit Kai from its tray menu (**Quit Kai**).
2. Extract the locally built `Kai-2.5.0-Update.zip`.
3. Run `.\Install-Kai.ps1` in PowerShell.
4. Launch Kai from your desktop shortcut. To undo, quit Kai and restore the `app-backup-<id>` folder in `%LOCALAPPDATA%\Programs\Kai\resources`.
