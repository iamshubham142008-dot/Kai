// Non-destructive selected-text capture, replacement, and classification on Windows.
// Only runs when explicitly triggered by the user via hotkey or button.
// Always restores the previous clipboard text so Kai never steals clipboard contents.
const { execFile } = require('node:child_process')
const path = require('node:path')
const { promisify } = require('node:util')
const exec = promisify(execFile)

async function sendCtrlKey(vkHex) {
  const sys = process.env.SystemRoot || 'C:\\Windows'
  const ps = path.join(sys, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe')
  const script = `
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public static class KaiKey {
  [DllImport("user32.dll")] public static extern void keybd_event(byte bVk, byte bScan, uint dwFlags, UIntPtr dwExtraInfo);
  public static void Chord(byte vk) {
    keybd_event(0x12, 0, 2, UIntPtr.Zero);
    keybd_event(0x10, 0, 2, UIntPtr.Zero);
    keybd_event(0x5B, 0, 2, UIntPtr.Zero);
    keybd_event(0x5C, 0, 2, UIntPtr.Zero);
    System.Threading.Thread.Sleep(45);
    keybd_event(0x11, 0, 0, UIntPtr.Zero);
    keybd_event(vk, 0, 0, UIntPtr.Zero);
    System.Threading.Thread.Sleep(30);
    keybd_event(vk, 0, 2, UIntPtr.Zero);
    keybd_event(0x11, 0, 2, UIntPtr.Zero);
  }
}
"@
[KaiKey]::Chord(${vkHex})
`
  await exec(ps, ['-NoProfile', '-NonInteractive', '-Command', script], {
    windowsHide: true,
    timeout: 4500,
  })
}

const sendCtrlC = () => sendCtrlKey('0x43')
const sendCtrlV = () => sendCtrlKey('0x56')

function classifySelection(text) {
  const s = String(text || '').trim()
  if (!s) return { kind: 'prose', suggested: 'explain', label: 'Text' }
  if (/(?:traceback \(most recent call last\)|syntaxerror|typeerror|referenceerror|keyerror|valueerror|attributeerror|zerodivisionerror|moduleNotFoundError|enoent|econnrefused|nullpointerexception|unhandled rejection|segmentation fault|exit code [1-9]|command failed|error:\s+.+|exception:\s+.+)/i.test(s)) {
    return { kind: 'error', suggested: 'error', label: 'Error / Log' }
  }
  const codeSignals = [
    /\b(?:function|const|let|var|def|class|import|from|return|async|await|public|private|SELECT|WHERE|JOIN)\b/,
    /[{}();]=>?|\bconsole\.log\b|\bprint\(/,
    /^\s*(?:\/\/|#|\/\*)/m,
  ]
  const codeHits = codeSignals.filter((rx) => rx.test(s)).length
  if (codeHits >= 2 || (/^\s*(?:def |class |function |const |import )/m.test(s) && s.includes('\n'))) {
    return { kind: 'code', suggested: 'review', label: 'Code' }
  }
  if (/(?:^|\n)\s*(?:hi|hello|dear|hey)\b[\s\S]{10,}(?:regards|thanks|sincerely|best,|cheers)/i.test(s) || /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/.test(s)) {
    return { kind: 'email', suggested: 'rewrite', label: 'Email' }
  }
  if (s.length > 420) {
    return { kind: 'long', suggested: 'summarize', label: 'Long text' }
  }
  return { kind: 'prose', suggested: 'rewrite', label: 'Text' }
}

async function captureSelection({ clipboard, isWindows = process.platform === 'win32', copyTrigger = sendCtrlC }) {
  if (!isWindows) {
    return { ok: false, text: '', classification: classifySelection(''), reason: 'Cross-app text selection capture requires Windows.' }
  }
  const previousText = clipboard.readText()
  const sentinel = '\u2063__KAI_SEL_NONE__\u2063'
  let captured = ''
  try {
    clipboard.writeText(sentinel)
    await copyTrigger()
    for (let i = 0; i < 7; i++) {
      await new Promise((r) => setTimeout(r, 50))
      const cur = clipboard.readText()
      if (cur !== sentinel) {
        captured = cur
        break
      }
    }
  } finally {
    try {
      clipboard.writeText(previousText)
    } catch {}
  }
  const clean = String(captured || '').trim()
  if (!clean) {
    return { ok: false, text: '', classification: classifySelection(''), reason: 'No text was selected. Highlight text in any app and try again.' }
  }
  const clipped = clean.slice(0, 12000)
  return {
    ok: true,
    text: clipped,
    truncated: clean.length > 12000,
    classification: classifySelection(clipped),
  }
}

async function replaceSelection({ clipboard, text, isWindows = process.platform === 'win32', pasteTrigger = sendCtrlV }) {
  if (!isWindows) {
    return { ok: false, reason: 'Replacing selected text requires Windows.' }
  }
  const value = String(text || '')
  if (!value.trim() || value.length > 20000) {
    return { ok: false, reason: 'Nothing valid to insert.' }
  }
  const previousText = clipboard.readText()
  try {
    clipboard.writeText(value)
    await pasteTrigger()
    await new Promise((r) => setTimeout(r, 120))
    return { ok: true, length: value.length }
  } finally {
    try {
      clipboard.writeText(previousText)
    } catch {}
  }
}

module.exports = { captureSelection, replaceSelection, classifySelection, sendCtrlC, sendCtrlV }
