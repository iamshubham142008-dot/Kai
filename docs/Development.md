# Kai 1.3.2 | Maintenance files

This is an editable recovery of the packaged app, including the installed assets and the 1.0.2 updater changes. The original Vite project was not available. The recovered renderer retains compact names from the compiled code. No user profile, key, model weight downloads or runtime binaries are included.

## Build
Use Windows with Node.js and npm. In the extracted directory, run npm ci followed by node build.cjs. The build combines the supplied renderer runtime, JSX modules and CSS into app/dist/assets. The renderer uses the existing React, icon and Three.js runtime in src/runtime.js. Its aliases include ht for React, L for JSX functions and vt for the preload request bridge. New components are in src/Widgets.jsx and src/Connections.jsx. Electron handles providers, encrypted storage and Windows actions in app/electron. Python handles local AI, devices and storage in app/backend/kai.

## Tests
Run node --test app/tests/*.test.cjs. For Python, use the existing Kai resources/python/python.exe with -B app/tests/test_backend.py. These tests use temporary data. The browser smoke tests expect a separate copy of the installed Kai folder named runtime beside this file. Copy the rebuilt app directory into runtime/resources after building. The bundled interpreter resolves ../app/backend relative to its own location.

Run smoke.cjs first with Node to create the temporary smoke-profile parent. cloud-ui.cjs uses simulated provider responses and dummy keys. sensor-ui.cjs uses canvas frames and generated audio via in-memory streams. real.ps1 starts an installed Ollama locally when needed and exercises Qwen 2.5 VL 3B. Run verify.ps1 for the full sequence on a machine with that model installed. Quit Kai before testing. The test profile is separate from your regular app. Use the shipped update archive to reinstall the verified build. If you modify it, the manifest must be regenerated for the modified files.

## What changed in 1.3.2
- Rebuilt UI/UX via `ui-ux-pro-max` into **Obsidian Optical Studio** (`app/dist/assets/kai.css`, `app/dist/index.html`, `app/electron/main.cjs`, and palette-only updates in `app/dist/assets/kai.js`): matte obsidian canvas (`#080a0f`), layered frosted glass panels with specular top hairlines, cobalt-ice default accent, refined ceramic Light mode, midnight/amber dusk `Vista` card, architectural dot-grid + rotating dashed orbital reticle around the 3D companion, glowing `6px` System Vitals meters, Arc/Brave-style split browser shell, and GPU-composited animations respecting `.still` and `prefers-reduced-motion`.
- Updated `Install-Kai.ps1` to accept upgrading from `1.3.0`.

## What changed in 1.3.0
- Added multi-tab built-in browser defaulting to **Brave Search** (`https://search.brave.com/`, with **Edge (Bing)** toggle) and `brave` external browser support.
- Added Kai-owned popup windows (`newWindow`), spaced/quoted/chained commands, bare `play` fast-path, AI Intent Router (`task_mode: "route"`), 6-turn context window including browser/agent turns, and `plannerReqRef` UUID isolation.
- Fixed Electron 44 `<webview>` loading/playback: `ERR_ABORTED (-3)` redirect handling, `autoplay-policy`, safe media/DRM/storage permissions, `Sec-CH-UA` alignment, OAuth popup vs new-tab routing, clean YouTube watch URLs (strips `list=RD`), official-video ranking, error retry/fallback, `siteError` reporting, and **Clear cache & reload**.
- Added **NVIDIA NIM** (`integrate.api.nvidia.com/v1`) as a cloud provider with live model discovery, non-chat model filtering, vision, and JSON task mode.
- Updated `Install-Kai.ps1` to accept upgrading from `1.2.0`.

## Browser actions in 1.2.0

The renderer parses a single user request in src/Actions.js. A draft lives in src/Draft.jsx until it is closed. The main process validates URLs and permissions separately in app/electron/browser-actions.cjs. Model output never enters the command parser. Run node actions-ui.cjs with the runtime directory in place to exercise all three flows in an isolated Electron fixture with a simulated bridge. No real browser actions or email are needed for this check.

Run node live-draft.cjs after smoke.cjs with Ollama running and qwen2.5vl:3b installed. This verifies local email generation and stops at review.

The source was recovered from the packaged Windows app and includes the editable renderer, Electron integration, Python worker and tests. Note: the latest built-in browser, task planner UI, and React Error Boundary updates are live in `app/dist/assets/kai.js`, `app/dist/assets/kai.css`, `app/dist/assets/kai-planner.js` (also mirrored at `src/Planner.js`), `app/electron/inapp-browser.cjs`, `app/electron/`, and `app/backend/kai/`. `src/Kai.jsx` and `src/theme.css` have not yet been regenerated from the updated bundle, so avoid overwriting `app/dist/assets/kai.js` with `node build.cjs` until those two source files are ported.

## Previous 1.1.0 verification
All 28 Node tests and 9 Python tests passed. Desktop checks covered fresh startup, arithmetic, conversion, Memory, notes, timer creation, settings, diagnostics, backend restart, colors, compact mode, window sizes, reload persistence, cloud key save/delete, provider switching, response streaming, context separation, stop, retry and synthetic sensor release. The separately installed local 3B model answered through the app. Open-Meteo returned city and forecast data for a public test city. A Piper to Whisper round trip used the installed voice pack.

Cloud services were simulated. No real credentials were used. Physical camera, microphone, speaker playback, live gesture recognition, power operations, closing other applications and all possible device combinations remain unverified. No guarantee of zero defects is implied.
