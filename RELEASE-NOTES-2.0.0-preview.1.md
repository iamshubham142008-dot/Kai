<p align="center">
  <img src="https://raw.githubusercontent.com/iamshubham142008-dot/Kai/v2.0.0-preview.1/media/kai-2.0-hero.png" alt="Kai 2.0 Preview 1 — Velvet Plum Bloom desktop AI companion" width="100%" />
</p>

# Kai 2.0 Preview 1 for Windows

**The biggest release in Kai’s history.** Since **`v1.4.0`** (the previous published GitHub release), Kai has evolved from a chat-and-browser desktop assistant into a full **local-first Windows AI platform** — spanning **73 source, test, and documentation files**, **~15,000+ lines added**, and **6 major milestones (`1.5` → `1.6` → `1.7` → `1.8` → `1.9` → `2.0 Preview 1`)**.

> [!IMPORTANT]
> **Preview release (`v2.0.0-preview.1`)**: Kai Live, Voice Steering, and Window Switching are actively tested and ready to try, with honest preview limitations documented below. Upgrading from any installed version **`1.0.0`–`1.9.0`** verifies every file’s SHA-256 checksum and automatically backs up your previous `resources\app` folder for instant rollback.

---

## Kai Live & Voice Steering in Action

<p align="center">
  <img src="https://raw.githubusercontent.com/iamshubham142008-dot/Kai/v2.0.0-preview.1/media/kai-live-2.0.png" alt="Kai 2.0 Preview 1 — Kai Live workspace with window preview, target marker, switch window, pause/resume, voice steering, and step activity feed" width="100%" />
</p>

---

## What Changed: `v1.4.0` → `v2.0.0-preview.1`

| Area | `v1.4.0` (Previous GitHub Release) | `v2.0.0-preview.1` (Today) |
| --- | --- | --- |
| **Desktop Control** | Confirm-per-step basic screen task control | **Kai Live** with live window preview, UI Automation controls, **Voice Steering**, **Pause/Resume (`Ctrl+Alt+P`)**, **Window Switching & Handoff**, stale-target auto-recovery, and read-only guardrails |
| **UI & Modes** | Single Workspace window (Bloom 1.0) | **Bloom 2.0** calmer surfaces + **3 Modes**: Workspace, **Spotlight 2.0** (`Alt+Space`), and draggable **Floating Orb** |
| **Text & Screen AI** | Paste/drop images in chat | **Ask my screen** (`Alt+Shift+Space`) with window picker & drag-to-crop + **Selected-text AI 2.0** (`Alt+Shift+S`) with diff view & clipboard-safe replace |
| **Knowledge & Files** | Encrypted notes only | **Knowledge 2.0** (PDF/DOCX/PPTX/XLSX/MD/code), **100% offline Hybrid Semantic Search**, **Built-in WinRT OCR** for scanned PDFs, Watched folders, Flashcards, Compare Docs, & **Semantic File Search 2.0** + Duplicate Finder |
| **Meetings & Voice** | Dictation & Piper TTS | **Meeting Assistant** with **WASAPI System Audio Loopback**, Map-Reduce long-meeting summaries, and **2-stage low-CPU wake-word detection** (`System.Speech`) |
| **Cross-Device Sync** | None | **LAN Phone Sync (Mobile PWA)** with 6-digit rate-limited pairing + **AES-256-GCM `.kaisync`** encrypted offline bundles |
| **Automation & Discovery** | Built-in browser shortcuts | **Smart Routines** (11 safe step types + visual builder) + **Dynamic Windows App Discovery** (Start Menu `.lnk` + Registry) |
| **Security & Updates** | Manual ZIP updates | **Trust & Privacy Center** (master Offline Mode, secret/PII redaction, encrypted Access Log, per-app Allow/Ask/Deny, sensor badges) + **Ed25519 Signed Auto-Updater** |
| **Automated Tests** | 82 tests | **158 / 158 passing** (122 Node + 36 Python) |

---

## Brand New in `2.0.0-preview.1`

- **Hands-Free Voice Steering (`live-voice.js`)** — Enable the microphone and a local Whisper model, toggle the mic in Kai Live, and say *"pause the task"*, *"resume"*, *"stop"*, or speak a replacement instruction directly into the editable box for review before resuming. Includes adaptive noise-floor gating, serialized sensor release, and immediate cancel on stop/hide/revocation.
- **Pause, Editable Resume & `Ctrl+Alt+P`** — Interrupt any running goal mid-flight (via button or global shortcut when Windows grants it), revise the instruction, and resume cleanly from a fresh observation of the window.
- **Window Switching & Multi-App Handoff (`liveSwitch`)** — Kai works in one approved window at a time. When a task needs a second app, Kai proposes editable handoff context; click **Switch window**, approve the next window, review the text, and continue. Declining ends the session safely.
- **Automatic Stale-Target Recovery (`LIVE_STALE_TARGET`)** — If a control moves, changes, or becomes disabled before input, Kai re-observes the window once and proposes a fresh action.
- **Read-Only Planner Safety** — Requests asking Kai only to read/inspect/describe block any proposed click/type action automatically.
- **Bloom 2.0 Visual Refresh (`bloom-2.css`)** — Quieter plum-obsidian gradients, cleaner spacing, sharper contrast in both Dark and Light modes, elevated **Kai Live** sidebar launcher, and redesigned Live header, step card, and timestamped activity timeline.
- **Preview-Aware Auto-Updater Semver** — Properly orders `-preview.N` tags so stable `2.0.0` seamlessly supersedes `2.0.0-preview.1`.

