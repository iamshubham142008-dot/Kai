<p align="center">
  <img src="media/kai-2.5-office.png" alt="Kai 2.5 — Local-first Windows desktop AI companion" width="100%" />
</p>

<h1 align="center">Kai 2.5</h1>

<p align="center">
  <strong>A private, local-first Windows AI platform for live window guidance, voice steering, Spotlight search, Knowledge 2.0, meetings, sync, and everyday automation.</strong>
</p>

<p align="center">
  <a href="https://github.com/iamshubham142008-dot/Kai/releases/tag/v2.5.0"><img src="https://img.shields.io/badge/release-v2.5.0-d65d25?style=for-the-badge" alt="Release v2.5.0" /></a>
  <img src="https://img.shields.io/badge/platform-Windows%2010%20%7C%2011%20x64-3b2d4a?style=for-the-badge&logo=windows" alt="Windows 10/11 x64" />
  <img src="https://img.shields.io/badge/runtime-Electron%2044%20%2B%20Python-5b456d?style=for-the-badge" alt="Electron 44 + Python" />
  <img src="https://img.shields.io/badge/privacy-offline--first-6d9e9b?style=for-the-badge" alt="Offline-First Privacy" />
  <img src="https://img.shields.io/badge/tests-190%20passing-7bb896?style=for-the-badge" alt="190 automated tests passing" />
</p>

<p align="center">
  <a href="https://github.com/iamshubham142008-dot/Kai/releases/download/v2.5.0/Kai-2.5.0-Update.zip"><strong>Download 2.5.0 Update</strong></a> ·
  <a href="https://github.com/iamshubham142008-dot/Kai/releases/tag/v2.5.0">Release Notes</a> ·
  <a href="https://github.com/iamshubham142008-dot/Kai/releases/download/v1.2.0/Kai-1.2.0-Windows-x64.zip">Full Installer (v1.2.0)</a> ·
  <a href="CHANGELOG.md">Changelog</a> ·
  <a href="docs/User-Guide.md">User Guide</a> ·
  <a href="media/walkthrough.mp4">Walkthrough Video</a>
</p>

---

## What's new in Kai 2.5

- **Office** turns a chat reply or a blank draft into an editable Word document, Excel workbook or PowerPoint presentation. Choose where to save the file.
- **Research** searches Knowledge and indexed files in parallel. Add web results when you choose, keep working in another panel, then open the sourced brief in Office. Review the exact excerpts before asking a cloud model for a second assessment.
- **Routines** records supported Kai actions while you work. Review, edit and name the steps before saving them for reuse.
- **Kai Live** queues up to 12 goals. Review the next goal, approve its target window and confirm actions as you go.
- **Daily briefing** shows open tasks and reminders once per day on Home. Turn it on in Settings → General.

| Research | Recorded routine | Daily briefing |
| --- | --- | --- |
| [![Research](media/kai-2.5-research.png)](media/kai-2.5-research.png) | [![Recorded routine](media/kai-2.5-routines.png)](media/kai-2.5-routines.png) | [![Daily briefing](media/kai-2.5-briefing.png)](media/kai-2.5-briefing.png) |

## More ways to use Kai

| Pillar | What Kai can do |
| --- | --- |
| **Kai Live + Voice Steering** | Connect any single Windows window, watch a live preview with action markers, steer hands-free with local Whisper (*"pause the task"*, *"resume"*, *"stop"*, or new instructions), **Pause/Resume (`Ctrl+Alt+P`)**, **Switch window** with editable handoff context, stale-target recovery, and instant `Escape` takeover. |
| **Bloom 2.0 + Three Modes** | Quieter plum-obsidian surfaces and refined Light mode across **Workspace**, **Spotlight 2.0** (`Alt+Space`), and the draggable **Floating Orb** — plus **Ask my screen** (`Alt+Shift+Space`) with window crop and **Selected-text AI 2.0** (`Alt+Shift+S`). |
| **Knowledge 2.0 & Offline OCR** | Index PDFs (including scanned PDFs via built-in **Windows WinRT OCR**), DOCX tables, PPTX speaker notes, XLSX sheets, Markdown, and code. Hybrid local semantic search (`BM25 + stemming + synonyms + 3-grams` + optional Ollama embeddings), **Watched folders**, citations, flashcards, doc comparison, and `.md` export. |
| **Semantic File Search 2.0** | Natural-language queries (`"pdf in Downloads"`, `"> 5 mb"`, `"last Tuesday"`), inside-document snippets, Quick Preview drawer, read-only Duplicate Finder, and **Preview & Undo** Downloads organizer. |
| **Meeting Assistant & Voice** | **WASAPI System Audio Loopback** (Mic, Zoom/Teams/Meet system audio, or Mixed), in-memory local Whisper transcription, Map-Reduce long-meeting summaries, 8 downloadable Piper neural voices with DSP EQ, and **2-stage low-CPU wake-word detection** (`System.Speech`). |
| **Phone Sync & Smart Routines** | Opt-in **LAN Mobile PWA Sync** (6-digit rate-limited pairing, zero cloud server) + AES-256-GCM `.kaisync` offline bundles, visual **Smart Routines** builder (11 safe step types), and **Dynamic Windows App Discovery**. |
| **Trust Center & Signed Updates** | Master **Offline Mode** kill-switch, automatic secret/PII redaction before cloud sends, encrypted Access Log, per-app **Allow / Ask / Deny**, live sensor indicators with **Stop all**, and **Ed25519 + SHA-256** auto-updater verification. |

