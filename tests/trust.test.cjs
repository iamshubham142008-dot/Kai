const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { redactText, detectSensitive, passesLuhn } = require('../app/electron/redact.cjs')
const { DEFAULT_ROUTINES, validateRoutine, matchRoutine } = require('../app/electron/routines.cjs')
const { captureSelection } = require('../app/electron/selection.cjs')
const { appPermission, isOffline, DANGEROUS_OPEN_EXTENSIONS } = require('../app/electron/policy.cjs')
const { createConnections } = require('../app/electron/connections.cjs')

test('redactText masks API keys, JWTs, auth headers, passwords, Luhn cards, SSNs and Aadhaar', () => {
  assert.equal(passesLuhn('4111111111111111'), true)
  assert.equal(passesLuhn('4111111111111112'), false)

  const sample = [
    'openai sk-proj-abcdefghijklmnopqrstuvwxyz1234',
    'nvidia nvapi-abcdefghijklmnopqrstuvwxyz123456',
    'github ghp_abcdefghijklmnopqrstuvwxyz123456',
    'jwt eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.abcdefghijk123456',
    'Bearer supersecretbearertoken123456',
    'password=MySuperSecretPassword1',
    'card 4111 1111 1111 1111 and fake 4111 1111 1111 1112',
    'ssn 123-45-6789',
    'aadhaar 1234 5678 9012',
    'email user@example.com',
  ].join('\n')

  const res = redactText(sample, { strictPii: true, redactContacts: false })
  assert.doesNotMatch(res.text, /sk-proj-|nvapi-|ghp_|eyJhbGci|supersecretbearertoken|MySuperSecretPassword1|4111 1111 1111 1111|123-45-6789|1234 5678 9012/)
  assert.match(res.text, /4111 1111 1111 1112/) // non-Luhn preserved
  assert.match(res.text, /user@example\.com/) // contacts preserved unless enabled
  assert.ok(res.count >= 9)

  const strict = redactText('Contact user@example.com or 987-654-3210', { strictPii: true, redactContacts: true })
  assert.doesNotMatch(strict.text, /user@example\.com|987-654-3210/)
  assert.equal(detectSensitive('Nothing secret here!').count, 0)
})

test('routines validator accepts safe templates and rejects shell/SSRF/unapproved steps', () => {
  for (const r of DEFAULT_ROUTINES) {
    const clean = validateRoutine(r)
    assert.equal(clean.name, r.name)
    assert.ok(clean.steps.length >= 1)
  }
  assert.throws(() => validateRoutine({ name: 'Bad', trigger: 'bad', steps: [{ type: 'shell_exec', value: 'whoami' }] }))
  assert.throws(() => validateRoutine({ name: 'Bad', trigger: 'bad', steps: [{ type: 'open_app', value: 'cmd.exe' }] }))
  assert.throws(() => validateRoutine({ name: 'Bad', trigger: 'bad', steps: [{ type: 'open_url', value: 'http://127.0.0.1:8080' }] }))
  assert.throws(() => validateRoutine({ name: 'Bad', trigger: 'bad', steps: [{ type: 'set_timer', value: '999' }] }))

  const matched = matchRoutine('Please run my study mode!', DEFAULT_ROUTINES)
  assert.equal(matched?.id, 'starter-study-mode')
  assert.equal(matchRoutine('unrelated question', DEFAULT_ROUTINES), null)
})

test('captureSelection restores clipboard after reading or when empty', async () => {
  let clip = 'original clipboard value'
  const mockClipboard = {
    readText: () => clip,
    writeText: (v) => { clip = v },
  }
  const okRes = await captureSelection({
    clipboard: mockClipboard,
    isWindows: true,
    copyTrigger: async () => { clip = 'selected text from app' },
  })
  assert.equal(okRes.ok, true)
  assert.equal(okRes.text, 'selected text from app')
  assert.equal(clip, 'original clipboard value')

  const emptyRes = await captureSelection({
    clipboard: mockClipboard,
    isWindows: true,
    copyTrigger: async () => {},
  })
  assert.equal(emptyRes.ok, false)
  assert.equal(clip, 'original clipboard value')

  const nonWin = await captureSelection({ clipboard: mockClipboard, isWindows: false })
  assert.equal(nonWin.ok, false)
})

test('policy helpers enforce per-app permissions, offline mode, and dangerous extensions', () => {
  assert.equal(appPermission({}, 'vs code'), 'allow')
  assert.equal(appPermission({ appPermissions: { notepad: 'ask', discord: 'deny' } }, 'notepad'), 'ask')
  assert.equal(appPermission({ appPermissions: { notepad: 'ask', discord: 'deny' } }, 'discord'), 'deny')
  assert.equal(isOffline({ offlineMode: true }), true)
  assert.equal(isOffline({ offlineMode: false }), false)
  assert.ok(DANGEROUS_OPEN_EXTENSIONS.has('.exe'))
  assert.ok(DANGEROUS_OPEN_EXTENSIONS.has('.ps1'))
})

test('connections blocks cloud requests in offline mode and redacts secrets before send', async (t) => {
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'kai-150-broker-'))
  t.after(() => fs.rmSync(data, { recursive: true, force: true }))
  let offline = true
  const sent = []
  const logs = []
  const broker = createConnections({
    data,
    safeStorage: {
      isEncryptionAvailable: () => true,
      encryptString: () => Buffer.from('enc'),
      decryptString: () => 'dummy-key',
    },
    cloud: {
      providers: [{ id: 'openai', name: 'OpenAI', model: 'm1', models: ['m1'], vision: true }],
      listModels: async () => ['m1'],
      chat: async (_p, _k, _m, args) => { sent.push(args); return 'ok' },
    },
    post: () => {},
    confirm: async () => true,
    isOffline: () => offline,
    canRedact: () => true,
    logAccess: (entry) => logs.push(entry),
  })
  await broker.route('providerSave', { provider: 'openai', key: 'dummy-key' })
  await assert.rejects(broker.route('cloudChat', { provider: 'openai', model: 'm1', text: 'hi' }), /Offline mode/)
  await assert.rejects(broker.route('providerModels', { provider: 'openai' }), /Offline mode/)
  assert.equal(sent.length, 0)

  offline = false
  await broker.route('cloudChat', {
    provider: 'openai',
    model: 'm1',
    text: 'Check this key sk-proj-abcdefghijklmnopqrstuvwxyz1234',
  })
  assert.equal(sent.length, 1)
  assert.doesNotMatch(sent[0].text, /sk-proj-/)
  assert.match(sent[0].text, /\[REDACTED_KEY\]/)
  assert.equal(logs.at(-1).redacted, 1)
  assert.doesNotMatch(JSON.stringify(logs), /sk-proj-/)
})
