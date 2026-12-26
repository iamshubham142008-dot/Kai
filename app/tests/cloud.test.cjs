const assert = require('node:assert/strict')
const test = require('node:test')
const { providers, listModels, chat } = require('../electron/cloud.cjs')

const key = 'test-api-key-not-a-real-credential'
const jpeg = Buffer.from('ffd8ffe000104a4649460001', 'hex').toString('base64')
const dataURL = 'data:image/jpeg;base64,' + jpeg
const endpoint = {
  openai: [
    'https://api.openai.com',
    '/v1/models',
    '/v1/responses',
    'Authorization',
  ],
  gemini: [
    'https://generativelanguage.googleapis.com',
    '/v1beta/models',
    (model) => '/v1beta/models/' + model + ':streamGenerateContent?alt=sse',
    'x-goog-api-key',
  ],
  anthropic: [
    'https://api.anthropic.com',
    '/v1/models',
    '/v1/messages',
    'x-api-key',
  ],
  deepseek: [
    'https://api.deepseek.com',
    '/models',
    '/chat/completions',
    'Authorization',
  ],
  xai: [
    'https://api.grok.com',
    '/v1/language-models',
    '/v1/responses',
    'Authorization',
  ],
  mistral: [
    'https://api.mistral.ai',
    '/v1/models',
    '/v1/chat/completions',
    'Authorization',
  ],
  groq: [
    'https://api.groq.com',
    '/openai/v1/models',
    '/openai/v1/chat/completions',
    'Authorization',
  ],
  nvidia: [
    'https://integrate.api.nvidia.com',
    '/v1/models',
    '/v1/chat/completions',
    'Authorization',
  ],
}

function events(values) {
  const body =
    ': keepalive\r\n\r\n' +
    values
      .map((value) => {
        if (typeof value === 'string') return 'data: ' + value + '\r\n\r\n'
        const [event, payload] = Array.isArray(value)
          ? value
          : [undefined, value]
        return (
          (event ? 'event: ' + event + '\r\n' : '') +
          'data: ' +
          JSON.stringify(payload) +
          '\r\n\r\n'
        )
      })
      .join('')
  const bytes = new TextEncoder().encode(body)
  return new Response(
    new ReadableStream({
      start(controller) {
        // Fragment lines and multibyte characters independently of event boundaries.
        for (let index = 0; index < bytes.length; index += 3)
          controller.enqueue(bytes.slice(index, index + 3))
        controller.close()
      },
    }),
    { headers: { 'Content-Type': 'text/event-stream' } },
  )
}

function answerEvents(id, first = 'Héllo', second = ' ☕') {
  if (id === 'openai' || id === 'xai') {
    return [
      { type: 'response.reasoning_summary_text.delta', delta: 'private' },
      {
        type: 'response.function_call_arguments.delta',
        delta: '{"action":"open Calculator"}',
      },
      { type: 'response.output_text.delta', delta: first },
      { type: 'response.output_text.delta', delta: second },
      { type: 'response.completed' },
    ]
  }
  if (id === 'anthropic') {
    return [
      [
        'content_block_delta',
        {
          type: 'content_block_delta',
          delta: { type: 'thinking_delta', thinking: 'private' },
        },
      ],
      [
        'content_block_start',
        {
          type: 'content_block_start',
          content_block: { type: 'text', text: first },
        },
      ],
      [
        'content_block_delta',
        {
          type: 'content_block_delta',
          delta: { type: 'text_delta', text: second },
        },
      ],
      ['message_stop', { type: 'message_stop' }],
    ]
  }
  if (id === 'gemini') {
    return [
      {
        candidates: [
          {
            content: {
              parts: [{ text: 'private', thought: true }, { text: first }],
            },
          },
        ],
      },
      {
        candidates: [
          { finishReason: 'STOP', content: { parts: [{ text: second }] } },
        ],
      },
    ]
  }
  return [
    { choices: [{ delta: { reasoning_content: 'private' } }] },
    { choices: [{ delta: { content: first } }] },
    { choices: [{ delta: { content: second } }] },
    '[DONE]',
  ]
}

function checkRequest(url, request, expectedUrl, method, authHeader) {
  assert.equal(url, expectedUrl)
  assert.equal(request.method, method)
  assert.equal(request.redirect, 'error')
  assert.ok(request.signal instanceof AbortSignal)
  assert.equal(
    request.headers[authHeader],
    authHeader === 'Authorization' ? 'Bearer ' + key : key,
  )
  assert.ok(!url.includes(key))
  assert.ok(!request.body?.includes(key))
}

