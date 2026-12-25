// Only a fixed Notepad executable and a generated .txt path reach the process launcher.
const fs = require('node:fs')
const path = require('node:path')
const crypto = require('node:crypto')
const { spawn } = require('node:child_process')

function candidates({ systemRoot, local, custom }) {
  const list = [
    custom,
    path.join(systemRoot, 'System32', 'notepad.exe'),
    path.join(systemRoot, 'notepad.exe'),
    path.join(local, 'Microsoft', 'WindowsApps', 'notepad.exe'),
  ]
  return [
    ...new Set(
      list.filter(
        (f) => typeof f === 'string' && path.isAbsolute(f) && /\.exe$/i.test(f),
      ),
    ),
  ]
}
function start(exe, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(exe, args, {
      shell: false,
      detached: true,
      stdio: 'ignore',
      windowsHide: false,
    })
    let timer
    function fail(err) {
      clearTimeout(timer)
      reject(err)
    }
    child.once('error', fail)
    child.once('spawn', () => {
      child.unref()
      // Store versions can hand off to an existing Notepad window and exit with 0.
      timer = setTimeout(resolve, 650)
    })
    child.once('exit', (code) => {
      clearTimeout(timer)
      if (code === 0) resolve()
      else fail(new Error('Notepad exited with code ' + code))
    })
  })
}
async function openNotepad({
  systemRoot,
  local,
  custom,
  documents,
  text,
  confirm,
  launch = start,
}) {
  const files = candidates({ systemRoot, local, custom })
  let file
  if (text !== undefined) {
    if (
      typeof text !== 'string' ||
      !text.trim() ||
      text.length > 6000 ||
      text.includes('\0')
    )
      throw Error('Enter 1–6000 characters for the note.')
    const folder = path.join(documents, 'Kai Notes')
    const name =
      'Note ' +
      new Date().toISOString().replace(/[:.]/g, '-') +
      ' ' +
      crypto.randomUUID().slice(0, 8) +
      '.txt'
    file = path.join(folder, name)
    await confirm(
      'Save a new text file and open it in Notepad?',
      file + '\n\n' + text,
    )
    await fs.promises.mkdir(folder, { recursive: true })
    await fs.promises.writeFile(file, text, {
      encoding: 'utf8',
      flag: 'wx',
      mode: 0o600,
    })
  }
  const failures = []
  for (const exe of files) {
    try {
      await launch(exe, file ? [file] : [])
      return { file, launched: true }
    } catch (error) {
      failures.push(error.code || error.message)
    }
  }
  const reason =
    'Could not start Notepad (' +
    [...new Set(failures)].join(', ') +
    '). Check Windows Settings → Apps → Optional features, or choose the Notepad EXE in Kai Settings → General.'
  if (file) return { file, launched: false, reason }
  throw Error(reason)
}
module.exports = { openNotepad, candidates }
