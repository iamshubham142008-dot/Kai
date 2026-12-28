const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { createConnections } = require('../electron/connections.cjs')

const providers = [
  {
    id: 'one',
    name: 'Provider One',
    model: 'one-chat',
    models: ['one-chat'],
    vision: true,
  },
  {
    id: 'two',
    name: 'Provider Two',
    model: 'two-chat',
    models: ['two-chat'],
    vision: false,
  },
]
const key = 'test-only-api-key'

function fixture(t, overrides = {}) {
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'kai-connections-'))
  t.after(() => fs.rmSync(data, { recursive: true, force: true }))

  const encrypted = new Map()
  const network = []
  const events = []
  const options = {
    data,
    safeStorage: {
      isEncryptionAvailable: () => true,
      encryptString: (value) => {
        const cipher = Buffer.from(`mock-protected-${encrypted.size + 1}`)
        encrypted.set(cipher.toString('base64'), value)
        return cipher
      },
      decryptString: (cipher) => encrypted.get(cipher.toString('base64')),
    },
    post: (event) => events.push(event),
    confirm: async () => {},
    ...overrides,
    cloud: {
      providers,
      listModels: async (provider, credential) => {
        network.push({ provider, credential })
        return [`${provider}-listed`]
      },
      chat: async (provider, credential, model, args, _signal, onDelta) => {
        network.push({ provider, credential, model, args })
        onDelta('answer')
        return 'answer'
      },
      ...overrides.cloud,
    },
  }
  return {
    ...createConnections(options),
    options,
    network,
    events,
    encrypted,
    file: path.join(data, 'connections.json'),
  }
}

test('starts local and uses protected storage for an explicitly saved connection', async (t) => {
  const { route, options, network, encrypted, file } = fixture(t)
  assert.deepEqual(await route('providers'), {
    active: 'local',
    providers: providers.map((provider) => ({ ...provider, textOnly: [], hasKey: false })),
  })
  assert.equal(fs.existsSync(file), false)
  assert.equal(
    (await route('providerSave', { provider: 'one', model: 'one-custom', key }))
      .active,
    'one',
  )
  assert.equal(encrypted.size, 1)
  assert.equal(fs.readFileSync(file, 'utf8').includes(key), false)
  assert.equal(JSON.stringify(await route('providers')).includes(key), false)

  await route('providerSave', {
    provider: 'one',
    model: 'one-changed',
    key: ' ',
  })
  assert.equal(encrypted.size, 1)
  assert.equal((await route('providerLocal')).active, 'local')
  const reopened = createConnections(options)
  const saved = await reopened.route('providers')
  assert.equal(saved.active, 'local')
  assert.equal(saved.providers[0].model, 'one-changed')
  assert.equal(saved.providers[0].hasKey, true)
  assert.equal(
    (await reopened.route('providerSave', { provider: 'one' })).active,
    'one',
  )
  assert.equal(network.length, 0)

  const removed = await reopened.route('providerDelete', { provider: 'one' })
  assert.equal(removed.active, 'local')
  assert.equal(removed.providers[0].hasKey, false)
  assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')).providers, {})
})

test('only lists models on request and uses an unsaved key for one list call', async (t) => {
  const { route, network, file } = fixture(t)
  await assert.rejects(
    route('providerModels', { provider: 'one' }),
    /Enter an API key/,
  )
  assert.deepEqual(await route('providerModels', { provider: 'one', key }), [
    'one-listed',
  ])
  assert.deepEqual(network, [{ provider: 'one', credential: key }])
  assert.equal((await route('providers')).active, 'local')
  assert.equal(fs.existsSync(file), false)

  await route('providerSave', { provider: 'one', key })
  await route('providerSave', { provider: 'two', key: 'test-only-second-key' })
  assert.deepEqual(await route('providerModels', { provider: 'one' }), [
    'one-listed',
  ])
  assert.equal(network[1].credential, key)
  assert.equal((await route('providers')).active, 'two')
})

test('chat validates the active provider and model and streams deltas with its request ID', async (t) => {
  const { route, network, events } = fixture(t)
  const args = { provider: 'one', model: 'one-chat', text: 'Prompt' }
  await assert.rejects(route('cloudChat', args), /active cloud provider/)
  await route('providerSave', { provider: 'one', key })
  await assert.rejects(
    route('cloudChat', { ...args, model: 'alternate' }),
    /active cloud provider/,
  )
  await assert.rejects(
    route('cloudChat', { ...args, provider: 'two' }),
    /active cloud provider/,
  )
  await assert.rejects(
    route('cloudChat', { ...args, provider: 'untrusted' }),
    /supported cloud provider/,
  )
  assert.equal(network.length, 0)

  const history = [{ role: 'assistant', content: 'Previous reply' }]
  assert.equal(
    await route('cloudChat', { ...args, history }, 'chat-id'),
    'answer',
  )
  assert.deepEqual(events, [{ id: 'chat-id', delta: 'answer' }])
  assert.deepEqual(network, [
    {
      provider: 'one',
      credential: key,
      model: 'one-chat',
      args: { text: 'Prompt', image: undefined, history, draft: false, task: false },
    },
  ])
})