---

## Architecture at a Glance

```mermaid
flowchart LR
    subgraph UI["Bloom 2.0 Modes"]
        WS["Workspace + Kai Live"]
        SP["Spotlight 2.0 (Alt+Space)"]
        ORB["Floating Orb"]
    end

    subgraph CORE["Electron 44 Main Process"]
        LIVE["live-session.cjs<br/>Consent · Pause · Switch"]
        TRUST["Trust Center<br/>Redaction · Policy · Audit"]
        SYNC["LAN PWA & .kaisync<br/>AES-256-GCM"]
        UPD["Signed Updater<br/>SHA-256 + Ed25519"]
        BRW["Built-in Browser<br/>& Smart Routines"]
    end

    subgraph LOCAL["Local Python & WinRT Engine"]
        KB["Knowledge 2.0 & Files<br/>Hybrid Semantic + SQLite"]
        WIN["Windows Native<br/>UI Automation · WinRT OCR<br/>System.Speech · Geolocator"]
        VOICE["Whisper STT + Piper TTS<br/>& WASAPI Loopback"]
    end

    subgraph AI["Bring Your Own AI"]
        OL["Local Ollama<br/>(No API key needed)"]
        CL["8 Cloud Providers<br/>(Opt-in · PII-redacted)"]
    end

    UI --> CORE
    CORE --> LOCAL
    TRUST --> OL
    TRUST --> CL
```

---

## Showcase

### Kai Live & Bloom 2.0 (`v2.0.0-preview.1`)

![Kai 2.0 Preview 1 — Kai Live interface showing live window preview, concentric action marker, Switch window, Pause/Resume, Take over, Voice Steering editor, Current step, and Activity timeline](media/kai-live-2.0.png)

### Bloom Workspace, Light Mode, Vitals & Chat

| Dark Mode (Velvet Plum) | Light Mode (Pearl Bloom) |
| --- | --- |
| ![Kai Dark Mode home dashboard](media/home.png) | ![Kai Light Mode home dashboard](media/light.png) |

| System Vitals & Quick Access | Live Chat & Markdown Reply |
| --- | --- |
| ![System Vitals and Quick Access popover](media/vitals.png) | ![Kai chat view with markdown and code block](media/chat.png) |

| Voice Input (Multilingual Whisper) | Voice Output Studio (8 Piper Voices + EQ) | App Logo |
| --- | --- | --- |
| ![Kai multilingual voice input settings](media/voice-input.png) | ![Kai voice output studio with presets and EQ sliders](media/voice-output.png) | ![Kai Velvet Plum Bloom lotus app icon](media/app-logo.png) |

| [Walkthrough clip](media/walkthrough.mp4) | [Themes & accents clip](media/themes.mp4) | [Projects & Memory clip](media/notes.mp4) |
| --- | --- | --- |
| Home → Vitals → Memory → Chat → Cloud settings | Live switching across 5 accents + Light/Dark | Create project → Save → Knowledge → Activity |

---

## Quick Start & Install

### Option A — Upgrade an existing Kai install (`1.0.0` – `2.2.0`)

Quit Kai from its tray menu (**Quit Kai**), then run this in PowerShell to download `Kai-2.5.0-Update.zip`, verify its SHA-256 digest, install safely with an automatic backup, and clean up:

