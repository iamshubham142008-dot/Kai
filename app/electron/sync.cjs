// Opt-in local-network (LAN) Phone & Cross-Device Companion Sync Server + Mobile PWA.
// Zero third-party cloud server: syncs directly over your home Wi-Fi with pairing-code auth,
// rate limiting, and token verification. Also supports AES-256-GCM encrypted .kaisync bundles.
const http = require('node:http')
const os = require('node:os')
const crypto = require('node:crypto')

function lanAddresses() {
  const out = []
  const ifaces = os.networkInterfaces()
  for (const list of Object.values(ifaces)) {
    for (const info of list || []) {
      if (info.family === 'IPv4' && !info.internal && !info.address.startsWith('169.254.')) {
        out.push(info.address)
      }
    }
  }
  return [...new Set(out)]
}

function makeCode() {
  return String(crypto.randomInt(100000, 999999))
}

function encryptBundle(obj, passphrase) {
  const pass = String(passphrase || '')
  if (pass.length < 6) throw Error('Use a passphrase of at least 6 characters.')
  const salt = crypto.randomBytes(16)
  const iv = crypto.randomBytes(12)
  const key = crypto.scryptSync(pass, salt, 32)
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv)
  const payload = Buffer.from(JSON.stringify(obj), 'utf8')
  const ct = Buffer.concat([cipher.update(payload), cipher.final()])
  const tag = cipher.getAuthTag()
  return JSON.stringify({
    format: 'kai-sync-v1',
    salt: salt.toString('base64'),
    iv: iv.toString('base64'),
    tag: tag.toString('base64'),
    data: ct.toString('base64'),
  }, null, 2)
}

function decryptBundle(rawJson, passphrase) {
  const pass = String(passphrase || '')
  if (pass.length < 6) throw Error('Enter the bundle passphrase.')
  let env
  try { env = JSON.parse(rawJson) } catch { throw Error('Invalid .kaisync bundle.') }
  if (env?.format !== 'kai-sync-v1' || !env.salt || !env.iv || !env.tag || !env.data) {
    throw Error('Unsupported sync bundle format.')
  }
  const key = crypto.scryptSync(pass, Buffer.from(env.salt, 'base64'), 32)
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(env.iv, 'base64'))
  decipher.setAuthTag(Buffer.from(env.tag, 'base64'))
  try {
    const plain = Buffer.concat([
      decipher.update(Buffer.from(env.data, 'base64')),
      decipher.final(),
    ])
    return JSON.parse(plain.toString('utf8'))
  } catch {
    throw Error('Wrong passphrase or corrupted sync bundle.')
  }
}

const PWA_MANIFEST = JSON.stringify({
  name: 'Kai Companion',
  short_name: 'Kai',
  start_url: '/',
  display: 'standalone',
  background_color: '#180a14',
  theme_color: '#180a14',
})

