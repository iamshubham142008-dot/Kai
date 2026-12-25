const kaiWebSites = new Map([
  ['youtube', ['YouTube', 'https://www.youtube.com/']],
  ['you tube', ['YouTube', 'https://www.youtube.com/']],
  ['gmail', ['Gmail', 'https://mail.google.com/']],
  ['google mail', ['Gmail', 'https://mail.google.com/']],
  ['google', ['Google', 'https://www.google.com/']],
  ['spotify', ['Spotify', 'https://open.spotify.com/']],
  ['wikipedia', ['Wikipedia', 'https://www.wikipedia.org/']],
  ['github', ['GitHub', 'https://github.com/']],
  ['reddit', ['Reddit', 'https://www.reddit.com/']],
  ['discord', ['Discord', 'https://discord.com/']],
  ['twitch', ['Twitch', 'https://www.twitch.tv/']],
  ['netflix', ['Netflix', 'https://www.netflix.com/']],
  ['instagram', ['Instagram', 'https://www.instagram.com/']],
  ['google maps', ['Google Maps', 'https://maps.google.com/']],
  ['google drive', ['Google Drive', 'https://drive.google.com/']],
  ['google calendar', ['Google Calendar', 'https://calendar.google.com/']],
  ['google docs', ['Google Docs', 'https://docs.google.com/']],
  ['outlook', ['Outlook', 'https://outlook.com/']],
])

const kaiBrowserNames = '(?:(?:google\\s+)?chrome(?:\\s+browser)?|(?:microsoft\\s+)?edge(?:\\s+browser)?|(?:the\\s+|my\\s+)?default\\s+browser|my\\s+browser)'
const kaiOpenBrowser = new RegExp(`^(?:open|launch)\\s+(${kaiBrowserNames})(?:,\\s*(?:then\\s+)?|\\s+(?:and(?:\\s+then)?|then)\\s+)([\\s\\S]+)$`, 'i')
const kaiBrowserSuffix = new RegExp(`\\s+(?:on|in|using|with)\\s+(${kaiBrowserNames})$`, 'i')
const kaiPoliteLead = /^(?:please[,\s]+|(?:can|could|would|will)\s+you[,\s]+)+/i
const kaiQuotes = /(?<![\p{L}\p{N}_])(?:"[^"]*"|“[^”]*”|'[^']*'|‘[^’]*’)/gu
const kaiAnotherAction = /(?:\s+(?:(?:and|then|also)(?:\s+then)?|&&?)\s+|[;\r\n]\s*|[,.!?]\s+(?:then\s+)?)(?:please\s+)?(?:open|launch|visit|go\s+to|search|look\s+up|play|email|send|draft|compose|write|run|install|download|delete|close)\b/i

function kaiActionBrowser(name) {
  if (/chrome/i.test(name)) return 'chrome'
  if (/edge/i.test(name)) return 'edge'
  return 'default'
}

function kaiCommandSurface(value) {
  return value.trim().replace(/[.!?]+$/, '').trimEnd().replace(/(?:,\s*|\s+)please$/i, '').trimEnd()
}

function kaiUnquote(value) {
  const pairs = { '"': '"', "'": "'", '“': '”', '‘': '’' }
  return value.length > 1 && pairs[value[0]] === value.at(-1) ? value.slice(1, -1) : value
}

function kaiHasAnotherAction(value) {
  return kaiAnotherAction.test(value.replace(kaiQuotes, ' '))
}

