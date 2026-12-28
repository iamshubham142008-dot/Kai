import { test } from 'node:test'
import assert from 'node:assert/strict'
import { modelContext, persistedMessages, pageOrigin, checkRequest } from '../app/dist/assets/privacy.js'

function reply(engine, content, extra = {}) {
  return { role: 'assistant', engine, question: 'question', content, modelReply: true, ...extra }
}

test('cloud history is opt-in per reply, bounded, and scoped to one provider and model', () => {
  const messages = [
    reply('alpha/model', 'old'),
    reply('alpha/model', 'one'),
    reply('alpha/model', 'two'),
    reply('alpha/model', 'three'),
    reply('beta/model', 'other provider'),
    reply('alpha/other', 'other model'),
    reply('local/model', 'local'),
    reply('alpha/model', 'legacy', { modelReply: undefined }),
    reply('alpha/model', 'incomplete', { error: true }),
    reply('alpha/model', 'private', { usedNotes: true }),
    { role: 'assistant', question: 'show my notes', content: 'saved note' }
  ]
  const context = modelContext(messages, 'alpha/model', true, false)
  assert.deepEqual(context.history.filter(m => m.role === 'assistant').map(m => m.content),
    ['one', 'two', 'three'])
  assert.equal(context.summary, '')
  assert.equal(context.requiresCloudMemory, false)
  const allowed = modelContext(messages, 'alpha/model', true, true)
  assert.equal(allowed.history.at(-1).content, 'private')
  assert.equal(allowed.requiresCloudMemory, true)
})

test('local summary only includes older turns belonging to the current model', () => {
  const messages = [reply('cloud/model', 'other'), ...Array.from({ length: 10 },
    (_, index) => reply('local/model', 'answer ' + index))]
  const context = modelContext(messages, 'local/model', false, false)
  assert.match(context.summary, /answer 0/)
  assert.doesNotMatch(context.summary, /other|answer 2/)
  assert.equal(context.history.length, 16)
})

test('ephemeral replies and image bytes do not persist', () => {
  const messages = [{ role: 'user', content: 'question', image: 'image-data' },
    { role: 'assistant', ephemeral: true, content: 'sensitive' }]
  assert.deepEqual(persistedMessages(messages), [{ role: 'user', content: 'question', hadImage: true }])
})

test('page references omit paths, queries and fragments', () => {
  assert.equal(pageOrigin('https://example.org/private?q=test#section'), 'https://example.org')
  assert.equal(pageOrigin('about:blank'), '')
  assert.equal(pageOrigin(''), '')
})

test('a stopped or superseded request cannot resume after a pending read', async () => {
  const state = { busy: 'task' }
  checkRequest(state, 'task')
  const afterRead = Promise.resolve().then(() => checkRequest(state, 'task'))
  state.cancelled = 'task'
  await assert.rejects(afterRead, /Stopped/)
  assert.throws(() => checkRequest({ busy: 'next' }, 'task'), /Stopped/)
})
