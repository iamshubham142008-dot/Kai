const { test } = require('node:test')
const assert = require('node:assert/strict')
const { captureSelection, replaceSelection, classifySelection } = require('../app/electron/selection.cjs')

test('classifySelection detects errors, code, emails, long prose, and plain text', () => {
  assert.equal(classifySelection('Traceback (most recent call last):\n  File "a.py"\nTypeError: bad type').kind, 'error')
  assert.equal(classifySelection('Traceback (most recent call last):\nTypeError: x').suggested, 'error')
  assert.equal(classifySelection('function add(a, b) {\n  return a + b;\n}').kind, 'code')
  assert.equal(classifySelection('def f(x):\n    return x * 2').suggested, 'review')
  assert.equal(classifySelection('Hi Alex,\nPlease send the Q3 report.\nRegards,\nSam').kind, 'email')
  assert.equal(classifySelection('word '.repeat(120)).kind, 'long')
  assert.equal(classifySelection('Short hello').kind, 'prose')
})

test('captureSelection includes classification and replaceSelection restores clipboard', async () => {
  let clip = 'original clipboard'
  let pasted = ''
  const clipboard = {
    readText: () => clip,
    writeText: (v) => { clip = v },
  }
  const cap = await captureSelection({
    clipboard,
    isWindows: true,
    copyTrigger: async () => { clip = 'SyntaxError: unexpected EOF' },
  })
  assert.equal(cap.ok, true)
  assert.equal(cap.classification.kind, 'error')
  assert.equal(clip, 'original clipboard')

  const rep = await replaceSelection({
    clipboard,
    text: 'Fixed snippet',
    isWindows: true,
    pasteTrigger: async () => { pasted = clip },
  })
  assert.equal(rep.ok, true)
  assert.equal(pasted, 'Fixed snippet')
  assert.equal(clip, 'original clipboard')

  const bad = await replaceSelection({ clipboard, text: '   ', isWindows: true })
  assert.equal(bad.ok, false)
})