const PWA_HTML = `<!doctype html>
<html lang="en">
<head>
<meta charset="UTF-8"/>
<meta name="viewport" content="width=device-width,initial-scale=1"/>
<meta name="theme-color" content="#180a14"/>
<link rel="manifest" href="/manifest.json"/>
<title>Kai Companion Sync</title>
<style>
  *{box-sizing:border-box}
  body{margin:0;padding:16px;font-family:system-ui,-apple-system,sans-serif;background:#180a14;color:#fbf2ef;min-height:100vh}
  .card{background:rgba(54,27,43,.72);border:1px solid rgba(255,224,215,.16);border-radius:16px;padding:14px;margin-bottom:12px}
  h1{margin:0 0 6px;font-size:20px}h2{margin:0 0 8px;font-size:14px;color:#ffc2a1}
  input,select,button{font:inherit;border-radius:10px;padding:10px 12px;border:1px solid rgba(255,224,215,.2)}
  input,select{width:100%;background:rgba(0,0,0,.3);color:#fff;margin-bottom:8px}
  button{background:linear-gradient(135deg,#ffc2a1,#f29ab8);color:#26121f;font-weight:700;border:0;cursor:pointer}
  button.soft{background:rgba(255,255,255,.08);color:#fff;border:1px solid rgba(255,224,215,.18);padding:6px 10px;font-size:12px}
  .row{display:flex;justify-content:space-between;align-items:center;gap:8px;padding:8px 0;border-bottom:1px solid rgba(255,224,215,.08)}
  .row:last-child{border-bottom:0}.muted{font-size:12px;color:#c7aab7}
  [hidden]{display:none!important}
</style>
</head>
<body>
  <div id="pair-view" class="card">
    <h1>Kai Companion</h1>
    <p class="muted">Enter the 6-digit pairing code shown in Kai Desktop → Sync.</p>
    <input id="code" inputmode="numeric" maxlength="6" placeholder="123456"/>
    <button id="pair-btn" type="button">Pair with PC</button>
    <p id="pair-err" class="muted"></p>
  </div>
  <div id="app-view" hidden>
    <div class="card">
      <div class="row"><h1>Kai Companion</h1><button id="refresh-btn" class="soft" type="button">Sync now</button></div>
      <div id="brief-line" class="muted"></div>
    </div>
    <div class="card">
      <h2>Add Note / Task / Reminder</h2>
      <select id="kind"><option>Note</option><option>Task</option><option>Reminder</option></select>
      <input id="text" placeholder="Type something to save to your PC…"/>
      <button id="add-btn" type="button">Save &amp; Sync</button>
    </div>
    <div class="card"><h2>Tasks &amp; Notes</h2><div id="rows"></div></div>
    <div class="card"><h2>Recent Conversations</h2><div id="chats"></div></div>
  </div>
<script>
let token = localStorage.getItem('kaiSyncToken') || '';
const $ = id => document.getElementById(id);
const api = async (p, opts={}) => {
  const r = await fetch(p, { ...opts, headers: { 'Content-Type':'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) } });
  const j = await r.json();
  if (!r.ok) throw Error(j.error || 'Sync failed');
  return j;
};
function render(data){
  $('pair-view').hidden = true; $('app-view').hidden = false;
  $('brief-line').textContent = (data.briefing?.tasks||0) + ' open tasks · ' + (data.briefing?.reminders||0) + ' reminders · Last sync ' + new Date().toLocaleTimeString();
  const rw = $('rows'); rw.innerHTML = '';
  (data.rows||[]).slice(0,30).forEach(r => {
    const d = document.createElement('div'); d.className = 'row';
    const s = document.createElement('div'); s.textContent = '[' + r.kind + '] ' + r.text + (r.done ? ' ✓' : '');
    const b = document.createElement('button'); b.className = 'soft'; b.textContent = r.done ? 'Undo' : 'Done';
    b.onclick = async () => { await api('/api/toggle', { method:'POST', body: JSON.stringify({ id: r.id, done: !r.done }) }); load(); };
    d.append(s, b); rw.appendChild(d);
  });
  const ch = $('chats'); ch.innerHTML = '';
  (data.messages||[]).slice(-10).reverse().forEach(m => {
    const d = document.createElement('div'); d.className = 'row';
    const s = document.createElement('div'); s.className = 'muted';
    s.textContent = (m.role === 'user' ? 'You: ' : 'Kai: ') + (m.content || '').slice(0, 180);
    d.appendChild(s); ch.appendChild(d);
  });
}
async function load(){
  try { render(await api('/api/state')); }
  catch { token = ''; localStorage.removeItem('kaiSyncToken'); $('pair-view').hidden = false; $('app-view').hidden = true; }
}
$('pair-btn').onclick = async () => {
  try {
    const res = await api('/api/pair', { method:'POST', body: JSON.stringify({ code: $('code').value.trim() }) });
    token = res.token; localStorage.setItem('kaiSyncToken', token); load();
  } catch (e) { $('pair-err').textContent = e.message; }
};
$('add-btn').onclick = async () => {
  const txt = $('text').value.trim(); if (!txt) return;
  await api('/api/save', { method:'POST', body: JSON.stringify({ kind: $('kind').value, text: txt }) });
  $('text').value = ''; load();
};
$('refresh-btn').onclick = load;
if (token) load();
</script>
</body>
</html>`

