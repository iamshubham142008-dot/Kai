const { test } = require('node:test')
const assert = require('node:assert/strict')
const { parseKaiAction } = require('../../src/Actions.js')

test('opens known sites with explicit Chrome or Edge and defaults when unspecified', () => {
  const youtube = { kind: 'web', url: 'https://www.youtube.com/', browser: 'chrome', label: 'YouTube' }
  assert.deepEqual(parseKaiAction('Open YouTube on Google Chrome.'), youtube)
  assert.deepEqual(parseKaiAction('Hey Kai, could you open Chrome and go to You Tube?'), youtube)
  assert.deepEqual(parseKaiAction('Open Chrome, then please go to YouTube'), youtube)
  assert.deepEqual(parseKaiAction('Please open YouTube using Microsoft Edge, please.'), { ...youtube, browser: 'edge' })
  assert.deepEqual(parseKaiAction('open gmail'), {
    kind: 'web', url: 'https://mail.google.com/', browser: 'default', label: 'Gmail',
  })
  assert.equal(parseKaiAction('open Chrome and go to YouTube in Edge'), null)
  assert.equal(parseKaiAction('open Spotify'), null)
  assert.equal(parseKaiAction('open Discord'), null)
  assert.equal(parseKaiAction('open Spotify in Chrome').url, 'https://open.spotify.com/')
})

test('opens explicitly addressed public sites and rejects unsupported addresses', () => {
  assert.deepEqual(parseKaiAction('visit example.org/help?q=one&lang=fr on Edge'), {
    kind: 'web', url: 'https://example.org/help?q=one&lang=fr', browser: 'edge', label: 'example.org',
  })
  assert.equal(parseKaiAction('open http://example.org:8080/help').url, 'http://example.org:8080/help')
  for (const input of [
    'open file:///C:/Windows/notepad.exe',
    'open javascript:alert(1)',
    'open spotify:track:123',
    'open https://user:secret@example.org',
    'open https://example.org@fake.com/',
    'open https://example.org\\@fake.com/',
    'open https://192.168.0.1/',
    'open http://localhost:8000',
    'open http://server.internal/',
    'open arbitrary app',
  ]) assert.equal(parseKaiAction(input), null, input)
})

test('encodes web search terms and honors the specified search engine and browser', () => {
  const google = parseKaiAction('Search Google for C++ & Rust in Microsoft Edge')
  assert.equal(google.kind, 'web')
  assert.equal(google.browser, 'edge')
  assert.equal(new URL(google.url).origin, 'https://www.google.com')
  assert.equal(new URL(google.url).searchParams.get('q'), 'C++ & Rust')
  const youtube = parseKaiAction('Open Chrome and search for Café music on YouTube.')
  assert.equal(youtube.browser, 'chrome')
  assert.equal(new URL(youtube.url).origin, 'https://www.youtube.com')
  assert.equal(new URL(youtube.url).searchParams.get('search_query'), 'Café music')
  const voice = parseKaiAction('Open YouTube and search for "open Gmail and close it".')
  assert.equal(new URL(voice.url).searchParams.get('search_query'), 'open Gmail and close it')
  assert.equal(parseKaiAction('search YouTube for'), null)
})

test('parses Spotify search and playback requests', () => {
  assert.deepEqual(parseKaiAction('Play Birds of a Feather by Billie Eilish on Spotify'), {
    kind: 'spotify', query: 'Birds of a Feather by Billie Eilish', play: true,
  })
  assert.deepEqual(parseKaiAction('Open Spotify and then play “Earth, Wind & Fire”.'), {
    kind: 'spotify', query: 'Earth, Wind & Fire', play: true,
  })
  assert.deepEqual(parseKaiAction('Search Spotify for Daft Punk'), {
    kind: 'spotify', query: 'Daft Punk', play: false,
  })
})

test('passes drafting goals and names without inventing or exposing a recipient address', () => {
  assert.deepEqual(parseKaiAction('Open Gmail and write an email to my teacher asking for an extension.'), {
    kind: 'draft', to: '', subject: '', body: '',
    instruction: 'Write an email to my teacher asking for an extension.', browser: 'default',
  })
  assert.deepEqual(parseKaiAction('Write an email to alex@example.com asking for an update'), {
    kind: 'draft', to: 'alex@example.com', subject: '', body: '',
    instruction: 'Write an email asking for an update', browser: 'default',
  })
  assert.deepEqual(parseKaiAction('Open Gmail in Chrome and compose an email to Alex Rivera <alex@example.com> about tomorrow'), {
    kind: 'draft', to: 'alex@example.com', subject: '', body: '',
    instruction: 'Write an email to Alex Rivera about tomorrow', browser: 'chrome',
  })
})

test('retains literal Gmail subject and message text', () => {
  assert.deepEqual(parseKaiAction('Email alex+school@example.com saying Please let me know by Friday.'), {
    kind: 'draft', to: 'alex+school@example.com', subject: '', body: 'Please let me know by Friday.',
    instruction: '', browser: 'default',
  })
  assert.deepEqual(parseKaiAction('Open Gmail in Edge and write an email to alex@example.com with subject "Question about the schedule" and body: "Hi Alex,\nCan we meet at 3?"'), {
    kind: 'draft', to: 'alex@example.com', subject: 'Question about the schedule',
    body: 'Hi Alex,\nCan we meet at 3?', instruction: '', browser: 'edge',
  })
})

test('leaves questions, negations, unsupported actions, and composite commands to chat', () => {
  for (const input of [
    null,
    'Can you tell me how to open Gmail?',
    'Please do not open YouTube.',
    'Don’t play this on Spotify.',
    'What is the best way to search on Google?',
    'Google Chrome is not working.',
    'Spotify search is broken.',
    'Email is down.',
    'Write a message to Alex asking how they are.',
    'Send an email to alex@example.com saying hi.',
    'Open Gmail and YouTube',
    'Search Google for dogs and then open Gmail',
    'Search Spotify for Daft Punk. Open Gmail',
    'Open Gmail and write an email to Alex asking for an update and then open YouTube',
    'Email one@example.com and two@example.com saying Hi',
  ]) assert.equal(parseKaiAction(input), null, String(input))
})
