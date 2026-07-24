const Groq = require('groq-sdk')

const groq = new Groq({
  apiKey: process.env.GROQ_API_KEY
})

const MODEL = process.env.GROQ_MODEL || 'llama-3.3-70b-versatile'

async function chat(prompt, systemPrompt = '') {
  const response = await groq.chat.completions.create({
    model: MODEL,
    messages: [
      ...(systemPrompt ? [{ role: 'system', content: systemPrompt }] : []),
      { role: 'user', content: prompt }
    ],
    temperature: 0.7,
    max_tokens: 1024
  })
  return response.choices[0].message.content
}

function extractJson(raw) {
  const cleaned = raw.replace(/```json|```/g, '').trim()
  const start = cleaned.indexOf('{')
  const end = cleaned.lastIndexOf('}')
  if (start === -1 || end === -1) throw new Error('No JSON object found')
  return cleaned.slice(start, end + 1)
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

async function chatJson(prompt, system) {
  const raw = await chat(prompt, system)
  const candidate = extractJson(raw)

  try {
    return JSON.parse(candidate)
  } catch (e) {
    try {
      return JSON.parse(sanitizeJsonString(candidate))
    } catch (e2) {
      try {
        const { jsonrepair } = require('jsonrepair')
        return JSON.parse(jsonrepair(sanitizeJsonString(candidate)))
      } catch (e3) {
        const err = new Error('AI returned an unparsable response')
        err.raw = raw
        throw err
      }
    }
  }
}

module.exports = { chat, chatJson, extractJson, sanitizeJsonString }