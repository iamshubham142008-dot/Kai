const fs = require('node:fs')
const path = require('node:path')
const { randomUUID } = require('node:crypto')

function validModel(value) {
  return (
    typeof value === 'string' &&
    /^[A-Za-z0-9][A-Za-z0-9._:/-]{0,199}$/.test(value) &&
    !/\s/.test(value)
  )
}

function inputKey(value) {
  if (value == null) return ''
  if (typeof value !== 'string') throw Error('Enter a valid API key.')
  const key = value.trim()
  if (key && !/^[!-~]{1,1024}$/.test(key)) throw Error('Enter a valid API key.')
  return key
}

function createConnections({ data, safeStorage, cloud, post, confirm, getContextNotes }) {
  const file = path.join(data, 'connections.json')
  const catalog = new Map(
    cloud.providers.map((provider) => [provider.id, provider]),
  )
  const pending = new Map()

  function load() {
    try {
      const state = JSON.parse(fs.readFileSync(file, 'utf8'))
      if (
        state.version !== 1 ||
        !state.providers ||
        Array.isArray(state.providers) ||
        typeof state.providers !== 'object'
      )
        throw Error()
      if (
        state.active !== 'local' &&
        (!catalog.has(state.active) ||
          !Object.hasOwn(state.providers, state.active))
      )
        throw Error()
      for (const record of Object.values(state.providers)) {
        if (
          !validModel(record?.model) ||
          typeof record.encryptedKey !== 'string' ||
          !record.encryptedKey
        )
          throw Error()
      }
      return state
    } catch (error) {
      if (error.code === 'ENOENT')
        return { version: 1, active: 'local', providers: {} }
      throw Error('Cloud connection settings could not be read.')
    }
  }

  function persist(state) {
    const temporary = path.join(data, `connections-${randomUUID()}.tmp`)
    try {
      fs.mkdirSync(data, { recursive: true })
      fs.writeFileSync(temporary, JSON.stringify(state), {
        mode: 0o600,
        flag: 'wx',
      })
      fs.renameSync(temporary, file)
    } catch {
      try {
        fs.rmSync(temporary, { force: true })
      } catch {}
      throw Error('Cloud connection settings could not be saved.')
    }
  }

  function status(state) {
    return {
      active: state.active,
      providers: cloud.providers.map((provider) => ({
        id: provider.id,
        name: provider.name,
        model: state.providers[provider.id]?.model ?? provider.model,
        models: [...provider.models],
        textOnly: [...(provider.textOnly || [])],
        vision: provider.vision,
        hasKey: Object.hasOwn(state.providers, provider.id),
      })),
    }
  }

  function protect(key) {
    if (!safeStorage.isEncryptionAvailable())
      throw Error('Windows API key protection is unavailable.')
    try {
      return safeStorage.encryptString(key).toString('base64')
    } catch {
      throw Error('The API key could not be protected.')
    }
  }

  function storedKey(state, provider) {
    const record = state.providers[provider.id]
    if (!record) throw Error(`Enter an API key for ${provider.name}.`)
    if (!safeStorage.isEncryptionAvailable())
      throw Error('Windows API key protection is unavailable.')
    try {
      const value = inputKey(
        safeStorage.decryptString(Buffer.from(record.encryptedKey, 'base64')),
      )
      if (!value) throw Error()
      return value
    } catch {
      throw Error(
        `The ${provider.name} API key could not be opened. Enter it again in Connections.`,
      )
    }
  }

  function cancel(id) {
    const task = pending.get(id)
    task?.controller.abort(Error('Cancelled'))
    return !!task
  }

  function stop() {
    for (const id of pending.keys()) cancel(id)
  }

  function stopChats() {
    for (const [id, task] of pending) {
      if (task.op === 'cloudChat') cancel(id)
    }
  }

  async function run(op, id, provider, request) {
    if (pending.has(id)) throw Error('This cloud request is already running.')
    const controller = new AbortController()
    pending.set(id, { controller, provider, op })
    try {
      const result = await request(controller.signal)
      controller.signal.throwIfAborted()
      return result
    } catch (error) {
      controller.signal.throwIfAborted()
      throw error
    } finally {
      pending.delete(id)
    }
  }

  async function route(op, args = {}, id = randomUUID()) {
    const state = load()
    if (op === 'providers') return status(state)
    if (op === 'providerLocal') {
      if (state.active !== 'local') {
        state.active = 'local'
        persist(state)
        stopChats()
      }
      return status(state)
    }

    const provider = catalog.get(args?.provider)
    if (!provider) throw Error('Choose a supported cloud provider.')
    const record = state.providers[provider.id]

    switch (op) {
      case 'providerSave': {
        const model = args.model ?? record?.model ?? provider.model
        if (!validModel(model)) throw Error('Enter a valid model ID.')
        if (
          provider.id === 'gemini' &&
          !/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,199}$/.test(model)
        ) {
          throw Error('Enter a Gemini model ID without slashes or "models/".')
        }
        const key = inputKey(args.key)
        if (!key && !record)
          throw Error(`Enter an API key for ${provider.name}.`)
        const changed =
          state.active !== provider.id || record?.model !== model || !!key
        if (changed) {
          if (model.includes(key || storedKey(state, provider)))
            throw Error('Enter a model ID in the Model field.')
          state.providers[provider.id] = {
            model,
            encryptedKey: key ? protect(key) : record.encryptedKey,
          }
          state.active = provider.id
          persist(state)
          stopChats()
        }
        return status(state)
      }
      case 'providerDelete': {
        if (record) {
          delete state.providers[provider.id]
          if (state.active === provider.id) state.active = 'local'
          persist(state)
        }
        for (const [requestId, task] of pending) {
          if (task.provider === provider.id) cancel(requestId)
        }
        return status(state)
      }
      case 'providerModels': {
        const key = inputKey(args.key) || storedKey(state, provider)
        return run(op, id, provider.id, (signal) =>
          cloud.listModels(provider.id, key, signal),
        )
      }
      case 'cloudChat': {
        if (
          state.active !== provider.id ||
          record?.model !== args.model ||
          !record
        ) {
          throw Error(
            'Choose the active cloud provider and model in Connections.',
          )
        }
        const { text = '', image, history, draft, task, task_mode, skipConfirm, context } = args
        if (
          typeof text !== 'string' ||
          (image != null && typeof image !== 'string') ||
          (history != null && !Array.isArray(history)) ||
          (!text.trim() && !image)
        ) {
          throw Error('Enter a message or attach an image.')
        }
        if (
          image &&
          (!provider.vision || provider.textOnly?.includes(record.model))
        )
          throw Error('Choose a model that accepts images.')
        let safeContext
        if (task !== true && draft !== true) {
          const ctxObj = {}
          if (context && typeof context === 'object' && !Array.isArray(context)) {
            if (typeof context.summary === 'string' && context.summary.trim()) {
              ctxObj.summary = context.summary.slice(0, 1600)
            }
            if (typeof context.working === 'string' && context.working.trim()) {
              ctxObj.working = context.working.slice(0, 700)
            }
          }
          if (typeof getContextNotes === 'function') {
            const notes = await getContextNotes(text)
            if (typeof notes === 'string' && notes.trim()) {
              ctxObj.notes = notes.slice(0, 1600)
            }
          }
          if (Object.keys(ctxObj).length) safeContext = ctxObj
        }
        return run(op, id, provider.id, async (signal) => {
          if (image && !(task === true && skipConfirm === true)) {
            const approved = await confirm(
              `Send this image to ${provider.name}?`,
              `Kai will upload the image with your message and recent chat context to ${provider.name}.`,
            )
            if (approved === false) throw Error('Cancelled')
            signal.throwIfAborted()
          }
          const key = storedKey(state, provider)
          return cloud.chat(
            provider.id,
            key,
            record.model,
            {
              text,
              image,
              history,
              draft: draft === true,
              task: task === true,
              ...(safeContext ? { context: safeContext } : {}),
              ...(task === true &&
              (task_mode === 'plan' ||
                task_mode === 'route' ||
                task_mode === 'parallel')
                ? { task_mode }
                : {}),
            },
            signal,
            (delta) => {
              if (!signal.aborted) post({ id, delta })
            },
          )
        })
      }
      default:
        throw Error('Unsupported cloud connection request.')
    }
  }

  return { route, cancel, stop }
}

module.exports = { createConnections }
