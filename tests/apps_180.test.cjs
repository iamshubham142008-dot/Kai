const test = require('node:test')
const assert = require('node:assert/strict')
const { cleanAppName, isSafeAppEntry, BLOCKED_EXES } = require('../app/electron/apps.cjs')
const { appName, appPermission } = require('../app/electron/policy.cjs')

test('cleanAppName normalizes shortcut and executable names', () => {
  assert.equal(cleanAppName('VLC media player.lnk'), 'vlc media player')
  assert.equal(cleanAppName('OBS Studio (64-bit).lnk'), 'obs studio')
  assert.equal(cleanAppName('blender.exe'), 'blender')
  assert.equal(cleanAppName('  My   App  '), 'my app')
})

test('isSafeAppEntry blocks dangerous shells, uninstallers, and invalid paths', () => {
  assert.equal(isSafeAppEntry('obs studio', 'C:\\Program Files\\obs-studio\\bin\\64bit\\obs64.exe'), true)
  assert.equal(isSafeAppEntry('vlc', 'C:\\Program Files\\VideoLAN\\VLC\\vlc.exe'), true)

  assert.equal(isSafeAppEntry('command prompt', 'C:\\Windows\\System32\\cmd.exe'), false)
  assert.equal(isSafeAppEntry('mytool', 'C:\\Windows\\System32\\powershell.exe'), false)
  assert.equal(isSafeAppEntry('mytool', 'C:\\Windows\\System32\\pwsh.exe'), false)
  assert.equal(isSafeAppEntry('uninstall vlc', 'C:\\Program Files\\VideoLAN\\VLC\\uninstall.exe'), false)
  assert.equal(isSafeAppEntry('foo updater', 'C:\\Tools\\updater.exe'), false)
  assert.equal(isSafeAppEntry('script', 'C:\\Tools\\run.bat'), false)
  assert.equal(isSafeAppEntry('relative', 'Tools\\app.exe'), false)
  assert.equal(BLOCKED_EXES.has('cmd.exe'), true)
  assert.equal(BLOCKED_EXES.has('powershell.exe'), true)
})

test('policy defaults built-in apps to allow and discovered apps to ask', () => {
  const discovered = { vlc: 'C:\\Program Files\\VideoLAN\\VLC\\vlc.exe', blender: 'C:\\Blender\\blender.exe' }

  assert.equal(appName('VLC', discovered), 'vlc')
  assert.throws(() => appName('unknown-app', discovered), /outside the approved list/)

  assert.equal(appPermission({}, 'notepad', discovered), 'allow')
  assert.equal(appPermission({}, 'vlc', discovered), 'ask')
  assert.equal(appPermission({ appPermissions: { vlc: 'allow' } }, 'vlc', discovered), 'allow')
  assert.equal(appPermission({ appPermissions: { vlc: 'deny' } }, 'vlc', discovered), 'deny')
})
