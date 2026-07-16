require('dotenv').config()
const express = require('express')
const cors = require('cors')
const path = require('path')
const prisma = require('./lib/prisma')

const app = express()
app.use(cors())
app.use(express.json())

app.use(express.static(path.join(__dirname, '../../frontend')))

app.use('/api/auth', require('./routes/auth'))
app.use('/api/courses', require('./routes/courses'))
app.use('/api/exercises', require('./routes/exercises'))
app.use('/api/submissions', require('./routes/submissions'))
app.use('/api/hints', require('./routes/hints'))
app.use('/api/progress', require('./routes/progress'))
app.use('/api/analytics', require('./routes/analytics'))
app.use('/api/ai', require('./routes/ai'))
app.use('/api/mcq', require('./routes/mcq'))

app.get('/', (req, res) => res.json({ message: 'API is running' }))

// ============================================================ AUTO-COMPLETE EXPIRED SESSIONS ============================================================
async function autoCompleteExpiredSessions() {
  try {
    const liveSessions = await prisma.course.findMany({
      where: { status: 'LIVE', liveStartedAt: { not: null } }
    })

    console.log(`[auto-complete] checked ${liveSessions.length} live session(s) at ${new Date().toISOString()}`)

    const now = Date.now()
    const expired = liveSessions.filter(course => {
      const elapsedMins = (now - new Date(course.liveStartedAt).getTime()) / 60000
      return elapsedMins >= course.durationMins
    })

    if (expired.length > 0) {
      await prisma.course.updateMany({
        where: { id: { in: expired.map(c => c.id) } },
        data: { status: 'DONE' }
      })
      console.log(`[auto-complete] marked DONE:`, expired.map(c => `${c.courseName} (id ${c.id})`))
    }
  } catch (err) {
    console.error('Auto-complete check failed:', err.message)
  }
}

setInterval(autoCompleteExpiredSessions, 10000)

const PORT = process.env.PORT || 5000
app.listen(PORT, () => console.log(`Server running on port ${PORT}`))