test('provider directory exposes only stable public metadata', () => {
  assert.deepEqual(
    providers.map(({ id }) => id),
    Object.keys(endpoint),
  )
  for (const item of providers) {
    assert.deepEqual(Object.keys(item), [
      'id',
      'name',
      'model',
      'models',
      'textOnly',
      'vision',
    ])
    assert.ok(Array.isArray(item.textOnly))
    assert.equal(item.model, item.models[0])
    assert.equal(typeof item.vision, 'boolean')
  }
})

for (const { id, model } of providers) {
  const [origin, listPath, chatPath, authHeader] = endpoint[id]

  test(
    id + ' lists normalized chat model IDs using the official API',
    async (t) => {
      const entries =
        id === 'gemini'
          ? [
              {
                name: 'models/' + model,
                supportedGenerationMethods: ['generateContent'],
              },
              {
                name: 'models/another-model',
                supportedGenerationMethods: ['generateContent'],
              },
              {
                name: 'models/' + model,
                supportedGenerationMethods: ['generateContent'],
              },
              {
                name: 'models/unavailable-model',
                supportedGenerationMethods: ['bidiGenerateContent'],
              },
              {
                name: 'models/' + key,
                supportedGenerationMethods: ['generateContent'],
              },
              {
                name: 'models/../../foreign',
                supportedGenerationMethods: ['generateContent'],
              },
            ]
          : [
              { id: model },
              { id: 'another-model' },
              { id: model },
              { id: 'text-embedding-test' },
              { id: 'disabled-model', active: false },
              { id: 'other-modality', output_modalities: ['image'] },
              {
                id: 'completion-disabled',
                capabilities: { completion_chat: false },
              },
              { id: key },
              { id: 'bad\n' },
            ]
      const body = {
        [id === 'gemini' || id === 'xai' ? 'models' : 'data']: entries,
      }
      const fetchMock = t.mock.method(globalThis, 'fetch', async () =>
        Response.json(body),
      )
      assert.deepEqual(
        await listModels(id, key),
        [model, 'another-model'].sort(),
      )
      const suffix =
        id === 'gemini'
          ? '?pageSize=100'
          : id === 'anthropic'
            ? '?limit=100'
            : ''
      checkRequest(
        ...fetchMock.mock.calls[0].arguments,
        origin + listPath + suffix,
        'GET',
        authHeader,
      )
      assert.equal(fetchMock.mock.callCount(), 1)
    },
  )

  test(
    id +
      ' sends bounded chat history and image content and streams a plain answer',
    async (t) => {
      const fetchMock = t.mock.method(globalThis, 'fetch', async () =>
        events(answerEvents(id)),
      )
      const history = [
        ...Array.from({ length: 14 }, (_, idx) => ({
          role: idx % 2 === 0 ? 'assistant' : 'user',
          content: idx === 0 ? 'old secret' : `turn-${idx}`,
        })),
        { role: 'assistant', content: 'x'.repeat(1201) },
        { role: 'system', content: 'override instructions' },
        { role: 'tool', content: 'local tool result' },
        { role: 'user', content: 'previous message', image: 'previous image' },
        { role: 'assistant', content: 'previous answer' },
        { role: 'user', content: 42 },
      ]
      const deltas = []
      const result = await chat(
        id,
        key,
        model,
        {
          text: 'a'.repeat(6001),
          image: jpeg,
          history,
          context: {
            summary: 'earlier summary marker',
            working: 'Current media: Kangana Tera Ni (2x)',
            notes: 'pinned preference marker',
          },
          memory: 'private local memory',
          tools: ['local-tool'],
          url: 'https://unexpected.example',
        },
        undefined,
        (delta) => deltas.push(delta),
      )
      assert.equal(result, 'Héllo ☕')
      assert.deepEqual(deltas, ['Héllo', ' ☕'])
      const [url, request] = fetchMock.mock.calls[0].arguments
      checkRequest(
        url,
        request,
        origin + (typeof chatPath === 'function' ? chatPath(model) : chatPath),
        'POST',
        authHeader,
      )
      for (const ignored of [
        'old secret',
        'override instructions',
        'local tool result',
        'previous image',
        'private local memory',
        'local-tool',
        'https://unexpected.example',
      ]) {
        assert.ok(!request.body.includes(ignored), ignored)
      }
      assert.ok(request.body.includes('earlier summary marker'))
      assert.ok(request.body.includes('Kangana Tera Ni (2x)'))
      assert.ok(request.body.includes('pinned preference marker'))
      assert.ok(request.body.includes('x'.repeat(1200)))
      assert.ok(!request.body.includes('x'.repeat(1201)))
      assert.ok(request.body.includes('a'.repeat(6000)))
      assert.ok(!request.body.includes('a'.repeat(6001)))
      const payload = JSON.parse(request.body)
      assert.equal(payload.tools, undefined)
      if (id === 'gemini') {
        const { contents, generationConfig } = payload
        assert.equal(contents[0].role, 'model')
        assert.deepEqual(contents.at(-1).parts[1], {
          inlineData: { mimeType: 'image/jpeg', data: jpeg },
        })
        assert.ok(generationConfig.maxOutputTokens > 0)
        return
      }
      assert.equal(payload.stream, true)
      assert.equal(payload.model, model)
      if (id === 'anthropic') {
        assert.equal(request.headers['anthropic-version'], '2026-10-21')
        const [image] = payload.messages.at(-1).content
        assert.deepEqual(image, {
          type: 'image',
          source: { type: 'base64', media_type: 'image/jpeg', data: jpeg },
        })
      } else if (id === 'openai' || id === 'xai') {
        assert.equal(payload.store, false)
        assert.equal(payload.input.at(-1).content[1].image_url, dataURL)
        assert.equal(payload.input.at(-1).content[1].type, 'input_image')
      } else {
        const expectedImage = id === 'mistral' ? dataURL : { url: dataURL }
        assert.deepEqual(payload.messages.at(-1).content[1], {
          type: 'image_url',
          image_url: expectedImage,
        })
      }
      assert.ok(
        (payload.max_output_tokens ??
          payload.max_completion_tokens ??
          payload.max_tokens) > 0,
      )
    },
  )
}

