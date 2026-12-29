const apps = {
  brave: ['brave.exe', 'BraveSoftware/Brave-Browser/Application/brave.exe'],
  chrome: ['chrome.exe', 'Google/Chrome/Application/chrome.exe'],
  edge: ['msedge.exe', 'Microsoft/Edge/Application/msedge.exe'],
  firefox: ['firefox.exe', 'Mozilla Firefox/firefox.exe'],
  'vs code': ['Code.exe', 'Programs/Microsoft VS Code/Code.exe'],
  calculator: ['calc.exe', 'System32/calc.exe'],
  notepad: ['notepad.exe', 'System32/notepad.exe'],
  terminal: ['wt.exe', 'Microsoft/WindowsApps/wt.exe'],
  spotify: ['Spotify.exe', 'Spotify/Spotify.exe'],
  explorer: ['explorer.exe', 'explorer.exe'],
  discord: ['Discord.exe', 'Microsoft/WindowsApps/Discord.exe'],
}
function isPrivateHost(rawHost) {
  const host = String(rawHost || '')
    .replace(/^\[|\]$/g, '')
    .toLowerCase()
    .replace(/\.$/, '')
  if (!host) return true
  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal')
  )
    return true
  if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(host)) {
    const parts = host.split('.').map(Number)
    if (parts.some((n) => n > 255)) return true
    const [a, b] = parts
    return (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && (b === 0 || b === 168)) ||
      (a === 198 && (b === 18 || b === 19 || b === 51)) ||
      (a === 203 && b === 0) ||
      a >= 224
    )
  }
  if (host.includes(':')) {
    if (host === '::' || host === '::1') return true
    if (host.startsWith('::ffff:')) return true
    if (/^f[cd][0-9a-f]{0,2}:/.test(host)) return true
    if (/^fe[89ab][0-9a-f]{0,2}:/.test(host)) return true
  }
  return false
}
function webTarget(input, { allowLocal = false } = {}) {
  if (
    typeof input !== 'string' ||
    input.length > 2048 ||
    /[\x00-\x20\\]/.test(input)
  )
    throw Error('Invalid address.')
  const url = new URL(input)
  if (
    !['https:', 'http:'].includes(url.protocol) ||
    url.username ||
    url.password
  )
    throw Error('Use a plain HTTP or HTTPS link.')
  if (!allowLocal && isPrivateHost(url.hostname))
    throw Error('Use a public internet address.')
  return url.href
}
function appName(value, extraApps = null) {
  if (typeof value !== 'string') throw Error('Application is outside the approved list.')
  const key = value.trim().toLowerCase()
  if (Object.hasOwn(apps, key)) return key
  if (extraApps && typeof extraApps === 'object' && Object.hasOwn(extraApps, key)) return key
  throw Error('Application is outside the approved list.')
}
function appPermission(config, name, extraApps = null) {
  const valid = appName(name, extraApps)
  const mode = config?.appPermissions?.[valid]
  if (mode === 'deny' || mode === 'ask' || mode === 'allow') return mode
  // Non-built-in discovered apps default to "ask" until explicitly allowed in Privacy settings.
  return Object.hasOwn(apps, valid) ? 'allow' : 'ask'
}
function isOffline(config) {
  return config?.offlineMode === true
}
const DANGEROUS_OPEN_EXTENSIONS = new Set([
  '.exe', '.bat', '.cmd', '.com', '.ps1', '.psm1', '.vbs', '.vbe', '.js', '.jse',
  '.wsf', '.wsh', '.msi', '.msp', '.scr', '.pif', '.reg', '.hta', '.jar', '.lnk',
])
module.exports = { apps, webTarget, appName, appPermission, isOffline, DANGEROUS_OPEN_EXTENSIONS }
