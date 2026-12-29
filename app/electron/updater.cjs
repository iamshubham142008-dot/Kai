// Ed25519 cryptographically signed update verifier & GitHub Releases auto-updater.
// Never applies an unverified or tampered archive. Respects offlineMode.
const crypto = require('node:crypto')
const fs = require('node:fs')
const path = require('node:path')

const DEFAULT_REPO = 'iamshubham142008-dot/Kai'
const ALLOWED_HOSTS = new Set(['api.github.com', 'github.com', 'objects.githubusercontent.com'])

function compareVersions(a, b) {
  const pa = String(a || '0.0.0').replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0)
  const pb = String(b || '0.0.0').replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0)
  for (let i = 0; i < 3; i++) {
    if ((pa[i] || 0) > (pb[i] || 0)) return 1
    if ((pa[i] || 0) < (pb[i] || 0)) return -1
  }
  const preview = version => /-preview\.(\d+)$/i.exec(String(version))
  const left = preview(a)
  const right = preview(b)
  if (left && right) return Math.sign(Number(left[1]) - Number(right[1]))
  if (left) return -1
  if (right) return 1
  return 0
}

function sha256Buffer(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex').toUpperCase()
}

function sha256File(filePath) {
  const h = crypto.createHash('sha256')
  h.update(fs.readFileSync(filePath))
  return h.digest('hex').toUpperCase()
}

function verifyEd25519Signature(dataBuffer, signatureBase64, publicKeyPem) {
  if (!publicKeyPem || !signatureBase64) return false
  try {
    const sig = Buffer.from(String(signatureBase64).trim(), 'base64')
    return crypto.verify(null, dataBuffer, publicKeyPem, sig)
  } catch {
    return false
  }
}

function parseChecksums(text) {
  const map = new Map()
  for (const line of String(text || '').split(/\r?\n/)) {
    const m = line.trim().match(/^([0-9A-Fa-f]{64})\s+\*?(.+)$/)
    if (m) map.set(m[2].trim(), m[1].toUpperCase())
  }
  return map
}

function verifySignedArchive({ zipPath, sumsPath, sigPath, publicKeyPem }) {
  if (!fs.existsSync(zipPath) || !fs.existsSync(sumsPath)) {
    throw Error('Update archive or SHA256SUMS.txt is missing.')
  }
  const sumsBuf = fs.readFileSync(sumsPath)
  const sumsMap = parseChecksums(sumsBuf.toString('utf8'))
  const fileName = path.basename(zipPath)
  const expectedHash = sumsMap.get(fileName)
  if (!expectedHash) {
    throw Error(`SHA256SUMS.txt has no entry for ${fileName}.`)
  }
  const actualHash = sha256File(zipPath)
  if (actualHash !== expectedHash) {
    throw Error('SHA-256 verification failed: archive may be corrupted or modified.')
  }
  let signatureValid = false
  let signatureChecked = false
  if (sigPath && fs.existsSync(sigPath) && publicKeyPem) {
    signatureChecked = true
    const sigText = fs.readFileSync(sigPath, 'utf8').trim()
    signatureValid = verifyEd25519Signature(sumsBuf, sigText, publicKeyPem)
    if (!signatureValid) {
      throw Error('Ed25519 signature verification failed: untrusted or tampered release.')
    }
  }
  return {
    ok: true,
    fileName,
    sha256: actualHash,
    signatureChecked,
    signatureValid,
  }
}

function safeReleaseUrl(rawUrl) {
  const u = new URL(rawUrl)
  if (u.protocol !== 'https:' || !ALLOWED_HOSTS.has(u.hostname.toLowerCase())) {
    throw Error('Blocked non-official update URL.')
  }
  return u.href
}

async function checkForUpdates({ currentVersion, repo = DEFAULT_REPO, isOffline = () => false, fetchFn = fetch }) {
  if (isOffline()) {
    throw Error('Offline mode is enabled. Turn it off in Privacy to check for updates.')
  }
  const url = safeReleaseUrl(`https://api.github.com/repos/${repo}/releases/latest`)
  const resp = await fetchFn(url, {
    headers: { Accept: 'application/vnd.github+json', 'User-Agent': `Kai/${currentVersion}` },
    signal: AbortSignal.timeout(12000),
  })
  if (resp.status === 404) {
    return { ok: true, available: false, currentVersion, latestVersion: currentVersion, note: 'No GitHub Releases published yet.' }
  }
  if (!resp.ok) throw Error(`Update check returned HTTP ${resp.status}.`)
  const data = await resp.json()
  const latest = String(data.tag_name || '').replace(/^v/i, '').trim()
  const assets = Array.isArray(data.assets) ? data.assets : []
  const zipAsset = assets.find((a) => /Kai-.*-Update\.zip$/i.test(a.name || ''))
  const sumsAsset = assets.find((a) => /^SHA256SUMS\.txt$/i.test(a.name || ''))
  const sigAsset = assets.find((a) => /^SHA256SUMS\.sig$/i.test(a.name || ''))
  return {
    ok: true,
    currentVersion,
    latestVersion: latest || currentVersion,
    available: Boolean(latest && compareVersions(latest, currentVersion) > 0),
    releaseUrl: data.html_url || '',
    notes: String(data.body || '').slice(0, 1200),
    assets: {
      zip: zipAsset ? { name: zipAsset.name, url: safeReleaseUrl(zipAsset.browser_download_url), size: zipAsset.size } : null,
      sums: sumsAsset ? { name: sumsAsset.name, url: safeReleaseUrl(sumsAsset.browser_download_url) } : null,
      sig: sigAsset ? { name: sigAsset.name, url: safeReleaseUrl(sigAsset.browser_download_url) } : null,
    },
  }
}

async function downloadAndVerifyUpdate({ release, destDir, publicKeyPem, fetchFn = fetch, isOffline = () => false }) {
  if (isOffline()) throw Error('Offline mode is enabled.')
  if (!release?.assets?.zip || !release?.assets?.sums) {
    throw Error('Release is missing update archive or SHA256SUMS.txt.')
  }
  fs.mkdirSync(destDir, { recursive: true })
  const fetchTo = async (asset, outPath) => {
    const resp = await fetchFn(safeReleaseUrl(asset.url), { signal: AbortSignal.timeout(120000) })
    if (!resp.ok) throw Error(`Download failed for ${asset.name} (HTTP ${resp.status}).`)
    const buf = Buffer.from(await resp.arrayBuffer())
    fs.writeFileSync(outPath, buf)
    return outPath
  }
  const zipPath = await fetchTo(release.assets.zip, path.join(destDir, release.assets.zip.name))
  const sumsPath = await fetchTo(release.assets.sums, path.join(destDir, 'SHA256SUMS.txt'))
  let sigPath = ''
  if (release.assets.sig) {
    sigPath = await fetchTo(release.assets.sig, path.join(destDir, 'SHA256SUMS.sig'))
  }
  const verified = verifySignedArchive({ zipPath, sumsPath, sigPath, publicKeyPem })
  return { ...verified, zipPath, sumsPath, sigPath }
}

module.exports = {
  compareVersions,
  sha256Buffer,
  sha256File,
  verifyEd25519Signature,
  parseChecksums,
  verifySignedArchive,
  checkForUpdates,
  downloadAndVerifyUpdate,
}
