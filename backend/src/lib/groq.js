const Groq = require('groq-sdk')

const groq = new Groq({
  apiKey: process.env.GROQ_API_KEY
})

const MODEL = process.env.GROQ_MODEL || 'openai/gpt-oss-120b'

async function chat(prompt, systemPrompt = '', maxTokens= 2048) {
  const response = await groq.chat.completions.create({
    model: MODEL,
    messages: [
      ...(systemPrompt ? [{ role: 'system', content: systemPrompt }] : []),
      { role: 'user', content: prompt }
    ],
    temperature: 0.7,
    max_tokens: maxTokens
  })
  return response.choices[0].message.content
}

function sanitizeJsonString(raw) {
  let result = ''
  let inString = false
  let escapeNext = false

  for (let i = 0; i < raw.length; i++) {
    const char = raw[i]

    if (escapeNext) {
      result += char
      escapeNext = false
      continue
    }
    if (char === '\\') {
      result += char
      escapeNext = true
      continue
    }
    if (char === '"') {
      inString = !inString
      result += char
      continue
    }
    if (inString && char === '\n') { result += '\\n'; continue }
    if (inString && char === '\r') { result += '\\r'; continue }
    if (inString && char === '\t') { result += '\\t'; continue }

    result += char
  }
  return result
}

function extractJson(raw) {
  const cleaned = raw.replace(/```json|```/g, '').trim()
  const firstBrace = cleaned.indexOf('{')
  const firstBracket = cleaned.indexOf('[')

  let start, end
  if (firstBracket !== -1 && (firstBrace === -1 || firstBracket < firstBrace)) {
    start = firstBracket
    end = cleaned.lastIndexOf(']')
  } else {
    start = firstBrace
    end = cleaned.lastIndexOf('}')
  }

  if (start === -1 || end === -1) throw new Error('No JSON found')
  return cleaned.slice(start, end + 1)
}

async function chatJson(prompt, system, maxTokens = 2048) {
  let raw
  try {
    raw = await chat(prompt, system, maxTokens)
    const candidate = extractJson(raw)

    try {
      return JSON.parse(candidate)
    } catch (e) {
      try {
        return JSON.parse(sanitizeJsonString(candidate))
      } catch (e2) {
        const { jsonrepair } = require('jsonrepair')
        return JSON.parse(jsonrepair(sanitizeJsonString(candidate)))
      }
    }
  } catch (err) {
    const wrapped = new Error(err.message || 'AI returned an unparsable response')
    wrapped.raw = raw
    throw wrapped
  }
}

function normalizeEscapedWhitespace(str) {
  if (typeof str !== 'string') return str
  if (str.includes('\\n') && !str.includes('\n')) {
    return str
      .replace(/\\r\\n/g, '\n')
      .replace(/\\n/g, '\n')
      .replace(/\\t/g, '\t')
  }
  return str
}

module.exports = { chat, chatJson, extractJson, sanitizeJsonString, normalizeEscapedWhitespace }