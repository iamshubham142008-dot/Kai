const { test } = require('node:test')
const assert = require('node:assert/strict')
const crypto = require('node:crypto')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { createSyncServer, encryptBundle, decryptBundle } = require('../app/electron/sync.cjs')
const { compareVersions, sha256File, verifySignedArchive, checkForUpdates } = require('../app/electron/updater.cjs')

test('LAN sync server serves PWA, enforces pairing code, and syncs bidirectionally', async (t) => {
  const rows = [{ id: 1, kind: 'Task', text: 'Finish homework', done: false }]
  let offline = true
  const srv = createSyncServer({
    isOffline: () => offline,
    getState: async () => ({ rows, messages: [{ role: 'user', content: 'hi' }], briefing: { tasks: 1, reminders: 0 } }),
    saveItem: async (item) => { rows.push({ id: rows.length + 1, ...item, done: false }) },
    toggleItem: async (id, done) => {
      const r = rows.find((x) => String(x.id) === String(id))
      if (r) r.done = done
    },
  })
  t.after(() => srv.stop())

  await assert.rejects(srv.start(), /Offline mode/)
  offline = false
  const st = await srv.start()
  assert.equal(st.running, true)
  assert.match(st.pairingCode, /^\d{6}$/)

  const base = st.localUrl
  const pwa = await fetch(base + '/')
  assert.equal(pwa.status, 200)
  assert.match(await pwa.text(), /Kai Companion/)

  const unauth = await fetch(base + '/api/state')
  assert.equal(unauth.status, 401)

  const badPair = await fetch(base + '/api/pair', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code: '000000' }),
  })
  assert.equal(badPair.status, 403)

  const goodPair = await fetch(base + '/api/pair', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code: st.pairingCode }),
  })
  assert.equal(goodPair.status, 200)
  const { token } = await goodPair.json()
  assert.ok(token)

  const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }
  const saveRes = await fetch(base + '/api/save', {
    method: 'POST', headers, body: JSON.stringify({ kind: 'Note', text: 'From phone' }),
  })
  assert.equal(saveRes.status, 200)
  const togRes = await fetch(base + '/api/toggle', {
    method: 'POST', headers, body: JSON.stringify({ id: 1, done: true }),
  })
  assert.equal(togRes.status, 200)

  const state = await (await fetch(base + '/api/state', { headers })).json()
  assert.equal(state.rows.length, 2)
  assert.equal(state.rows[0].done, true)
  assert.equal(state.rows[1].text, 'From phone')
})

test('encrypted .kaisync bundle round-trips with AES-256-GCM and rejects wrong passphrase', () => {
  const secret = encryptBundle({ rows: [{ kind: 'Note', text: 'Private note' }] }, 'strong-pass-123')
  assert.doesNotMatch(secret, /Private note/)
  const out = decryptBundle(secret, 'strong-pass-123')
  assert.equal(out.rows[0].text, 'Private note')
  assert.throws(() => decryptBundle(secret, 'wrong-pass-123'), /Wrong passphrase/)
})

test('updater verifies Ed25519 signature + SHA-256 and rejects tampered archives', async (t) => {
  assert.equal(compareVersions('1.8.0', '1.7.0'), 1)
  assert.equal(compareVersions('1.7.0', '1.7.0'), 0)
  assert.equal(compareVersions('1.6.9', '1.7.0'), -1)

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kai-upd-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519')
  const pubPem = publicKey.export({ type: 'spki', format: 'pem' })

  const zipPath = path.join(dir, 'Kai-1.8.0-Update.zip')
  fs.writeFileSync(zipPath, 'mock-archive-content-v1')
  const hash = sha256File(zipPath)
  const sumsPath = path.join(dir, 'SHA256SUMS.txt')
  fs.writeFileSync(sumsPath, `${hash}  Kai-1.8.0-Update.zip\n`)
  const sig = crypto.sign(null, fs.readFileSync(sumsPath), privateKey).toString('base64')
  const sigPath = path.join(dir, 'SHA256SUMS.sig')
  fs.writeFileSync(sigPath, sig)

  const ok = verifySignedArchive({ zipPath, sumsPath, sigPath, publicKeyPem: pubPem })
  assert.equal(ok.ok, true)
  assert.equal(ok.signatureValid, true)

  // Tamper archive
  fs.writeFileSync(zipPath, 'tampered-archive!')
  assert.throws(() => verifySignedArchive({ zipPath, sumsPath, sigPath, publicKeyPem: pubPem }), /SHA-256 verification failed/)

  // Restore archive, tamper checksum/sig
  fs.writeFileSync(zipPath, 'mock-archive-content-v1')
  fs.writeFileSync(sumsPath, `${hash}  Kai-1.8.0-Update.zip\n# tampered\n`)
  assert.throws(() => verifySignedArchive({ zipPath, sumsPath, sigPath, publicKeyPem: pubPem }), /Ed25519 signature verification failed/)

  await assert.rejects(checkForUpdates({ currentVersion: '1.7.0', isOffline: () => true }), /Offline mode/)
  const check = await checkForUpdates({
    currentVersion: '1.7.0',
    fetchFn: async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        tag_name: 'v1.8.0',
        html_url: 'https://github.com/iamshubham142008-dot/Kai/releases/tag/v1.8.0',
        body: 'Notes',
        assets: [
          { name: 'Kai-1.8.0-Update.zip', browser_download_url: 'https://github.com/iamshubham142008-dot/Kai/releases/download/v1.8.0/Kai-1.8.0-Update.zip', size: 100 },
          { name: 'SHA256SUMS.txt', browser_download_url: 'https://github.com/iamshubham142008-dot/Kai/releases/download/v1.8.0/SHA256SUMS.txt' },
        ],
      }),
    }),
  })
  assert.equal(check.available, true)
  assert.equal(check.latestVersion, '1.8.0')
})