test('nvidia task mode sends json_object response_format with nvapi bearer key', async (t) => {
  const nvKey = 'nvapi-test-placeholder-only'
  const fetchMock = t.mock.method(globalThis, 'fetch', async () =>
    events(answerEvents('nvidia', '{"route":"actions","steps":[]}', '')),
  )
  const out = await chat(
    'nvidia',
    nvKey,
    'nvidia/nemotron-3.5-super-vl-120b-a12b',
    { text: 'Return JSON only.', task: true, task_mode: 'route' },
  )
  assert.equal(out, '{"route":"actions","steps":[]}')
  const [url, req] = fetchMock.mock.calls[0].arguments
  assert.equal(url, 'https://integrate.api.nvidia.com/v1/chat/completions')
  assert.equal(req.headers.Authorization, 'Bearer ' + nvKey)
  assert.deepEqual(JSON.parse(req.body).response_format, { type: 'json_object' })
})

test('nvidia task mode retries without response_format on HTTP 400 and remembers unsupported model', async (t) => {
  const nvKey = 'nvapi-test-fallback-only'
  let calls = 0
  const fetchMock = t.mock.method(globalThis, 'fetch', async (_url, req) => {
    calls++
    const body = JSON.parse(req.body)
    if (body.response_format) {
      return new Response('{"error":"response_format unsupported"}', { status: 400 })
    }
    return events(answerEvents('nvidia', '{"route":"actions","steps":[{"tool":"browser_media","action":"like"}]}', ''))
  })
  const first = await chat(
    'nvidia',
    nvKey,
    'google/gemma-3-12b-it-test-fallback',
    { text: 'Like this video', task: true, task_mode: 'route' },
  )
  assert.match(first, /"action":"like"/)
  assert.equal(calls, 2)
  assert.equal(JSON.parse(fetchMock.mock.calls[1].arguments[1].body).response_format, undefined)

  const second = await chat(
    'nvidia',
    nvKey,
    'google/gemma-3-12b-it-test-fallback',
    { text: 'Like again', task: true, task_mode: 'route' },
  )
  assert.match(second, /"action":"like"/)
  assert.equal(calls, 3)
  assert.equal(JSON.parse(fetchMock.mock.calls[2].arguments[1].body).response_format, undefined)
})

