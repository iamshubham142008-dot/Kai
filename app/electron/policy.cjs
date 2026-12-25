const apps = {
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
function webTarget(input) {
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
  return url.href
}
function appName(value) {
  if (typeof value !== 'string' || !Object.hasOwn(apps, value))
    throw Error('Application is outside the approved list.')
  return value
}
module.exports = { apps, webTarget, appName }
