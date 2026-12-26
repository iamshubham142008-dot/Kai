# Kai Bloom — Design System Master

> Verified UI/UX Pro Max guidance adapted to the user's Velvet Plum reference aesthetic and Kai 1.3.0's offline Electron desktop constraints (`connect-src 'none'`).

## 1. Visual Direction
- **Style**: Dark Atmospheric Glassmorphism (from `ui-ux-pro-max --domain style "glassmorphism dark atmospheric"`)
- **Typography Pairing**: Editorial Serif + Geometric Sans + Mono (from `ui-ux-pro-max --domain typography "editorial serif sans elegant"`, mapped to offline-safe fonts under CSP `connect-src 'none'`):
  - Display & headings: `Outfit Variable`, sans-serif
  - Expressive italic serif accent (`bloom`): `"Palatino Linotype", Georgia, serif` (`font-style: italic`)
  - Body & controls: `DM Sans Variable`, sans-serif
  - Timestamps, badges, code, model IDs: `JetBrains Mono Variable`, monospace
- **Surfaces & Depth**:
  - Backdrop blur `16px–22px` with saturation boost `135%–145%`
  - Luminous `1px` rose-ivory hairline borders (`rgba(255, 224, 215, 0.11–0.18)`)
  - Subtle inner top highlight (`inset 0 1px 0 rgba(255, 232, 222, 0.10)`)
  - Vibrant ambient plum / peach / magenta / aqua gradients underneath glass layers

## 2. Color Tokens (Dark — Default Velvet Plum)
| Token | Value | Role |
|---|---|---|
| `--bg` | `#180a14` | Primary canvas base |
| `--bg-sidebar` | `rgba(30, 12, 24, 0.88)` | Left navigation rail |
| `--panel` | `rgba(52, 26, 42, 0.56)` | Glass cards (Projects, Recent, Quick Prompts) |
| `--panel-solid` | `#24111e` | Dialogs, popovers, browser frame |
| `--ink` | `#fbf2ef` | Primary text (high contrast warm ivory) |
| `--ink-dim` | `#e7d2d7` | Secondary text |
| `--muted` | `#c6abb6` | Metadata & inactive labels (≥ 4.5:1 on plum glass) |
| `--blue` | `#f5b6a0` | Primary warm peach-rose accent |
| `--aqua` | `#6ee2dc` | Voice / listening / Knowledge cool accent |
| `--button` | `#e99787` | Primary interactive CTA fill |
| `--line` | `rgba(255, 224, 215, 0.11)` | Subtle hairline divider |
| `--line-hi` | `rgba(255, 224, 215, 0.22)` | Elevated glass border |
| `--ok` | `#5eead4` | Connected / active / done |
| `--warn` | `#fbbf77` | Offline / caution |
| `--danger` | `#fb8b99` | Error / stop / destructive |

### Pastel Action Cards (Right Rail)
- **Writing**: Warm peach-blush gradient (`#f6dfd6` → `#ecc3b8`), ink `#26131d`, artwork `bloom-writing.png`
- **Knowledge**: Soft seafoam aqua-mint gradient (`#cfe7e6` → `#aacfd2`), ink `#16282a`, artwork `bloom-knowledge.png`
- **Images**: Soft dusty rose-pink gradient (`#f3d1dd` → `#e1a8be`), ink `#29131f`, artwork `bloom-images.png`

## 3. Accessibility & UX Guardrails (`ui-ux-pro-max --domain ux`)
- Normal body & muted text verified ≥ 4.5:1 contrast in both Dark and Light themes.
- Visible `:focus-visible` ring (`2px solid var(--blue)`) on every interactive control, never clipped by sticky bars or overlays.
- `prefers-reduced-motion: reduce` and `.app.still` pause all ambient orb, waveform, aurora, and entrance animations cleanly.
- No emojis as structural icons — vector SVG icons only, decorative icons marked `aria-hidden="true"`, icon-only buttons given `aria-label` and `title`.
- Single dominant hero animation (Bloom orb breathing + synced voice waveform); calm micro-transitions (`160–260ms`) elsewhere.
- Consistent `8px` spacing rhythm and responsive breakpoints (`1280px+`, `1120px`, `920px`, `740px`, Compact mode).
- Preserve all Kai 1.3.0 capabilities: multi-tab Brave/Edge built-in browser, goal checklist, NVIDIA NIM / cloud / local providers, Voice (Piper/Whisper), Camera/hand tracking, Memory CRUD, Activity log, Timer, Weather, System Vitals, Media controls, Gmail draft modal, and Error Boundary.