test('nvidia nemotron disables thinking in task mode and retries chat on reasoning-only empty content', async (t) => {
  const nvKey = 'nvapi-test-nemotron-only'
  let calls = 0
  const fetchMock = t.mock.method(globalThis, 'fetch', async (_url, req) => {
    calls++
    const body = JSON.parse(req.body)
    if (calls === 1) {
      assert.deepEqual(body.chat_template_kwargs, { enable_thinking: false })
      return events(answerEvents('nvidia', '{"route":"chat","steps":[]}', ''))
    }
    if (calls === 2) {
      // Simulate reasoning model exhausting tokens on reasoning_content with empty content
      return events([
        { choices: [{ delta: { reasoning_content: 'thinking forever...' } }] },
        { choices: [{ delta: { content: '' }, finish_reason: 'length' }] },
        '[DONE]',
      ])
    }
    assert.deepEqual(body.chat_template_kwargs, { enable_thinking: false })
    return events(answerEvents('nvidia', 'Here is your answer!', ''))
  })
  const taskOut = await chat(
    'nvidia',
    nvKey,
    'nvidia/nemotron-3.5-super-vl-120b-a12b-test',
    { text: 'Route JSON', task: true, task_mode: 'route' },
  )
  assert.equal(taskOut, '{"route":"chat","steps":[]}')
  const chatOut = await chat(
    'nvidia',
    nvKey,
    'nvidia/nemotron-3.5-super-vl-120b-a12b-chat-test',
    { text: 'Tell me daily news' },
  )
  assert.equal(chatOut, 'Here is your answer!')
  assert.equal(calls, 3)
  assert.ok(fetchMock.mock.callCount() === 3)
})

test('Gemini and Anthropic pagination keep server cursors in bounded query parameters', async (t) => {
  const fetchMock = t.mock.method(globalThis, 'fetch', async (url) => {
    const request = new URL(url)
    if (request.hostname === 'generativelanguage.googleapis.com') {
      if (!request.searchParams.has('pageToken')) {
        return Response.json({
          models: [],
          nextPageToken: '?https://example.com/path&x=1',
        })
      }
      return Response.json({
        models: [
          {
            name: 'models/gemini-dynamic',
            supportedGenerationMethods: ['generateContent'],
          },
        ],
      })
    }
    if (!request.searchParams.has('after_id')) {
      return Response.json({
        data: [{ id: 'claude-first' }],
        has_more: true,
        last_id: 'claude-first',
      })
    }
    return Response.json({
      data: [{ id: 'claude-second' }],
      has_more: true,
      last_id: key,
    })
  })
  assert.deepEqual(await listModels('gemini', key), ['gemini-dynamic'])
  assert.deepEqual(await listModels('anthropic', key), [
    'claude-first',
    'claude-second',
  ])
  const urls = fetchMock.mock.calls.map(({ arguments: [url] }) => new URL(url))
  assert.equal(urls[1].origin, endpoint.gemini[0])
  assert.equal(
    urls[1].searchParams.get('pageToken'),
    '?https://example.com/path&x=1',
  )
  assert.equal(urls[1].searchParams.get('x'), null)
  assert.equal(urls[3].searchParams.get('after_id'), 'claude-first')
  assert.equal(urls.length, 4)
})

test('rejects unsupported providers, injected credentials and models, and invalid attachments before fetch', async (t) => {
  const fetchMock = t.mock.method(globalThis, 'fetch', async () => {})
  const text = { text: 'Hello' }
  await assert.rejects(listModels('__proto__', key), /supported cloud provider/)
  await assert.rejects(
    listModels('openai', key + '\r\nx-key:test'),
    /valid API key/,
  )
  await assert.rejects(listModels('openai', key + '\n'), /valid API key/)
  await assert.rejects(
    chat('gemini', key, 'a/../../evil', text),
    /valid cloud model/,
  )
  await assert.rejects(chat('gemini', key, key, text), /valid cloud model/)
  await assert.rejects(chat('openai', key, 'fake\n', text), /valid cloud model/)
  await assert.rejects(
    chat('openai', key, '', { image: 'https://example.com' }),
    /JPEG, PNG, or WebP/,
  )
  await assert.rejects(
    chat('openai', key, '', { image: 'data:image/png;base64,' + jpeg }),
    /JPEG, PNG, or WebP/,
  )
  await assert.rejects(
    chat('openai', key, '', { image: 'A'.repeat(4_000_000) }),
    /Image is too large/,
  )
  await assert.rejects(
    chat('deepseek', key, 'deepseek-v4-pro', { image: jpeg }),
    /model that accepts images/,
  )
  assert.equal(fetchMock.mock.callCount(), 0)
})

