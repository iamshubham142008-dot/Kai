import test from 'node:test';
import assert from 'node:assert/strict';
import { createResearchWorkspace } from '../app/dist/assets/research-25.js';

const flush = () => new Promise(resolve => setImmediate(resolve));
const provider = { id: 'test', model: 'model', name: 'Test' };

test('Research gathers sources concurrently and keeps cloud sharing scoped to the reviewed text', async () => {
  const workspace = createResearchWorkspace();
  const calls = [];
  async function call(op, data) {
    calls.push([op, data]);
    if (op === 'knowledgeSearch') return { excerpts: [{ title: 'Notes', text: 'Local evidence', path: 'C:/private/file.txt' }] };
    if (op === 'filesSearch') return { results: [{ name: 'file.txt', path: 'C:/private/file.txt' }] };
    if (op === 'webSearch') return { results: [{ title: 'Public', snippet: 'Web evidence', link: 'https://example.org' }] };
    if (op === 'chat') throw Error('Model offline');
    if (op === 'cloudChat') return 'Reviewed';
    throw Error(op);
  }
  const id = workspace.start({ question: 'Topic', includeWeb: true }, call);
  assert.deepEqual(calls.map(([op]) => op), ['knowledgeSearch', 'filesSearch', 'webSearch']);
  await flush();
  const job = workspace.getSnapshot().jobs[0];
  assert.equal(job.sources.length, 2);
  assert.match(job.local.text, /Local evidence/);
  const review = workspace.makeReview(id, provider, true);
  assert.doesNotMatch(review.text, /private/);
  await workspace.sendReview(review, provider, {}, call);
  await workspace.sendReview(review, provider, { offlineMode: true, cloudKnowledge: true }, call);
  await workspace.sendReview({ ...review, text: 'changed' }, provider, { cloudKnowledge: true }, call);
  assert.equal(calls.length, 4);
  const web = workspace.makeReview(id, provider, false);
  assert.doesNotMatch(web.text, /Local evidence/);
  await workspace.sendReview(web, provider, {}, call);
  assert.equal(calls[4][1].text, web.text);
  assert.equal(workspace.getSnapshot().jobs[0].cloud.text, 'Reviewed');
});

test('Cancel stops both local searches and ignores stale results', async () => {
  const workspace = createResearchWorkspace();
  const requests = new Map(), cancelled = [];
  const id = workspace.start({ question: 'Topic' }, (op, data, key) => {
    if (op === 'cancel') return cancelled.push(key);
    return new Promise(resolve => requests.set(key, resolve));
  });
  assert.equal(requests.size, 2);
  workspace.cancel(id);
  assert.deepEqual(cancelled, [...requests.keys()]);
  for (const resolve of requests.values()) resolve({ results: [{ name: 'Stale' }] });
  await flush();
  assert.equal(workspace.getSnapshot().jobs[0].status, 'cancelled');
  workspace.dismiss(id);
  assert.equal(workspace.getSnapshot().jobs.length, 0);
});
