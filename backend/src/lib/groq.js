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

module.exports = { chat }