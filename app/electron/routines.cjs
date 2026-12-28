// Declarative Smart Routines validator & starter templates.
// No shell execution: every step maps strictly to an approved Kai capability.
const { randomUUID } = require('node:crypto')
const { apps, webTarget } = require('./policy.cjs')

const STEP_TYPES = Object.freeze([
  'open_app',
  'open_folder',
  'open_url',
  'search_files',
  'run_briefing',
  'organize_downloads_preview',
  'set_timer',
  'create_note',
  'notify',
  'speak',
  'ask_kai',
])

const FOLDERS = new Set(['documents', 'downloads', 'pictures', 'desktop', 'music'])

const DEFAULT_ROUTINES = Object.freeze([
  {
    id: 'starter-study-mode',
    name: 'Student Study Mode',
    trigger: 'study mode',
    description: 'Opens Notes/Docs, starts a 25m focus timer, and opens your daily briefing.',
    steps: [
      { type: 'open_folder', value: 'documents', label: 'Open Documents folder' },
      { type: 'set_timer', value: '25', label: 'Start 25-minute Pomodoro timer' },
      { type: 'create_note', value: 'Study session started — top goal:', label: 'Create session note' },
      { type: 'notify', value: 'Study Mode active — 25m focus block started.', label: 'Show notification' },
    ],
  },
  {
    id: 'starter-dev-setup',
    name: 'Developer Morning Setup',
    trigger: 'start my project',
    description: 'Opens VS Code, Terminal, and shows your latest briefing.',
    steps: [
      { type: 'open_app', value: 'vs code', label: 'Open VS Code' },
      { type: 'open_app', value: 'terminal', label: 'Open Windows Terminal' },
      { type: 'run_briefing', value: '', label: 'Open Daily Briefing' },
    ],
  },
  {
    id: 'starter-daily-brief',
    name: 'Morning Briefing',
    trigger: 'morning routine',
    description: 'Opens your daily briefing with tasks, reminders, weather, and recent work.',
    steps: [
      { type: 'run_briefing', value: '', label: 'Generate Daily Briefing' },
      { type: 'notify', value: 'Your daily briefing is ready.', label: 'Notify ready' },
    ],
  },
  {
    id: 'starter-clean-downloads',
    name: 'Organize Downloads (Preview)',
    trigger: 'clean downloads',
    description: 'Builds a safe dry-run organization plan for your Downloads folder without moving anything yet.',
    steps: [
      { type: 'organize_downloads_preview', value: 'downloads', label: 'Preview Downloads cleanup' },
    ],
  },
  {
    id: 'starter-focus-reset',
    name: 'Focus Reset',
    trigger: 'focus reset',
    description: 'Starts a 5-minute break timer and displays a calm reminder.',
    steps: [
      { type: 'set_timer', value: '5', label: 'Start 5-minute break timer' },
      { type: 'notify', value: 'Step back, stretch, and hydrate for 5 minutes.', label: 'Break notification' },
    ],
  },
])

function validateStep(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw Error('Each routine step must be an object.')
  }
  const type = String(raw.type || '').trim()
  if (!STEP_TYPES.includes(type)) {
    throw Error(`Unsupported routine step type: ${type || '(empty)'}`)
  }
  const value = String(raw.value ?? '').trim().slice(0, 600)
  const label = String(raw.label ?? '').trim().slice(0, 120)

  if (type === 'open_app' && !Object.hasOwn(apps, value.toLowerCase())) {
    throw Error(`App "${value}" is outside the approved list.`)
  }
  if (type === 'open_folder' && !FOLDERS.has(value.toLowerCase())) {
    throw Error(`Folder "${value}" is unsupported.`)
  }
  if (type === 'open_url') {
    webTarget(value, { allowLocal: false })
  }
  if (type === 'set_timer') {
    const mins = Number(value)
    if (!Number.isFinite(mins) || mins < 1 || mins > 240) {
      throw Error('Timer duration must be between 1 and 240 minutes.')
    }
  }
  if (['create_note', 'notify', 'speak', 'ask_kai', 'search_files'].includes(type) && !value) {
    throw Error(`Step "${type}" requires a value.`)
  }
  return {
    type,
    value: type === 'open_app' || type === 'open_folder' ? value.toLowerCase() : value,
    label: label || defaultLabel(type, value),
  }
}

function defaultLabel(type, value) {
  const map = {
    open_app: `Open ${value}`,
    open_folder: `Open ${value} folder`,
    open_url: `Open ${value}`,
    search_files: `Search files for "${value}"`,
    run_briefing: 'Open Daily Briefing',
    organize_downloads_preview: 'Preview Downloads organization',
    set_timer: `Start ${value}m timer`,
    create_note: `Save note: ${value.slice(0, 32)}`,
    notify: `Notify: ${value.slice(0, 32)}`,
    speak: `Speak: ${value.slice(0, 32)}`,
    ask_kai: `Ask Kai: ${value.slice(0, 32)}`,
  }
  return map[type] || type
}

function validateRoutine(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw Error('Invalid routine.')
  }
  const name = String(raw.name || '').trim().slice(0, 80)
  const trigger = String(raw.trigger || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .slice(0, 80)
  const description = String(raw.description || '').trim().slice(0, 240)
  if (!name) throw Error('Enter a routine name.')
  if (!trigger) throw Error('Enter a trigger phrase.')
  if (!Array.isArray(raw.steps) || raw.steps.length === 0 || raw.steps.length > 12) {
    throw Error('Add between 1 and 12 steps.')
  }
  const id =
    typeof raw.id === 'string' && /^[A-Za-z0-9_-]{3,64}$/.test(raw.id)
      ? raw.id
      : 'routine-' + randomUUID().slice(0, 12)
  return {
    id,
    name,
    trigger,
    description,
    steps: raw.steps.map(validateStep),
  }
}

function matchRoutine(input, routines = []) {
  const cleaned = String(input || '')
    .trim()
    .toLowerCase()
    .replace(/^(?:please\s+)?(?:run|start|activate|launch|do|execute)\s+(?:my\s+|the\s+)?(?:routine\s+)?/i, '')
    .replace(/[.!?]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim()
  if (!cleaned) return null
  for (const r of routines) {
    const trig = String(r?.trigger || '').trim().toLowerCase()
    const nm = String(r?.name || '').trim().toLowerCase()
    if (trig && cleaned === trig) return r
    if (nm && cleaned === nm) return r
  }
  return null
}

module.exports = {
  STEP_TYPES,
  DEFAULT_ROUTINES,
  validateStep,
  validateRoutine,
  matchRoutine,
}
