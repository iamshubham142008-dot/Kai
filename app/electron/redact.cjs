// Automatic sensitive-information redaction before outbound cloud requests or logging.
// Pure deterministic checks; never makes network calls or stores raw secrets.

function passesLuhn(digits) {
  let sum = 0
  let double = false
  for (let i = digits.length - 1; i >= 0; i--) {
    let n = digits.charCodeAt(i) - 48
    if (n < 0 || n > 9) return false
    if (double) {
      n *= 2
      if (n > 9) n -= 9
    }
    sum += n
    double = !double
  }
  return digits.length >= 13 && digits.length <= 19 && sum % 10 === 0
}

const TOKEN_RULES = [
  ['api_key', /\b(?:sk-(?:proj-|ant-|live-|test-)?[A-Za-z0-9_-]{16,}|nvapi-[A-Za-z0-9_-]{20,}|AIza[0-9A-Za-z_-]{30,}|gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|xox[baprs]-[A-Za-z0-9-]{16,}|AKIA[0-9A-Z]{16}|(?:pk|sk)_(?:live|test)_[A-Za-z0-9]{16,}|gsk_[A-Za-z0-9]{20,})\b/g, '[REDACTED_KEY]'],
  ['jwt', /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g, '[REDACTED_TOKEN]'],
  ['auth_header', /\b(Bearer|Basic)\s+[A-Za-z0-9._~+/-]{16,}=*/gi, '$1 [REDACTED_TOKEN]'],
  ['secret_assignment', /\b((?:password|passwd|pwd|api[_-]?key|secret|access[_-]?token|refresh[_-]?token|client[_-]?secret|private[_-]?key)\s*[:=]\s*)(["']?)[^\s"']{6,}\2/gi, '$1[REDACTED_SECRET]'],
]

const STRICT_PII_RULES = [
  ['ssn', /\b\d{3}-\d{2}-\d{4}\b/g, '[REDACTED_ID]'],
  ['aadhaar', /(?<!\d[ -])(?<!\d)\d{4}\s\d{4}\s\d{4}(?![ -]?\d)/g, '[REDACTED_ID]'],
]

const CONTACT_RULES = [
  ['email', /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g, '[REDACTED_EMAIL]'],
  ['phone', /(?<!\w)(?:\+?\d{1,3}[\s.-]?)?(?:\(\d{3}\)|\d{3})[\s.-]?\d{3}[\s.-]?\d{4}(?!\w)/g, '[REDACTED_PHONE]'],
]

function redactText(input, options = {}) {
  if (typeof input !== 'string' || !input) {
    return { text: typeof input === 'string' ? input : '', count: 0, categories: [] }
  }
  const { strictPii = true, redactContacts = false } = options
  let text = input
  let count = 0
  const categories = new Set()

  const apply = (category, regex, replacement) => {
    text = text.replace(regex, (...args) => {
      count++
      categories.add(category)
      if (typeof replacement === 'function') return replacement(...args)
      return replacement.replace(/\$(\d+)/g, (_, idx) => args[Number(idx)] ?? '')
    })
  }

  for (const [category, regex, replacement] of TOKEN_RULES) {
    apply(category, new RegExp(regex.source, regex.flags), replacement)
  }

  // Luhn-verified payment card numbers only, so ordinary IDs/dates aren't mangled.
  text = text.replace(/(?<!\d)\d(?:[ -]?\d){12,18}(?!\d)/g, (match) => {
    const digits = match.replace(/[ -]/g, '')
    if (digits.length >= 13 && digits.length <= 19 && passesLuhn(digits)) {
      count++
      categories.add('payment_card')
      return '[REDACTED_CARD]'
    }
    return match
  })

  if (strictPii) {
    for (const [category, regex, replacement] of STRICT_PII_RULES) {
      apply(category, new RegExp(regex.source, regex.flags), replacement)
    }
  }

  if (redactContacts) {
    for (const [category, regex, replacement] of CONTACT_RULES) {
      apply(category, new RegExp(regex.source, regex.flags), replacement)
    }
  }

  return { text, count, categories: [...categories] }
}

function detectSensitive(input, options = {}) {
  const result = redactText(input, options)
  return { count: result.count, categories: result.categories }
}

module.exports = { redactText, detectSensitive, passesLuhn }
