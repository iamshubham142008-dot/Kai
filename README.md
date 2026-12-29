# Kai

**A Windows desktop companion for local AI, notes, reminders and voice.** Ask a question using Ollama on your PC or connect your own cloud provider. The built-in calculator, conversions, notes and timers work without an AI model.

[Download update 1.4.0](https://github.com/iamshubham142008-dot/Kai/releases/download/v1.4.0/Kai-1.4.0-Update.zip) · [Release notes (v1.4.0)](https://github.com/iamshubham142008-dot/Kai/releases/tag/v1.4.0) · [Full installer (v1.2.0)](https://github.com/iamshubham142008-dot/Kai/releases/download/v1.2.0/Kai-1.2.0-Windows-x64.zip) · [Watch the walkthrough](media/walkthrough.mp4) · [User guide](docs/User-Guide.md)

![Kai 1.3.2 Velvet Plum Bloom home screen with the transparent lotus companion, workspace cards, workflow shortcuts, voice waveform and glowing composer](media/home.png)

## Local 1.9.0 version

This checkout contains Kai 1.9.0 and Kai Live for a single Windows window. See the [user guide](docs/User-Guide.md) for controls and limitations. The download links above refer to earlier published releases.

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

**Upgrading to 1.4.0**. Quit Kai from the tray, extract the [update ZIP](https://github.com/iamshubham142008-dot/Kai/releases/download/v1.4.0/Kai-1.4.0-Update.zip), and run `Install-Kai.ps1` in PowerShell. The updater verifies the files and backs up the previous app.

## What’s new in Kai 1.4.0

- **Everyday personal assistant skills (0 ms / offline where possible)** — added world time (`what time is it in Tokyo?`), date countdowns/differences, city weather (`weather in Delhi`), live currency conversion (`100 USD to INR`, with `open.er-api.com` + `frankfurter.app` fallback), dictionary definitions (`define serendipity`), coin flip / dice roll / random number / CSPRNG password generator (`crypto.getRandomValues`), percentage/tip/discount/split/sqrt/exponent (`a^b`)/compound height (`5 ft 10 in to cm`) & unit conversions, clock-time alarms & reminders (`remind me at 6pm`, `tomorrow at 9am`, `alarm for 7:30 am`), shopping list shortcuts, timer cancel, task complete, chat UI theme/settings toggles, clear chat sentinel toast, and casual greetings/thanks.
- **English + Hinglish command fluency & guardrails** — understands casual/Hinglish leads (`yaar`, `bro`, `pls`), media controls (`video 2x kar do`, `is video ko like kar do`, `gaana pause karo`, `awaaz badhao`, `mute kar do`), news (`taza khabar sunao`, `aaj ki 5 news batao`, `"dailys"` typo), browser shortcuts (`youtube khol do`, `ye tab band kar do`, `saare tab band karo`, `clear browser cache`), and everyday time/weather/battery/memory commands. Prioritizes `parseNewsItemRef` before `parseNewsRequest` and guards idioms/non-browser phrases (`no news is good news`, `volume of a cube`, `play chess with me`, `open my mind`) from false routing.
- **News links, transient retry & privacy accuracy** — chat links open directly inside Kai Browser (styled peach underlined links in dark mode, plum in light mode) with relative local news timestamps (`just now`, `49m ago`, `8h ago`); adds 1-shot `1.2s` retry for transient HTTP `429` in `cloud.cjs`; updates privacy copy in Settings → AI models / Privacy to accurately reflect the opt-in `Share saved notes with cloud AI` toggle.
- **Visual, layout & CSP polish** — added `font-src 'self' data:;` in `app/dist/index.html` to eliminate blocked embedded font console errors; widened split chat/browser layout and switched `.kai-browser` to opacity-only `bloomFadeIn` (fixing clipping/wrapping in task cards); fixed Vitals popover z-index & solid background so clicking the toggle closes cleanly with zero bleed-through; widened Commands modal for single-line labels with clean left/right alignment; shortened Whisper dropdown labels in Voice settings to prevent truncation; removed duplicate focus outline inside `.search` input; added top fade polish in compact mode.
- `Install-Kai.ps1` accepts upgrading from `1.0.x` through `1.3.6`.

## What’s new in Kai 1.3.6

- **Fixed NVIDIA NIM `"No answer received"` on reasoning models (`nvidia/nemotron-3.5-super-vl-120b-a12b`)** — passes `chat_template_kwargs: { enable_thinking: false }` in task/router mode, raises output limits (`4096` chat / `1024` task), adds non-streaming JSON fallback, detects `reasoning_content`-only responses and automatically retries with thinking disabled (falling back cleanly if a NIM model rejects `chat_template_kwargs`).
- **Live daily news & follow-up headlines (works even if LLM is offline)** — fetches real RSS headlines from Google News (BBC World fallback) via `news` / `webSearch` backend ops for prompts like `"tell me 10 daily news"`, `"latest AI news"`, `"top 5 headlines"`, saves `newsItems` in encrypted working memory so `"open #3"` / `"summarize the 2nd news"` opens or summarizes that story directly.
- **Parallel multi-tab reporting & context-aware agent planner** — `"search in them and report me"` / `"summarize all open tabs"` reads all open tabs concurrently in parallel (with excerpt fallback if LLM is offline); `runAgentTask` now receives full chat history, working state, and rolling summary; `"open this video in brave"` / `"open externally"` hands off the current tab to a full browser.
- **YouTube playback hardening** — aligns `Sec-CH-UA` headers with the Chrome User-Agent, skips `Mix -` / `start_radio=1` results, evaluates up to 5 video candidates, and fixes the regex escaping inside `inapp-browser.cjs`.
- `Install-Kai.ps1` accepts upgrading from `1.0.x` through `1.3.5`.

## What’s new in Kai 1.3.5

- **3-layer memory & encrypted chat persistence** — persists chat history, rolling summary, and live working state in encrypted `kai.sqlite` (stripping raw image blobs); expands active context to **8 exchanges (16 messages)** at up to **1,200 chars** each (`12 × 1,000` on low-RAM local Ollama); preserves history across model switches; fixes missing `question` metadata in `runAgentTask` playback returns; folds older turns into a deterministic rolling summary; and adds an opt-in **Settings → Privacy → Share saved notes with cloud AI** toggle (`cloudMemory`, off by default) fetching pinned + keyword-matched notes strictly from the main process.
- **Context-aware media & YouTube controls (0 ms fast-path)** — fixes `"play this video in 2x"` so it changes `playbackRate` instead of searching YouTube, splits `"play <song> at 2x"` into `[youtube_play, browser_media:speed]`, and adds speed (`0.25×`–`4×`, `double`, `half`, `normal`, `faster`, `slower`), seek/skip/rewind/restart, volume (active media tab only), captions, loop, previous/next, exit fullscreen, and idempotent YouTube `like`/`dislike`/`unlike`.
- **NVIDIA NIM JSON fallback** — retries task/router requests once without `response_format: { type: "json_object" }` when a model returns HTTP 400/422 (remembering unsupported models for the session) and includes the HTTP status code without leaking upstream error bodies or credentials.
- **Selective parallel task execution (DAG scheduler)** — keeps simple tasks 0 ms / single-call, opens independent multi-tab requests concurrently, and splits complex multi-part requests into a cycle-free dependency graph capped at **3 parallel tasks / 3 cloud LLM calls / 1 local Ollama LLM call**, with a live **Parallel** badge and full Stop/Esc cancellation.
- `Install-Kai.ps1` accepts upgrading from `1.0.x` through `1.3.4`.

## What’s new in Kai 1.3.3

- **Multilingual Voice Input & accuracy fixes** — replaced the English-only `base.en` / `language="en"` / `beam_size=1` pipeline with isolated per-model storage (`voice/stt/<id>/`), verified Hugging Face multilingual Whisper models (`small` recommended / 99 languages, `base`, `medium`, legacy `base.en`), 16 kHz linear resampling for Windows audio drivers, peak audio normalization, `beam_size=5` + `best_of=5`, softer Silero VAD, silence hallucination filtering, 24 language choices (including **Auto-detect**, **Hindi**, and **Hinglish**), **Translate speech to English** mode, and a live **`Test transcript`** button.
- **Voice Output Studio (8 voices + real-time DSP customization)** — added downloadable Piper neural voices (`Lessac`, `Amy`, `Ryan`, `Joe`, `Alba`, `Alan`, `Pratham` Hindi male, `Priyamvada` Hindi female), 6 one-click **Tone Presets** (`Natural`, `Warm`, `Crisp`, `Soft`, `Deep`, `Bright`), independent **Pitch/Tone** (`-4` to `+4 st` with backend `length_scale` compensation so speed stays constant), **Expressiveness** (`noise_scale`), **Cadence** (`noise_w_scale`), **Warmth** low-shelf EQ (`220 Hz`), **Brightness** high-shelf EQ (`3600 Hz`), speaker selector (`setSinkId`), and **`Preview voice`**.
- **New Bloom Lotus App Logo** — replaced the legacy blue planet icon across `kai.svg`, `kai.png`, multi-size `kai.ico` (`16–256px`), window/tray icon, and inline UI avatars with a matching Velvet Plum Bloom lotus badge.
- `Install-Kai.ps1` accepts upgrading from `1.0.x` through `1.3.2`.

| Voice Input (Multilingual STT) | Voice Output Studio & Tone DSP | App Logo |
| --- | --- | --- |
| ![Kai 1.3.3 multilingual voice input settings](media/voice-input.png) | ![Kai 1.3.3 voice output studio with presets and EQ sliders](media/voice-output.png) | ![Kai 1.3.3 Velvet Plum Bloom lotus app icon](media/app-logo.png) |

## What’s new in Kai 1.3.2

- **Velvet Plum Bloom UI/UX redesign** — rebuilt using `ui-ux-pro-max` glassmorphism, editorial serif+sans typography, contrast, keyboard focus, and reduced-motion guidance (documented in [design-system/kai-bloom/MASTER.md](design-system/kai-bloom/MASTER.md)).
- **Persistent Bloom navigation rail & 3-column workspace** — left sidebar (`Home`, `Create`, `Knowledge`, `Images`, `Projects`, `Spaces`, `Library`, `Voice`, active AI profile, Settings & Help), centered model selector pill, notification badge, collapsible **System Vitals & Quick Access** popover (CPU, memory, battery, media controls, camera/voice/reminder/browser/customize), and top-right browser & window controls.
- **Interactive transparent lotus companion & live voice bar** — RGBA-keyed translucent iridescent glass lotus (`bloom-orb.png`) with drag-to-tilt, scroll-to-zoom, double-click reset, concentric ripple rings, dotted orbits, twinkling dust, state-reactive glow halo, animated 21-bar rainbow waveform, and voice status pill.
- **Bespoke local artwork (100% offline under `connect-src 'none'`)** — bundled cherry-blossom glasshouse workspace card (live clock + weather), macro peach-silk **Writing**, aqua-quartz **Knowledge**, and cherry-blossom **Images** workflow cards with interactive chips, twilight profile avatar, luminous lotus emblem (`bloom-logo.svg`), ambient bottom aurora ribbon, and glowing composer capsule with quick-prompt pills.
- **Dark, Pearl Light & 5 Accent themes** — full Light mode surface harmony, warm peach-rose default accent (`Iris` swatch refreshed), updated frosted plum Memory search bar & dialogs, and React JSX runtime fixes (`L.jsx(BloomAurora, {})`, `L.jsx(MA, {})`, `L.jsx("kbd", { children: "/" })`).
- **Fresh media showcase** — updated PNG screenshots and 3 silent H.264 MP4 clips showcasing the Bloom workspace, themes & accents, live chat, vitals popover, Gmail drafts, and project/memory flows.
- `Install-Kai.ps1` accepts upgrading from `1.0.x`, `1.1.0`, `1.2.0`, `1.3.0`, or `1.3.1`.

## Screenshots & Clips

| Dark Mode (Velvet Plum) | Light Mode (Pearl Bloom) |
| --- | --- |
| ![Kai 1.3.2 Dark Mode home dashboard](media/home.png) | ![Kai 1.3.2 Light Mode home dashboard](media/light.png) |

| System Vitals & Quick Access Popover | Live Chat & Markdown Reply |
| --- | --- |
| ![System Vitals and Quick Access popover](media/vitals.png) | ![Kai 1.3.2 Bloom chat view with markdown and code block](media/chat.png) |

| [Walkthrough clip](media/walkthrough.mp4) | [Themes & accents clip](media/themes.mp4) | [Projects & Memory clip](media/notes.mp4) |
| --- | --- | --- |
| Home → Vitals → Memory → Chat → Cloud settings | Live switching across 5 accents + Light/Dark | Create project → Save → Knowledge → Activity |

## What’s new in Kai 1.3.1

- **Obsidian Optical Studio UI/UX redesign** — deep matte obsidian canvas (`#080a0f`), layered frosted glass panels with specular top hairlines, cobalt-ice default accent, ceramic Light mode, midnight/amber dusk horizon card, architectural dot-grid + rotating dashed orbital reticle around the 3D companion, glowing `6px` System Vitals meters, Arc/Brave-style split browser shell, and GPU-composited animations respecting `.still` and `prefers-reduced-motion`.

## What’s new in Kai 1.3.0

- **Brave default built-in browser** — replaced Google as the built-in browser default with **Brave Search** (`https://search.brave.com/`), keeping **Edge (Bing)** as the toggle, and added `brave` external browser support (falls back to your Windows default browser if Brave Desktop isn't installed).
- **Multi-tab browser & Kai windows** — tab bar (`+` / `×`), `newWindow` / `newTab` on `play` and `open` commands (so `"play ashke on new window"` leaves open tabs untouched), spaced/quoted/chained commands, and OAuth popup vs new-tab routing.
- **Intent Router & expanded context** — bare `play` fast-path (no `"on yt"` needed), AI Intent Router (`task_mode: "route"`) for natural follow-ups like `"yes do it"`, 6-turn context window including browser/agent turns, and `plannerReqRef` UUID isolation so raw JSON never flashes in chat.
- **Electron 44 webview & YouTube fixes** — swallowed `ERR_ABORTED (-3)` redirect errors, enabled `autoplay-policy=no-user-gesture-required` and safe media/DRM/storage permissions, aligned `Sec-CH-UA` headers, stripped YouTube `&list=RD...` radio mix params, preferred official videos, added player error retry/fallback, surfaced `siteError` to chat, and added **Clear cache & reload**.
- **NVIDIA NIM cloud provider** — added **NVIDIA NIM** (`integrate.api.nvidia.com/v1`) with `nvapi-` key guidance, live model discovery, non-chat model filtering, vision, and JSON task mode.

## Built-in browser, task planner & speed updates

- **Built-in browser** — websites, searches, YouTube, and Spotify open right inside Kai's split-view sandboxed Chromium browser (`persist:kai-browser`), with Back/Forward/Reload/Home, address & search bar, Brave / Edge (Bing) default engine switcher, Expand, external-browser handoff, and Hide (audio keeps playing when hidden or switching tabs).
- **Goal-based task runner** — requests like `open yt and play any weeknd song` run via the 0 ms fast-path planner and show a live goal checklist card right in chat; multi-step web or screen requests (e.g. `open wikipedia and search for Mars and summarize it`, `/do ...`) use the compact JSON planner (`task: true`) with **Stop** and **`Esc`** abort controls.
- **Optional external screen control** — **Settings → Privacy → Screen task control** (off by default) enables confirmed Windows click/type/key steps for tasks outside the built-in browser. Password fields, CAPTCHAs, and checkout/delete clicks stay protected.
- **Faster local AI & bug fixes** — increased Ollama `keep_alive` (`10m` / `15m`), added 15 s status caching and strict JSON planning schemas for `qwen2.5vl:3b`, added a 1-click **Switch to 3B** tip on <20 GB RAM systems without NVIDIA VRAM, fixed cloud email `draft` mode, text-only model image pre-checks, hand-tracking timeout cleanup, reminder backoff, TTS cleanup/chunking, command parser bugs, and added a React Error Boundary.

## Ask Kai to open sites or draft an email

- **Open YouTube in Chrome** — type `open youtube on google chrome`. Review the destination and allow the launch. Try `search YouTube for watercolor tutorials` or `open Gmail in Edge` too.
- **Draft mail** — type `open Gmail and write an email to alex@example.com asking for a project update`. Click **Write with Kai**, edit the result, check the review box and click **Open Gmail**. For exact wording, use `email alex@example.com saying See you tomorrow!`. You send the message inside Gmail.
- **Find music** — type `play morning jazz on Spotify`. Choose the result and press Play in Spotify. Kai opens search results and leaves track selection and playback to you.

Use **Commands** to see shortcuts. Browser actions ask for web access and, for a named browser, permission to launch apps. No screen access is required. Review dictated actions before submitting. Gmail compose links include draft contents and can remain in your browser history.

![Kai 1.3.2 Gmail draft modal in Velvet Plum](media/gmail-draft.png)

## Choose how to chat

**Local AI** · Install [Ollama for Windows](https://ollama.com/download/windows), then run the command below. In Kai, open **Settings → AI models → Local**, choose the same model and click **Test reply**. The smaller model uses less memory.

```powershell
ollama pull qwen2.5vl:3b
```

**Cloud AI** · In **Settings → AI models → Cloud**, choose OpenAI, Google Gemini, Anthropic Claude, DeepSeek, xAI Grok, Mistral, Groq or NVIDIA NIM (`build.nvidia.com`, `nvapi-...` keys). Enter your own API key, select **Load models / test key**, choose an available model and click **Save & activate**. Provider charges may apply. Switch back with **Local → Use local**.

| Local reply using Qwen (prior capture) | Cloud configuration (NVIDIA NIM) |
| --- | --- |
| ![A local answer to a geography question](media/local-chat.png) | ![Kai 1.3.2 NVIDIA NIM cloud provider settings](media/cloud.png) |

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

| Memory & Projects | Appearance & Accent Controls |
| --- | --- |
| ![Memory and Projects view in Kai 1.3.2](media/memory.png) | ![Appearance and accent controls in Kai 1.3.2](media/appearance.png) |

The new 1.3.2 photos and clips were rendered against a clean demo profile with mock IPC data (weather, projects, vitals, and NVIDIA NIM status). The `local-chat.png` screenshot shows a real Qwen reply from an earlier build. No live cloud account is shown.

## Privacy and troubleshooting

Windows protects saved API keys for the current user. Cloud chat sends the prompt and up to three previous successful text exchanges for that model and provider. Cloud images require separate confirmation. Local pinned memory is optional. Weather uses Open-Meteo. Exported memory JSON is readable by anyone with the file.

If local chat is offline, start Ollama and check that the selected model appears in `ollama list`. For device or worker issues, use **Settings → Diagnostics → Run checks**. See the [complete guide](docs/User-Guide.md) for permissions, controls and recovery.

## Project files

[Build and test instructions](docs/Development.md) · [Third-party notices](Third-Party-Notices.md) · [Renderer licenses](Renderer-Licenses.txt)

The source was recovered from the packaged Windows app. It includes the editable renderer, Electron integration, Python worker and tests. The 1.3.3 checks covered 52 JavaScript tests, 10 Python tests, live Piper↔Whisper EN/HI auto-detect & translation round-trips, WCAG contrast checks (`7.22:1–17.26:1`), and Chrome CDP captures of Dark/Light home, Vitals popover, Memory, Chat, Gmail draft, Appearance, NVIDIA NIM settings, and 3 demo MP4 clips. Authenticated cloud calls with a user `nvapi-` key, live Electron `<webview>` playback, physical devices, and power actions were not verified live.
