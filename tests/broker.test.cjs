const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { createConnections } = require('../app/electron/connections.cjs')

const prompt = { provider: 'one', model: 'one-chat', text: 'Help me plan.' }
const key = 'mock-credential'
const image = 'dGVzdC1pbWFnZQ=='
const privateNotes = 'A note saved on this device.'

async function fixture(t, options = {}) {
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'kai-broker-'))
  t.after(() => fs.rmSync(data, { recursive: true, force: true }))
  const requests = []
  const broker = createConnections({
    data,
    safeStorage: {
      isEncryptionAvailable: () => true,
      encryptString: () => Buffer.from('mock-ciphertext'),
      decryptString: () => key,
    },
    cloud: {
      providers: ['one', 'two'].map((id) => ({
        id,
        name: `Provider ${id}`,
        model: `${id}-chat`,
        models: [`${id}-chat`],
        vision: true,
      })),
      chat: async (provider, _key, _model, args) => {
        requests.push({ provider, args })
        return 'answer'
      },
    },
    post: () => {},
    confirm: () => assert.fail('Unexpected image prompt'),
    ...options,
  })
  await broker.route('providerSave', { provider: prompt.provider, key })
  return { ...broker, requests }
}

test('every cloud image awaits confirmation naming its provider', async (t) => {
  const confirmations = []
  const { route, requests } = await fixture(t, {
    confirm: (message, detail, signal) => new Promise((resolve) => {
      confirmations.push({ message, detail, signal, resolve })
    }),
  })

  const attachment = route('cloudChat', { ...prompt, image }, 'attachment')
  assert.match(confirmations[0].message, /Provider one/)
  assert.match(confirmations[0].detail, /Provider one/)
  assert.equal(requests.length, 0)
  confirmations[0].resolve(true)
  assert.equal(await attachment, 'answer')

  await route('providerSave', { provider: 'two', key })
  const task = {
    ...prompt,
    provider: 'two',
    model: 'two-chat',
    image,
    task: true,
    task_mode: 'plan',
    skipConfirm: true,
  }
  const declinedFrame = route('cloudChat', task, 'declined-frame')
  assert.match(confirmations[1].message, /Provider two/)
  assert.match(confirmations[1].detail, /task prompt.*Provider two/)
  assert.equal(requests.length, 1)
  confirmations[1].resolve(false)
  await assert.rejects(declinedFrame, /^Error: Cancelled$/)
  assert.equal(requests.length, 1)

  const approvedFrame = route('cloudChat', task, 'approved-frame')
  assert.match(confirmations[2].message, /Provider two/)
  assert.equal(requests.length, 1)
  confirmations[2].resolve()
  assert.equal(await approvedFrame, 'answer')
  assert.deepEqual(requests.map(({ provider, args }) => [provider, args.image]), [
    ['one', image], ['two', image],
  ])
  assert.equal(requests[1].args.task_mode, 'plan')
})

test('Stop cancels an image request before an outstanding approval resolves', { timeout: 2000 }, async (t) => {
  let finishApproval
  let approvalSignal
  let lookupCount = 0
  const { route, stop, requests } = await fixture(t, {
    confirm: (_message, _detail, signal) => new Promise((resolve) => {
      approvalSignal = signal
      finishApproval = resolve
    }),
    canShareContextNotes: () => true,
    getContextNotes: () => { lookupCount++ },
  })

  const request = route('cloudChat', { ...prompt, image }, 'image')
  assert.equal(lookupCount, 0)
  stop()
  assert.equal(approvalSignal.aborted, true)
  await assert.rejects(request, /^Error: Cancelled$/)
  finishApproval(true)
  await new Promise(setImmediate)
  assert.equal(lookupCount, 0)
  assert.equal(requests.length, 0)
})

const cancelWhileLookingUpNotes = [
  ['Stop', ({ stop }) => stop()],
  ['request cancellation', ({ cancel }) => assert.equal(cancel('notes'), true)],
  ['switching to Local', ({ route }) => route('providerLocal')],
  ['switching providers', ({ route }) => route('providerSave', { provider: 'two', key })],
  ['deleting the provider', ({ route }) => route('providerDelete', { provider: 'one' })],
]

for (const [action, cancelLookup] of cancelWhileLookingUpNotes) {
  test(`${action} cancels a chat waiting for notes`, { timeout: 2000 }, async (t) => {
    let finishLookup
    let lookupSignal
    const broker = await fixture(t, {
      canShareContextNotes: () => true,
      getContextNotes: (_query, signal) => new Promise((resolve) => {
        lookupSignal = signal
        finishLookup = resolve
      }),
    })

    const request = broker.route('cloudChat', prompt, 'notes')
    const rejected = assert.rejects(request, /^Error: Cancelled$/)
    await cancelLookup(broker)
    assert.equal(lookupSignal.aborted, true)
    await rejected
    finishLookup(privateNotes)
    await new Promise(setImmediate)
    assert.equal(broker.requests.length, 0)
  })
}

test('cloud context excludes renderer state and only carries opted-in local notes', async (t) => {
  let optedIn = false
  let lookupCount = 0
  const { route, requests } = await fixture(t, {
    canShareContextNotes: () => optedIn,
    getContextNotes: (query) => {
      assert.equal(query, prompt.text)
      lookupCount++
      return privateNotes
    },
  })
  const context = {
    summary: 'Private conversation summary',
    working: 'Private workspace state',
    notes: 'Renderer notes',
  }
  const history = [{ role: 'assistant', content: 'Scoped previous reply' }]

  await route('cloudChat', { ...prompt, context, history })
  assert.equal(requests[0].args.context, undefined)
  assert.deepEqual(requests[0].args.history, history)
  assert.equal(lookupCount, 0)

  optedIn = true
  await route('cloudChat', { ...prompt, context })
  assert.deepEqual(requests[1].args.context, { notes: privateNotes })
  assert.equal(lookupCount, 1)

  await route('cloudChat', { ...prompt, context, task: true })
  await route('cloudChat', { ...prompt, context, draft: true })
  assert.equal(requests[2].args.context, undefined)
  assert.equal(requests[3].args.context, undefined)
  assert.equal(lookupCount, 1)
})

test('revoking notes sharing during retrieval removes notes from the outgoing payload', async (t) => {
  let optedIn = true
  let finishLookup
  const { route, requests } = await fixture(t, {
    canShareContextNotes: () => optedIn,
    getContextNotes: () => new Promise((resolve) => { finishLookup = resolve }),
  })
  const request = route('cloudChat', prompt)
  optedIn = false
  finishLookup(privateNotes)
  await request
  assert.equal(requests[0].args.context, undefined)
})

test('note-derived requests require an active opt-in at dispatch', async (t) => {
  let optedIn = true
  let finishApproval
  const { route, requests } = await fixture(t, {
    canShareContextNotes: () => optedIn,
    confirm: () => new Promise((resolve) => { finishApproval = resolve }),
  })
  const request = { ...prompt, text: privateNotes, requiresCloudMemory: true }
  const pending = route('cloudChat', { ...request, image })
  optedIn = false
  finishApproval(true)
  await assert.rejects(pending, /Sharing saved notes with cloud AI is disabled/)
  await assert.rejects(route('cloudChat', request), /Sharing saved notes with cloud AI is disabled/)
  assert.equal(requests.length, 0)

  optedIn = true
  await route('cloudChat', request)
  assert.equal(requests[0].args.text, privateNotes)
})