function createSyncServer({ getState, saveItem, toggleItem, isOffline, logAccess }) {
  let server = null
  let port = 0
  let pairingCode = ''
  let codeExpires = 0
  let failedAttempts = 0
  const tokens = new Map() // token -> { name, pairedAt }

  function rotateCode() {
    pairingCode = makeCode()
    codeExpires = Date.now() + 5 * 60 * 1000
    failedAttempts = 0
    return pairingCode
  }

  function status() {
    const addrs = lanAddresses()
    return {
      running: Boolean(server && server.listening),
      port,
      urls: server && server.listening ? addrs.map((ip) => `http://${ip}:${port}`) : [],
      localUrl: server && server.listening ? `http://127.0.0.1:${port}` : '',
      pairingCode: server && server.listening ? pairingCode : '',
      expiresAt: codeExpires,
      pairedDevices: tokens.size,
    }
  }

  function readBody(req) {
    return new Promise((resolve, reject) => {
      let buf = ''
      req.on('data', (chunk) => {
        buf += chunk
        if (buf.length > 65536) {
          reject(Error('Body too large'))
          req.destroy()
        }
      })
      req.on('end', () => {
        try { resolve(buf ? JSON.parse(buf) : {}) }
        catch { reject(Error('Invalid JSON')) }
      })
      req.on('error', reject)
    })
  }

  function json(res, code, obj) {
    res.writeHead(code, {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    })
    res.end(JSON.stringify(obj))
  }

  function authed(req) {
    const auth = String(req.headers.authorization || '')
    if (!auth.startsWith('Bearer ')) return false
    const tok = auth.slice(7).trim()
    return tokens.has(tok)
  }

  async function start({ requestedPort = 0 } = {}) {
    if (isOffline?.() === true) {
      throw Error('Offline mode is enabled. Disable Offline mode in Privacy to start Phone Sync.')
    }
    if (server && server.listening) return status()
    rotateCode()
    server = http.createServer(async (req, res) => {
      try {
        const url = new URL(req.url || '/', 'http://localhost')
        if (req.method === 'GET' && url.pathname === '/') {
          res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' })
          res.end(PWA_HTML)
          return
        }
        if (req.method === 'GET' && url.pathname === '/manifest.json') {
          res.writeHead(200, { 'Content-Type': 'application/manifest+json' })
          res.end(PWA_MANIFEST)
          return
        }
        if (req.method === 'POST' && url.pathname === '/api/pair') {
          const body = await readBody(req)
          if (Date.now() > codeExpires) {
            rotateCode()
            return json(res, 403, { error: 'Pairing code expired — check Kai Desktop for the new code.' })
          }
          if (String(body.code || '').trim() !== pairingCode) {
            failedAttempts++
            if (failedAttempts >= 5) rotateCode()
            return json(res, 403, { error: 'Invalid pairing code.' })
          }
          const tok = crypto.randomBytes(32).toString('base64url')
          tokens.set(tok, { pairedAt: Date.now() })
          logAccess?.({ category: 'sync', target: 'Phone companion', detail: 'Paired new device over local Wi-Fi', local: true })
          rotateCode()
          return json(res, 200, { token: tok })
        }
        if (!authed(req)) return json(res, 401, { error: 'Pair this device first.' })
        if (req.method === 'GET' && url.pathname === '/api/state') {
          const data = await getState()
          return json(res, 200, data)
        }
        if (req.method === 'POST' && url.pathname === '/api/save') {
          const body = await readBody(req)
          const kind = ['Note', 'Task', 'Reminder'].includes(body.kind) ? body.kind : 'Note'
          const text = String(body.text || '').trim().slice(0, 4000)
          if (!text) return json(res, 400, { error: 'Enter text.' })
          await saveItem({ kind, text, due: Number(body.due || 0) || (kind === 'Reminder' ? Date.now() + 3600000 : 0) })
          logAccess?.({ category: 'sync', target: 'Phone companion', detail: `Synced new ${kind.toLowerCase()}`, local: true })
          return json(res, 200, { ok: true })
        }
        if (req.method === 'POST' && url.pathname === '/api/toggle') {
          const body = await readBody(req)
          if (!body.id) return json(res, 400, { error: 'Missing item id.' })
          await toggleItem(body.id, Boolean(body.done))
          return json(res, 200, { ok: true })
        }
        return json(res, 404, { error: 'Not found' })
      } catch (err) {
        return json(res, 500, { error: err.message || 'Sync error' })
      }
    })
    await new Promise((resolve, reject) => {
      server.once('error', reject)
      server.listen(requestedPort || 0, '0.0.0.0', () => {
        port = server.address().port
        resolve()
      })
    })
    logAccess?.({ category: 'sync', target: 'LAN Sync server', detail: `Started on port ${port}`, local: true })
    return status()
  }

  async function stop() {
    if (!server) return status()
    const s = server
    server = null
    port = 0
    tokens.clear()
    await new Promise((resolve) => s.close(() => resolve()))
    return status()
  }

  return { start, stop, status, rotateCode, encryptBundle, decryptBundle }
}

module.exports = { createSyncServer, encryptBundle, decryptBundle, lanAddresses }