test('each image request waits for native approval and respects unsupported vision and denial', async (t) => {
  const decisions = []
  const { route, network } = fixture(t, {
    confirm: (message, detail) =>
      new Promise((resolve) => decisions.push({ message, detail, resolve })),
  })
  const image = 'dGVzdC1pbWFnZQ=='
  await route('providerSave', { provider: 'two', key })
  await assert.rejects(
    route('cloudChat', { provider: 'two', model: 'two-chat', image }),
    /model that accepts images/,
  )
  assert.equal(decisions.length, 0)

  await route('providerSave', { provider: 'one', key })
  const args = { provider: 'one', model: 'one-chat', image }
  const refused = route('cloudChat', args, 'refused')
  assert.match(decisions[0].message, /Provider One/)
  assert.match(decisions[0].detail, /Provider One/)
  assert.equal(network.length, 0)
  decisions[0].resolve(false)
  await assert.rejects(refused, /^Error: Cancelled$/)
  assert.equal(network.length, 0)

  const approved = route('cloudChat', args, 'approved')
  assert.equal(network.length, 0)
  decisions[1].resolve()
  assert.equal(await approved, 'answer')
  assert.equal(network[0].args.image, image)

  const stale = route('cloudChat', args, 'stale')
  await route('providerLocal')
  decisions[2].resolve()
  await assert.rejects(stale, /^Error: Cancelled$/)
  assert.equal(network.length, 1)
})

test('protects against unavailable key encryption without writing or contacting a provider', async (t) => {
  const { route, options, network, file } = fixture(t)
  options.safeStorage.isEncryptionAvailable = () => false
  await assert.rejects(
    route('providerSave', { provider: 'one', key }),
    /key protection is unavailable/,
  )
  assert.equal(fs.existsSync(file), false)
  assert.equal(network.length, 0)
})

test('rejects an API key pasted into the model field before saving settings', async (t) => {
  const { route, file } = fixture(t)
  await assert.rejects(
    route('providerSave', { provider: 'one', model: key, key }),
    /model ID in the Model field/,
  )
  assert.equal(fs.existsSync(file), false)

  await route('providerSave', { provider: 'one', key })
  const contents = fs.readFileSync(file, 'utf8')
  await assert.rejects(
    route('providerSave', { provider: 'one', model: key }),
    /model ID in the Model field/,
  )
  assert.equal(fs.readFileSync(file, 'utf8'), contents)
})

test('cancels individual requests and all remaining requests at shutdown', async (t) => {
  const active = []
  const request = (signal, onDelta) =>
    new Promise((resolve) => {
      active.push({ signal, onDelta, resolve })
    })
  const { route, cancel, stop, events } = fixture(t, {
    cloud: {
      chat: (_provider, _key, _model, _args, signal, onDelta) =>
        request(signal, onDelta),
      listModels: (_provider, _key, signal) => request(signal),
    },
  })
  await route('providerSave', { provider: 'one', key })
  const args = { provider: 'one', model: 'one-chat', text: 'Prompt' }
  const first = route('cloudChat', args, 'first')
  const second = route('providerModels', { provider: 'one' }, 'second')
  assert.equal(cancel('missing'), false)
  assert.equal(cancel('first'), true)
  assert.equal(active[0].signal.aborted, true)
  assert.equal(active[1].signal.aborted, false)
  active[0].onDelta('late')
  active[0].resolve('late')
  await assert.rejects(first, /^Error: Cancelled$/)
  assert.deepEqual(events, [])

  stop()
  assert.equal(active[1].signal.aborted, true)
  active[1].resolve(['late'])
  await assert.rejects(second, /^Error: Cancelled$/)
})

test('blocks renderer-supplied notes/context and only injects opted-in notes from main-process getContextNotes', async (t) => {
  const { route, network } = fixture(t, {
    canShareContextNotes: () => true,
    getContextNotes: async (q) => `matched for ${q}`,
  })
  await route('providerSave', { provider: 'one', key })
  await route('cloudChat', {
    provider: 'one',
    model: 'one-chat',
    text: 'speed tip',
    context: { summary: 'earlier', working: '2x speed', notes: 'sneaky renderer note' },
  })
  assert.deepEqual(network[0].args.context, {
    notes: 'matched for speed tip',
  })
})