```powershell
$ErrorActionPreference = 'Stop'
$dir = Join-Path $env:TEMP ("Kai-Update-" + [Guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $dir | Out-Null
$zip = Join-Path $dir 'Kai-2.5.0-Update.zip'
Invoke-WebRequest 'https://github.com/iamshubham142008-dot/Kai/releases/download/v2.5.0/Kai-2.5.0-Update.zip' -OutFile $zip
if ((Get-FileHash -LiteralPath $zip -Algorithm SHA256).Hash -ne 'D46ADED4A62E2B0ABD65DAFB2D57D2570F9E8FECA3E3DEE093E85750EFCF3CCF') { throw 'Download checksum mismatch' }
Expand-Archive -LiteralPath $zip -DestinationPath $dir
powershell.exe -NoProfile -ExecutionPolicy Bypass -File (Join-Path $dir 'Install-Kai.ps1')
Remove-Item -LiteralPath $dir -Recurse -Force
```

> To roll back, quit Kai and restore the `app-backup-<id>` folder inside `%LOCALAPPDATA%\Programs\Kai\resources`.

### Option B — Fresh install on a new Windows 10/11 (64-bit) PC

The full bundle includes Kai plus its embedded Python and Electron runtimes (~3 GB free space recommended, plus space if you add a local Ollama model):

```powershell
$ErrorActionPreference = 'Stop'
$dir = Join-Path $env:TEMP ("Kai-" + [guid]::NewGuid())
New-Item -ItemType Directory -Path $dir | Out-Null
$zip = Join-Path $dir 'Kai.zip'
Invoke-WebRequest 'https://github.com/iamshubham142008-dot/Kai/releases/download/v1.2.0/Kai-1.2.0-Windows-x64.zip' -OutFile $zip
if ((Get-FileHash $zip -Algorithm SHA256).Hash -ne 'aa181eeb3eaa704ac119e149dcbbc3354e381471c42517be38591985d9c0e860') { throw 'Download checksum mismatch' }
Expand-Archive -LiteralPath $zip -DestinationPath $dir
powershell.exe -NoProfile -ExecutionPolicy Bypass -File (Join-Path $dir 'Install.ps1')
```

Then run **Option A** above to jump straight to **`2.5.0`**.

---

## Try Kai 2.5

| Feature | How to Try It |
| --- | --- |
| **Kai Live + Voice Steering** | Enable **Screen capture**, **Screen task control** (and **Microphone** for voice) in **Settings → Privacy**. Open **Kai Live** in the sidebar, select a window, run a goal, use **Pause / `Ctrl+Alt+P`**, **Switch window**, or speak *"pause the task"*, *"resume"*, *"stop"*. Press **Escape** anytime to take over. |
| **Spotlight 2.0** | Press **`Alt + Space`** anywhere for instant math, conversions, apps, routines, Knowledge excerpts, and semantic file search. |
| **Ask My Screen** | Press **`Alt + Shift + Space`**, pick a window or drag-crop a region, and ask about an error, code snippet, or diagram. |
| **Selected-Text AI 2.0** | Highlight text in any app and press **`Alt + Shift + S`** to explain, rewrite, translate EN↔HI, compare diffs, or replace safely. |
| **Knowledge 2.0 + OCR** | Add PDF/DOCX/PPTX/XLSX/code folders in **Knowledge** (scanned PDFs auto-OCR on Windows 10/11). Chat with clickable `[1]` citations, create Flashcards, or export `.md`. |
| **Phone Sync (LAN PWA)** | Open **Sync**, start the local Wi-Fi server, and pair your phone with the 6-digit code — or export an AES-256-GCM `.kaisync` bundle. |
| **Offline Utilities (0 ms)** | Try `24 * 7`, `10 km to miles`, `20% tip on 50`, `what time is it in Tokyo?`, `/note Plan a weekend walk`, `/timer 5m`, or `/reminder 20m Stretch`. |

---

## Choose Your AI Engine