### Also Included from `1.5.0` – `1.9.0`
- **1.9.0**: Kai Live single-window observation, UI Automation actions, interactive preview marker, and vision goal planner.
- **1.8.0**: Built-in offline Windows WinRT OCR for scanned PDFs, WASAPI meeting system audio loopback, LAN Phone Sync PWA + `.kaisync` encrypted bundles, Ed25519 signed auto-updater (`sign-release.py` + Authenticode hook), end-to-end routine automation, Map-Reduce long-meeting summaries, Knowledge follow-up memory & watched folders, dynamic Windows app discovery, WinRT geolocation weather, and two-stage wake-word detection.
- **1.7.0 / 1.6**: Spotlight 2.0 (`Alt+Space`), window picker + drag-to-crop screen understanding, Selected-text AI 2.0 (`Alt+Shift+S`), Hybrid Local Semantic Search (BM25 + stemming + synonyms + 3-grams + optional Ollama embeddings), Document Intelligence (flashcards, compare docs, citations, export `.md`), and Semantic File Search 2.0 (content snippets, filters, preview drawer, duplicate finder).
- **1.5.0**: Spotlight, Floating Orb, Ask my screen, Universal File Search & Undoable Downloads Organizer, Personal Knowledge, Smart Routines, Daily Briefing, Meeting Assistant, Personality & Continuous Voice, 60-Second Hardware Onboarding, and Trust & Privacy Center.

See [CHANGELOG.md](https://github.com/iamshubham142008-dot/Kai/blob/v2.0.0-preview.1/CHANGELOG.md) for the complete version-by-version history.

---

## Upgrade from `1.0.0` – `1.9.0`

1. Quit Kai from its tray menu (**Quit Kai**).
2. Download **`Kai-2.0.0-preview.1-Update.zip`** and **`SHA256SUMS.txt`** below.
3. Verify the checksum and install with PowerShell:

```powershell
$ErrorActionPreference = 'Stop'
$zip = '.\Kai-2.0.0-preview.1-Update.zip'
$expected = '224429E74225F51512E24130781CF8C3EFCCEEB058C40F1876EFB91BD4824524'
if ((Get-FileHash -LiteralPath $zip -Algorithm SHA256).Hash -ne $expected) { throw 'SHA-256 mismatch!' }
$dir = Join-Path $env:TEMP ("Kai-Update-" + [Guid]::NewGuid().ToString('N'))
Expand-Archive -LiteralPath $zip -DestinationPath $dir
powershell.exe -NoProfile -ExecutionPolicy Bypass -File (Join-Path $dir 'Install-Kai.ps1')
Remove-Item -LiteralPath $dir -Recurse -Force
```

4. Launch **Kai** from your desktop shortcut.

**Rollback**: Quit Kai and restore the `app-backup-<id>` folder inside `%LOCALAPPDATA%\Programs\Kai\resources`.

**New PC?** Install the [full Windows x64 runtime (`v1.2.0`)](https://github.com/iamshubham142008-dot/Kai/releases/download/v1.2.0/Kai-1.2.0-Windows-x64.zip) first, then apply this update.

---

## Assets & Integrity

| File | SHA-256 | Size |
| --- | --- | --- |
| `Kai-2.0.0-preview.1-Update.zip` | `224429E74225F51512E24130781CF8C3EFCCEEB058C40F1876EFB91BD4824524` | 9.12 MB (`9,564,749` bytes) |
| `SHA256SUMS.txt` | Checksum manifest for `Kai-2.0.0-preview.1-Update.zip` | 98 bytes |
| `User-Guide.md` | Quick-start guide for Kai 2.0 Preview 1 | 12.2 KB |

---

## Verification & Honest Preview Limitations

- **Verified automated test suites (`158 / 158` passing)**:
  - `app/tests/*.test.cjs`: **77 / 77** passed
  - `tests/*.test.cjs`: **26 / 26** passed
  - `tests/*.test.mjs`: **19 / 19** passed (including new `live-voice.test.mjs`, `live-planner.test.mjs`, `context.test.mjs`)
  - `app/tests/test_*.py`: **24 / 24** passed
  - `tests/test_*.py`: **9 / 9** passed (Knowledge semantic search, OCR, backend 1.5)
  - `tests/test_gaps_180.py`: **3 / 3** passed (watched folders, wake-word edge cases, offline location guard)
- **Archive integrity**: `SHA256SUMS.txt` and every file inside `manifest.json` verified during packaging and local upgrade installation from `1.9.0` → `2.0.0-preview.1`.
- **Honest scope notes**:
  - **Kai Live limits**: Operates on one approved window at a time; goals stop after **8 actions**, when no visible change is detected (which can be as small as a blinking cursor), or after **5 minutes** of inactivity. Pausing during a native Windows operation can end the session. Some apps restrict screen capture or expose few UI Automation controls.
  - **Code signing**: This preview bundle is unsigned (zero-SmartScreen `.exe` downloads require a CA-issued EV/OV Authenticode certificate passed to `build-installer.ps1 -CertPath`). Ed25519 key signing via `sign-release.py` is available for release pipelines, though no `SHA256SUMS.sig` is bundled for this unsigned preview.
  - **Sync scope**: Live Phone Sync runs over local Wi-Fi with zero cloud relay; remote transfer outside your LAN uses AES-256-GCM `.kaisync` bundles.
  - **Non-English OCR**: Requires installing the corresponding Windows OCR language pack in Windows Settings.
  - **Minor note**: The `User-Guide.md` bundled inside the pre-verified update ZIP references `Kai-1.9.0-Update.zip` in its final upgrade line; the PowerShell instructions above and `Install-Kai.ps1` target `Kai-2.0.0-preview.1-Update.zip`.