function kaiWebAddress(value) {
  const address = kaiUnquote(value)
  if (address.length > 2048 || /[\x00-\x20\\]/.test(address)) return null
  const target = address.match(/^(?:(https?):\/\/)?([a-z\d.-]+)(?::\d{1,5})?(?=[/?#]|$)/i)
  if (!target) return null
  const domain = target[2].replace(/\.$/, '')
  const hostShape = /^(?:[a-z\d](?:[a-z\d-]{0,61}[a-z\d])?\.)+(?:[a-z]{2,63}|xn--[a-z\d-]{2,59})$/i
  if (!hostShape.test(domain) || /\.(?:localhost|localdomain|local|internal|lan|home|onion)$/i.test(domain)) return null
  try {
    const url = new URL(target[1] ? address : `https://${address}`)
    url.hostname = domain
    return url.href.length <= 2048 ? { url: url.href, label: url.hostname } : null
  } catch {
    return null
  }
}

const kaiDraftField = /(?:^|(?:\s*[,;]\s*|\s+)(?:and\s+)?)(?:(?<subject>(?:with\s+(?:the\s+)?)?subject(?:\s+line)?)|(?<body>saying|that\s+says|with\s+(?:the\s+)?(?:body|message)|body|(?<=\band\s+|[,;]\s*)message|message(?=\s*:))|(?<goal>about|regarding|asking|telling|requesting|inviting|reminding|thanking|explaining|to\s+(?:ask|tell|request|invite|remind|thank|explain)))(?:\s*:\s*|\s+|$)/gi
const kaiGmailDraftLead = new RegExp(`^(?:open|launch)\\s+(?:gmail|google\\s+mail)(?:\\s+(?:on|in|using|with)\\s+(${kaiBrowserNames}))?(?:,\\s*(?:then\\s+)?|\\s+(?:and(?:\\s+then)?|then)\\s+)([\\s\\S]+)$`, 'i')
const kaiEmailLead = new RegExp(`^(?:(?:draft|compose|write|prepare)\\s+(?:me\\s+)?(?:an?\\s+)?(e-?mail|message|draft)|(e-?mail))\\b(?:\\s+(?:in|on)\\s+(gmail)\\b)?(?:\\s+(?:on|in|using|with)\\s+(${kaiBrowserNames}))?(?:\\s+([\\s\\S]+)|[.!?]*)$`, 'i')

function kaiDraftFieldAt(value) {
  const quoted = [...value.matchAll(kaiQuotes)]
  return [...value.matchAll(kaiDraftField)].find((marker) =>
    !quoted.some((quote) => marker.index >= quote.index && marker.index < quote.index + quote[0].length),
  )
}

function kaiEmailRecipient(recipient) {
  if (!recipient) return { to: '', name: '' }
  const bracketed = recipient.match(/^([\p{L}\p{M}\p{N} .'’\-]+)<([^<>]+)>$/u)
  const address = (bracketed?.[2] || recipient).trim()
  if (address.length <= 254 && /^[a-z\d!#$%&'*+/=?^_`{|}~-]+(?:\.[a-z\d!#$%&'*+/=?^_`{|}~-]+)*@(?:[a-z\d](?:[a-z\d-]{0,61}[a-z\d])?\.)+[a-z]{2,63}$/i.test(address)) {
    return { to: address, name: bracketed?.[1].trim() || '' }
  }
  return /^[\p{L}\p{M}\p{N}][\p{L}\p{M}\p{N} .'’\-]*$/u.test(recipient)
    ? { to: '', name: recipient }
    : null
}

function kaiDraftAction(command, browser) {
  const wrapper = command.match(kaiGmailDraftLead)
  const core = (wrapper?.[2] || command).replace(kaiPoliteLead, '')
  const header = core.match(kaiEmailLead)
  if (!header) return null
  const [, form, direct, gmail, namedBrowser, details] = header
  if (form && !/^e-?mail$/i.test(form) && !gmail && !wrapper) return null
  for (const choice of [wrapper?.[1], namedBrowser]) {
    if (!choice) continue
    const requested = kaiActionBrowser(choice)
    if (browser && browser !== requested) return null
    browser = requested
  }
  const remainder = (details || '').trim()
  const first = kaiDraftFieldAt(remainder)
  const start = remainder.slice(0, first?.index ?? remainder.length).trim()
  const hasTo = /^to\s+/i.test(start)
  if (start && !hasTo && !direct) return null
  const recipient = (hasTo ? start.replace(/^to\s+/i, '') : start).trim().replace(/[.!?]+$/, '')
  if (kaiHasAnotherAction(recipient)) return null
  const parsedRecipient = kaiEmailRecipient(recipient)
  if (!parsedRecipient) return null
  const { to, name } = parsedRecipient
  if (direct && !to && !first) return null

  let subject = ''
  let body = ''
  let instruction = ''
  if (first) {
    let field = first
    let value = remainder.slice(first.index + first[0].length).trim()
    if (field.groups.subject) {
      const next = kaiDraftFieldAt(value)
      const subjectText = value.slice(0, next?.index ?? value.length).trim()
      subject = kaiUnquote(subjectText)
      if (!subject.trim() || kaiHasAnotherAction(subjectText)) return null
      if (next?.groups.subject) return null
      if (next) value = value.slice(next.index + next[0].length).trim()
      field = next
    }
    if (field && (!value || (!field.groups.body && kaiHasAnotherAction(value)))) return null
    if (field?.groups.body) body = kaiUnquote(value)
    if (field?.groups.goal) {
      const audience = name ? ` to ${name}` : ''
      instruction = `Write an email${audience} ${field.groups.goal} ${value}`
    }
  }
  return { kind: 'draft', to, subject, body, instruction, browser: browser || 'default' }
}

function kaiSearchAction(engine, value, browser) {
  const term = value.trim()
  if (!term || kaiHasAnotherAction(term)) return null
  const query = kaiUnquote(term)
  if (!query.trim()) return null
  const site = engine.toLowerCase().replace(/\s+/g, '')
  if (site === 'spotify') {
    if (!browser) return { kind: 'spotify', query, play: false }
    if (/^\.{1,2}$/.test(query.trim())) return null
    const url = new URL('https://open.spotify.com/search/' + encodeURIComponent(query.trim()))
    return url.href.length <= 2048 ? { kind: 'web', url: url.href, browser, label: 'Spotify' } : null
  }
  const youtube = site === 'youtube'
  const url = new URL(youtube ? 'https://www.youtube.com/results' : 'https://www.google.com/search')
  url.searchParams.set(youtube ? 'search_query' : 'q', query)
  return url.href.length <= 2048
    ? { kind: 'web', url: url.href, browser: browser || 'default', label: youtube ? 'YouTube' : 'Google' }
    : null
}

function parseKaiAction(text) {
  if (typeof text !== 'string' || text.length > 8192 || /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(text)) return null
  let command = text.trim()
    .replace(/^(?:(?:hey|okay|ok)[,\s]+)?kai(?:\s*[,!:]\s*|\s+)/i, '')
    .replace(kaiPoliteLead, '')
  let browser = ''
  const browserLead = command.match(kaiOpenBrowser)
  if (browserLead) {
    browser = kaiActionBrowser(browserLead[1])
    command = browserLead[2].replace(kaiPoliteLead, '')
  }

  const draft = kaiDraftAction(command, browser)
  if (draft) return draft

  command = kaiCommandSurface(command)
  const browserTail = command.match(kaiBrowserSuffix)
  if (browserTail) {
    const requested = kaiActionBrowser(browserTail[1])
    if (browser && browser !== requested) return null
    browser = requested
    command = command.slice(0, browserTail.index).trimEnd()
  }

  const play = command.match(/^(?:play\s+(.+?)\s+(?:on|in)\s+spotify|(?:open|launch)\s+spotify\s+(?:and(?:\s+then)?|then)\s+play\s+(.+))$/i)
  if (play) {
    const term = (play[1] || play[2]).trim()
    const query = kaiUnquote(term)
    return !browser && query.trim() && !kaiHasAnotherAction(term) ? { kind: 'spotify', query, play: true } : null
  }

  const searchTail = command.match(/^(?:search(?:\s+for)?|look\s+up|find)\s+(.+?)\s+(?:on|in)\s+(google|you\s*tube|spotify)$/i)
  if (searchTail) return kaiSearchAction(searchTail[2], searchTail[1], browser)
  const searchLead = command.match(/^(?:(?:search|look\s+up|find)\s+(?:(?:on|in)\s+)?(google|you\s*tube|spotify)|(google|you\s*tube|spotify)\s+search(?=\s+for\b))\s+(.+)$/i)
  if (searchLead) return kaiSearchAction(searchLead[1] || searchLead[2], searchLead[3].replace(/^for(?:\s+|$)/i, ''), browser)
  const openSearch = command.match(/^(?:open|launch)\s+(google|you\s*tube|spotify)\s+(?:and(?:\s+then)?|then)\s+(?:search(?:\s+for)?|look\s+up)\s+(.+)$/i)
  if (openSearch) return kaiSearchAction(openSearch[1], openSearch[2], browser)
  const google = command.match(/^(?:search\s+(?:the\s+web\s+)?for|look\s+up)\s+(.+)$/i)
  if (google) return kaiSearchAction('google', google[1], browser)

  const open = command.match(/^(open(?:\s+up)?|go\s+to|visit|launch|navigate\s+to|take\s+me\s+to)\s+(.+)$/i)
  if (!open) return null
  const target = open[2]
  if (!browser && /^(?:open|launch)\b/i.test(open[1]) && /^(?:spotify|discord)$/i.test(target)) return null
  const name = target.replace(/^the\s+|\s+website$/gi, '').toLowerCase().replace(/\s+/g, ' ')
  const site = kaiWebSites.get(name)
  const destination = site ? { url: site[1], label: site[0] } : kaiWebAddress(target)
  return destination ? { kind: 'web', ...destination, browser: browser || 'default' } : null
}

if (typeof module !== 'undefined' && module.exports) module.exports = { parseKaiAction }
