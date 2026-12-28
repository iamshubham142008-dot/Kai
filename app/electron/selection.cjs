// Non-destructive selected-text capture on Windows.
// Only runs when explicitly triggered by the user via hotkey or button.
// Restores the previous clipboard text afterwards so Kai never silently steals clipboard contents.
const { execFile } = require('node:child_process')
const path = require('node:path')
const { promisify } = require('node:util')
const exec = promisify(execFile)

async function sendCtrlC() {
  const sys = process.env.SystemRoot || 'C:\\Windows'
  const ps = path.join(sys, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe')
  // Wait briefly for modifier keys from the triggering shortcut (Alt+Shift+S) to release cleanly.
  const script = `
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public static class KaiKey {
  [DllImport("user32.dll")] public static extern void keybd_event(byte bVk, byte bScan, uint dwFlags, UIntPtr dwExtraInfo);
  public static void Copy() {
    // Release Alt/Shift/Win first so the chord never turns into Ctrl+Alt+Shift+C
    keybd_event(0x12, 0, 2, UIntPtr.Zero);
    keybd_event(0x10, 0, 2, UIntPtr.Zero);
    keybd_event(0x5B, 0, 2, UIntPtr.Zero);
    keybd_event(0x5C, 0, 2, UIntPtr.Zero);
    System.Threading.Thread.Sleep(40);
    keybd_event(0x11, 0, 0, UIntPtr.Zero);
    keybd_event(0x43, 0, 0, UIntPtr.Zero);
    System.Threading.Thread.Sleep(30);
    keybd_event(0x43, 0, 2, UIntPtr.Zero);
    keybd_event(0x11, 0, 2, UIntPtr.Zero);
  }
}
"@
[KaiKey]::Copy()
`
  await exec(ps, ['-NoProfile', '-NonInteractive', '-Command', script], {
    windowsHide: true,
    timeout: 4500,
  })
}

async function captureSelection({ clipboard, isWindows = process.platform === 'win32', copyTrigger = sendCtrlC }) {
  if (!isWindows) {
    return { ok: false, text: '', reason: 'Cross-app text selection capture requires Windows.' }
  }
  const previousText = clipboard.readText()
  const sentinel = '\u2063__KAI_SEL_NONE__\u2063'
  let captured = ''
  try {
    clipboard.writeText(sentinel)
    await copyTrigger()
    // Allow target app up to 350ms to place the selection onto the clipboard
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
    return { ok: false, text: '', reason: 'No text was selected. Highlight text in any app and try again.' }
  }
  return { ok: true, text: clean.slice(0, 12000), truncated: clean.length > 12000 }
}

module.exports = { captureSelection, sendCtrlC }
