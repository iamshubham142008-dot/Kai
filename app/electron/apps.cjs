// Safe dynamic Windows application discovery (Start Menu shortcuts + Registry App Paths).
// Excludes uninstallers, updaters, installers, and dangerous system/shell interpreters.
const fs = require('node:fs')
const path = require('node:path')
const { execFile } = require('node:child_process')
const { promisify } = require('node:util')
const { apps: builtinApps } = require('./policy.cjs')

const exec = promisify(execFile)

const BLOCKED_EXES = new Set([
  'cmd.exe', 'powershell.exe', 'pwsh.exe', 'wscript.exe', 'cscript.exe', 'mshta.exe',
  'regedit.exe', 'msconfig.exe', 'rundll32.exe', 'msiexec.exe', 'taskkill.exe',
  'shutdown.exe', 'diskpart.exe', 'bcdedit.exe', 'sc.exe', 'net.exe', 'netsh.exe',
  'unins000.exe', 'uninstall.exe', 'setup.exe', 'install.exe', 'update.exe',
])
const NOISE_NAME = /\b(?:uninstall|remove|updater|update|setup|install(?:er)?|readme|help|license|manual|release notes|documentation|troubleshoot|repair|website|command prompt|powershell|developer command|safe mode|reset)\b/i

function cleanAppName(raw) {
  return String(raw || '')
    .replace(/\.lnk$/i, '')
    .replace(/\.exe$/i, '')
    .replace(/\s*\(\d+-?bit\)/gi, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase()
}

function isSafeAppEntry(displayName, exePath) {
  if (!displayName || displayName.length < 2 || displayName.length > 48) return false
  if (NOISE_NAME.test(displayName)) return false
  if (!exePath || typeof exePath !== 'string' || !path.isAbsolute(exePath)) return false
  if (!/\.exe$/i.test(exePath)) return false
  const base = path.basename(exePath).toLowerCase()
  if (BLOCKED_EXES.has(base)) return false
  if (NOISE_NAME.test(base)) return false
  return true
}

async function discoverWindowsApps({ shell, maxApps = 120 } = {}) {
  const discovered = {}
  const add = (rawName, exePath) => {
    const name = cleanAppName(rawName)
    if (Object.hasOwn(builtinApps, name) || Object.hasOwn(discovered, name)) return
    if (!isSafeAppEntry(name, exePath)) return
    try {
      if (!fs.existsSync(exePath)) return
      discovered[name] = exePath
    } catch {}
  }

  if (process.platform !== 'win32') return discovered

  // 1. Start Menu shortcuts (.lnk)
  const bases = [process.env.APPDATA, process.env.ProgramData].filter(Boolean)
  for (const base of bases) {
    if (Object.keys(discovered).length >= maxApps) break
    const dir = path.join(base, 'Microsoft', 'Windows', 'Start Menu', 'Programs')
    if (!fs.existsSync(dir)) continue
    let entries = []
    try { entries = fs.readdirSync(dir, { recursive: true }) } catch { continue }
    for (const rel of entries) {
      if (Object.keys(discovered).length >= maxApps) break
      if (!String(rel).toLowerCase().endsWith('.lnk')) continue
      try {
        const target = shell.readShortcutLink(path.join(dir, rel)).target
        add(path.basename(rel), target)
      } catch {}
    }
  }

  // 2. Registry App Paths (HKCU / HKLM)
  const sys = process.env.SystemRoot || 'C:\\Windows'
  const regExe = path.join(sys, 'System32', 'reg.exe')
  if (fs.existsSync(regExe)) {
    for (const hive of ['HKCU', 'HKLM']) {
      if (Object.keys(discovered).length >= maxApps) break
      try {
        const { stdout } = await exec(
          regExe,
          ['query', `${hive}\\Software\\Microsoft\\Windows\\CurrentVersion\\App Paths`, '/s', '/ve'],
          { windowsHide: true, timeout: 4000, maxBuffer: 2 * 1024 * 1024 },
        )
        let curExe = ''
        for (const line of String(stdout || '').split(/\r?\n/)) {
          const keyMatch = line.match(/App Paths\\([^\\]+\.exe)\s*$/i)
          if (keyMatch) {
            curExe = keyMatch[1]
            continue
          }
          const valMatch = line.match(/REG_SZ\s+"?([^"\r\n]+\.exe)/i)
          if (curExe && valMatch) {
            add(curExe, valMatch[1].trim())
            curExe = ''
          }
        }
      } catch {}
    }
  }
  return discovered
}

module.exports = { discoverWindowsApps, cleanAppName, isSafeAppEntry, BLOCKED_EXES }
