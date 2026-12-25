# Kai

**A Windows desktop companion for local AI, notes, reminders and voice.** Ask a question using Ollama on your PC or connect your own cloud provider. The built-in calculator, conversions, notes and timers work without an AI model.

[Download for Windows x64](https://github.com/iamshubham142008-dot/Kai/releases/download/v1.2.0/Kai-1.2.0-Windows-x64.zip) · [Release notes](https://github.com/iamshubham142008-dot/Kai/releases/tag/v1.2.0) · [Watch the walkthrough](media/walkthrough.mp4) · [User guide](docs/User-Guide.md)

![Kai in dark mode with the interactive companion, message box and quick actions](media/home.png)

## Install on a new PC

Use Windows 10 or 11, 64-bit. The download includes the app and its Python and Electron runtimes. Allow 3 GB of free space for downloading and extracting the app, plus several GB if you add a local model. The package is unsigned.

1. Download the **Windows x64** ZIP from the release and extract it.
2. Open the extracted folder and run **Install.ps1** in PowerShell.
3. Open **Kai** using the desktop shortcut. Start with `24 * 7` to check the app before connecting a model.

You can also run the following commands in PowerShell. They download version 1.2.0, check its SHA-256 digest, extract to a new folder and run the installer.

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

**Already using Kai 1.0.x or 1.1.0?** Quit Kai from the tray. Download the [smaller update](https://github.com/iamshubham142008-dot/Kai/releases/download/v1.2.0/Kai-1.2.0-Update.zip), extract it and run `Install-Kai.ps1`. It keeps the previous app files for recovery. If General already shows 1.2.0, you are current.

## Built-in browser, task planner & speed updates

- **Built-in browser** — websites, searches, YouTube, and Spotify open right inside Kai's split-view sandboxed Chromium browser (`persist:kai-browser`), with Back/Forward/Reload/Home, address & search bar, Google / Edge (Bing) default engine switcher, Expand, external-browser handoff, and Hide (audio keeps playing when hidden or switching tabs).
- **Goal-based task runner** — requests like `open yt and play any weeknd song` run via the 0 ms fast-path planner and show a live goal checklist card right in chat; multi-step web or screen requests (e.g. `open wikipedia and search for Mars and summarize it`, `/do ...`) use the compact JSON planner (`task: true`) with **Stop** and **`Esc`** abort controls.
- **Optional external screen control** — **Settings → Privacy → Screen task control** (off by default) enables confirmed Windows click/type/key steps for tasks outside the built-in browser. Password fields, CAPTCHAs, and checkout/delete clicks stay protected.
- **Faster local AI & bug fixes** — increased Ollama `keep_alive` (`10m` / `15m`), added 15 s status caching and strict JSON planning schemas for `qwen2.5vl:3b`, added a 1-click **Switch to 3B** tip on <20 GB RAM systems without NVIDIA VRAM, fixed cloud email `draft` mode, text-only model image pre-checks, hand-tracking timeout cleanup, reminder backoff, TTS cleanup/chunking, command parser bugs, and added a React Error Boundary.

## Ask Kai to open sites or draft an email

- **Open YouTube in Chrome** — type `open youtube on google chrome`. Review the destination and allow the launch. Try `search YouTube for watercolor tutorials` or `open Gmail in Edge` too.
- **Draft mail** — type `open Gmail and write an email to alex@example.com asking for a project update`. Click **Write with Kai**, edit the result, check the review box and click **Open Gmail**. For exact wording, use `email alex@example.com saying See you tomorrow!`. You send the message inside Gmail.
- **Find music** — type `play morning jazz on Spotify`. Choose the result and press Play in Spotify. Kai opens search results and leaves track selection and playback to you.

Use **Commands** to see shortcuts. Browser actions ask for web access and, for a named browser, permission to launch apps. No screen access is required. Review dictated actions before submitting. Gmail compose links include draft contents and can remain in your browser history.

![Kai drafting an email with local Qwen on a clean demo profile](media/gmail-draft.png)

## Choose how to chat

**Local AI** · Install [Ollama for Windows](https://ollama.com/download/windows), then run the command below. In Kai, open **Settings → AI models → Local**, choose the same model and click **Test reply**. The smaller model uses less memory.

```powershell
ollama pull qwen2.5vl:3b
```

**Cloud AI** · In **Settings → AI models → Cloud**, choose OpenAI, Google Gemini, Anthropic Claude, DeepSeek, xAI Grok, Mistral or Groq. Enter your own API key, select **Load models / test key**, choose an available model and click **Save & activate**. Provider charges may apply. Switch back with **Local → Use local**.

| Local reply using Qwen | Cloud configuration |
| --- | --- |
| ![A local answer to a geography question](media/local-chat.png) | ![Provider selection and blank key field](media/cloud.png) |

## Try it

| Goal | What to do |
| --- | --- |
| Save an idea | Type `/note Plan a weekend walk`, then open Memory or type `recall walk`. |
| Set a timer | Click **Set timer** or send `/timer 5m`. Keep Kai running for alerts. |
| Get a reminder | Send `/reminder 20m Stretch`. |
| Convert units | Send `10 km to mi`. |
| Talk to Kai | In Voice, download the optional voice pack. Allow the microphone in Privacy and press **Ctrl + Shift + Space**. |
| Ask about an image | Paste or drop an image, review it and send it to an image-capable model. |
| Customize the app | Open **Customize** to change the theme, accent, text size, motion and side panel. |

| [Watch how to save a note](media/notes.mp4) | [Watch how to change themes](media/themes.mp4) |
| --- | --- |
| ![A saved note in Memory](media/memory.png) | ![Appearance controls](media/appearance.png) |

The silent walkthrough uses a clean demo profile. It shows a note, a calculation, appearance changes and the cloud settings screen. The local chat screenshot shows a real Qwen reply. No live cloud account is shown.

## Privacy and troubleshooting

Windows protects saved API keys for the current user. Cloud chat sends the prompt and up to three previous successful text exchanges for that model and provider. Cloud images require separate confirmation. Local pinned memory is optional. Weather uses Open-Meteo. Exported memory JSON is readable by anyone with the file.

If local chat is offline, start Ollama and check that the selected model appears in `ollama list`. For device or worker issues, use **Settings → Diagnostics → Run checks**. See the [complete guide](docs/User-Guide.md) for permissions, controls and recovery.

## Project files

[Build and test instructions](docs/Development.md) · [Third-party notices](Third-Party-Notices.md) · [Renderer licenses](Renderer-Licenses.txt)

The source was recovered from the packaged Windows app. It includes the editable renderer, Electron integration, Python worker and tests. The release ZIP is the easiest way to get the matching runtime. The 1.2.0 checks covered 41 JavaScript tests, 9 Python tests and desktop workflows. Cloud calls used simulated responses. Physical devices and power actions were not fully tested.