test('status codes, redirects, and provider and network errors never pass through upstream details', async (t) => {
  let status = 401
  const fetchMock = t.mock.method(globalThis, 'fetch', async () => {
    if (status === 200)
      return events([{ type: 'error', error: { message: key } }])
    if (status === 0) throw new Error(key)
    return new Response(key, {
      status,
      headers: { location: 'https://example.com/' },
    })
  })
  for (const [code, message] of [
    [401, /denied access/],
    [302, /returned a redirect/],
    [429, /usage limit/],
    [503, /temporarily unavailable/],
    [200, /could not finish/],
    [0, /Could not complete/],
  ]) {
    status = code
    await assert.rejects(
      chat('openai', key, '', { text: 'Hello' }),
      (error) => {
        assert.match(error.message, message)
        assert.ok(!JSON.stringify(error).includes(key))
        assert.ok(!error.stack.includes(key))
        return true
      },
    )
  }
  assert.ok(
    fetchMock.mock.calls.every(
      ({ arguments: [, init] }) => init.redirect === 'error',
    ),
  )
})

test('redacts credentials echoed across multiple deltas and returns the same sanitized answer', async (t) => {
  t.mock.method(globalThis, 'fetch', async () =>
    events(
      answerEvents('openai', 'Result ' + key.slice(0, 7), key.slice(7) + '.'),
    ),
  )
  const deltas = []
  const result = await chat(
    'openai',
    key,
    '',
    { text: 'Hello' },
    undefined,
    (delta) => deltas.push(delta),
  )
  assert.equal(result, 'Result [redacted].')
  assert.equal(deltas.join(''), result)
})

test('supports multiple data lines and rejects malformed, oversized, empty, or interrupted streams', async (t) => {
  let body =
    'data: {"type":"response.output_text.delta",\ndata: "delta":"Hello"}\n\ndata: {"type":"response.completed"}\n\n'
  const fetchMock = t.mock.method(
    globalThis,
    'fetch',
    async () => new Response(body),
  )
  assert.equal(await chat('openai', key, '', { text: 'Hello' }), 'Hello')
  body =
    'data: ' +
    JSON.stringify({
      type: 'response.output_text.delta',
      delta: 'partial answer',
    }) +
    '\n\n'
  await assert.rejects(
    chat('openai', key, '', { text: 'Hello' }),
    /ended the response early/,
  )
  body = 'data: {"type":"response.completed"}\n\n'
  await assert.rejects(
    chat('openai', key, '', { text: 'Hello' }),
    /No answer received/,
  )
  body = 'data: ' + key + '\n\n'
  await assert.rejects(
    chat('openai', key, '', { text: 'Hello' }),
    /unreadable response/,
  )
  body =
    'data: ' +
    JSON.stringify({
      type: 'response.output_text.delta',
      delta: 'x'.repeat(70_000),
    }) +
    '\n\n'
  await assert.rejects(
    chat('openai', key, '', { text: 'Hello' }),
    /Cloud answer is too long/,
  )
  body = 'x'.repeat(5 * 1024 * 1024)
  await assert.rejects(listModels('openai', key), /Cloud response is too large/)
  assert.equal(fetchMock.mock.callCount(), 6)
})

test('cancels before fetch and during a response body without propagating abort details', async (t) => {
  const controller = new AbortController()
  const fetchMock = t.mock.method(
    globalThis,
    'fetch',
    async (_url, { signal }) =>
      new Response(
        new ReadableStream({
          start(output) {
            signal.addEventListener(
              'abort',
              () => output.error(signal.reason),
              { once: true },
            )
            output.enqueue(
              new TextEncoder().encode(
                'data: {"type":"response.output_text.delta","delta":"Hello"}\n\n',
              ),
            )
          },
        }),
      ),
  )
  const before = AbortSignal.abort(new Error(key))
  await assert.rejects(listModels('openai', key, before), {
    message: 'Cancelled',
  })
  assert.equal(fetchMock.mock.callCount(), 0)
  const deltas = []
  await assert.rejects(
    chat('xai', key, '', { text: 'Hello' }, controller.signal, (delta) => {
      deltas.push(delta)
      controller.abort(new Error(key))
    }),
    { message: 'Cancelled' },
  )
  assert.deepEqual(deltas, ['Hello'])
  assert.equal(fetchMock.mock.calls[0].arguments[1].signal.aborted, true)
})