**Local AI (Free & Private)** — Install [Ollama for Windows](https://ollama.com/download/windows), pull a vision-capable model (Kai’s 60-second onboarding recommends the right model for your RAM/GPU), and select it in **Settings → AI models → Local**:

```powershell
ollama pull qwen2.5vl:3b
```

**Cloud AI (Bring Your Own Key)** — In **Settings → AI models → Cloud**, connect OpenAI, Google Gemini, Anthropic Claude, DeepSeek, xAI Grok, Mistral, Groq, or **NVIDIA NIM** (`nvapi-...`). API keys are encrypted by Windows DPAPI for your user account, sensitive secrets/PII are automatically redacted before sends, and cloud images/screenshots always require separate per-request approval.

| Local Qwen reply (prior capture) | Cloud configuration (NVIDIA NIM) | Gmail draft composer |
| --- | --- | --- |
| ![A local answer using Qwen](media/local-chat.png) | ![NVIDIA NIM cloud settings](media/cloud.png) | ![Kai Gmail draft modal](media/gmail-draft.png) |

---

## Release Timeline (`v1.1.0` → `v2.5.0`)

| Version | Headline |
| --- | --- |
| **`2.5.0`** | Office exports, background research, recorded routines, queued goals and daily briefings |
| **`2.2.0`** | Four palettes, an audio-reactive orb, live progress controls and a step timeline |
| **`2.1.0`** | Ember, hands-free voice, action verification, local routing, and memory |
| **`2.0.0-preview.1`** | **Kai Live Voice Steering, Pause/Resume (`Ctrl+Alt+P`), Window Switching, stale-target recovery, read-only guardrail & Bloom 2.0 UI** |
| **`1.9.0`** | Kai Live single-window vision & Windows UI Automation control |
| **`1.8.0`** | Built-in WinRT OCR, WASAPI Meeting Loopback, LAN Phone Sync PWA + `.kaisync`, Ed25519 Signed Auto-Updater, Map-Reduce summaries, Watched folders & Wake-word v2 |
| **`1.7.0` (incl. `1.6`)** | Spotlight 2.0, Selected-text AI 2.0, Knowledge 2.0 with Hybrid Local Semantic Search & Semantic File Search 2.0 |
| **`1.5.0`** | Three Bloom modes (Spotlight, Orb, Workspace), Ask my screen, Universal File Search, Knowledge, Routines, Meeting Assistant & Trust Center |
| **`1.4.0`** | Everyday skills, English + Hinglish command fluency, multi-site parallel routing & layout polish |
| **`1.3.0` – `1.3.6`** | Velvet Plum Bloom redesign, Multilingual Whisper STT, Voice Output Studio (8 Piper voices + DSP), 3-layer memory, DAG parallel tasks, Brave default browser & NVIDIA NIM |
| **`1.1.0` – `1.2.0`** | Core desktop companion, Ollama local AI, encrypted notes/reminders, browser-aware commands, Spotify search & Gmail drafts |

Full details in [CHANGELOG.md](CHANGELOG.md).

---

## Privacy, Security & Honest Scope

- **Encrypted local storage** — Notes, chat history, Knowledge index, watched folders, and the Privacy & Access Log stay inside encrypted local SQLite (`kai.sqlite`). API keys are protected by Windows user-scoped encryption.
- **Zero-trust cloud guards** — Master **Offline Mode** kill-switch, automatic redaction of API keys (`sk-`, `nvapi-`, `AIza`, `ghp_`, etc.), JWTs, passwords, Luhn payment cards, SSNs, and Aadhaar numbers, plus separate consent for every screenshot/image sent to cloud models.
- **Honest scope notes**:
  - **Code signing**: Update archives and the bundled `v1.2.0` installer are currently unsigned; silencing Windows SmartScreen for brand-new `.exe` downloads requires a CA-issued EV/OV Authenticode certificate passed to `docs/build-installer.ps1 -CertPath`.
  - **Kai Live limits**: Operates in one approved window at a time; goals stop after 8 actions, on unchanged window state, or after 5 minutes of inactivity. Some apps restrict screen capture or expose few accessible controls.
  - **Remote sync**: Live Phone Sync operates over local Wi-Fi (no cloud relay); outside your LAN, use encrypted `.kaisync` bundles.
  - **Non-English OCR**: Install the matching Windows OCR language pack in Windows Settings.

---

## Verification & Development

Kai 2.5 checks cover Office file compatibility, research cancellation and sharing controls, voice follow-ups, recorded routines, daily briefings and the Kai Live queue.

See [docs/Development.md](docs/Development.md) · [docs/User-Guide.md](docs/User-Guide.md) · [Third-Party-Notices.md](Third-Party-Notices.md) · [Renderer-Licenses.txt](Renderer-Licenses.txt).
