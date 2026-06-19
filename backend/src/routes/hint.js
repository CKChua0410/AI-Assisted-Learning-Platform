const express = require('express')
const prisma = require('../lib/prisma')
const auth = require('../middleware/auth')
const { chat } = require('../lib/groq')

const router = express.Router()

// POST - request a hint for an exercise
router.post('/', auth(['STUDENT']), async (req, res) => {
  const { exerciseId } = req.body

  if (!exerciseId) {
    return res.status(400).json({ error: 'exerciseId is required' })
  }

  try {
    const student = await prisma.student.findUnique({
      where: { userId: req.user.userId }
    })

    if (!student) return res.status(404).json({ error: 'Student profile not found' })

    // Get exercise details
    const exercise = await prisma.exercise.findUnique({
      where: { id: parseInt(exerciseId) }
    })

    if (!exercise) return res.status(404).json({ error: 'Exercise not found' })

    // Count how many hints this student has already used for this exercise
    const hintCount = await prisma.hintLog.count({
      where: { studentId: student.id, exerciseId: parseInt(exerciseId) }
    })

    if (hintCount >= 3) {
      return res.status(400).json({
        error: 'Maximum hints reached',
        message: 'You have used all 3 hints for this exercise. Try reviewing the starter code or ask your lecturer for help.'
      })
    }

    // Get previous hints so AI doesn't repeat them
    const previousHints = await prisma.hintLog.findMany({
      where: { studentId: student.id, exerciseId: parseInt(exerciseId) },
      orderBy: { hintNumber: 'asc' }
    })

    const previousHintsText = previousHints.length > 0
      ? `Previous hints already given:\n${previousHints.map(h => `Hint ${h.hintNumber}: ${h.hintText}`).join('\n')}`
      : 'No previous hints given.'

    // Build prompt
    const prompt = `You are a helpful programming tutor assistant. A student needs a hint for a Python exercise.

EXERCISE TITLE: ${exercise.title}
EXERCISE DESCRIPTION: ${exercise.description}
STARTER CODE:
${exercise.starterCode || 'No starter code provided.'}

${previousHintsText}

This is hint number ${hintCount + 1} of 3.
- Hint 1: Give a very general nudge about what concept to think about. Do NOT give code.
- Hint 2: Be more specific about what is missing or wrong. Still no direct code solution.
- Hint 3: Give a strong directional hint that almost solves it, with a small code snippet if necessary.

Provide ONLY the hint text, no preamble or explanation.`

    const hintText = await chat(prompt, 'You are a programming tutor that gives progressive hints to students without giving away the full solution.')

    // Save hint to database
    const hint = await prisma.hintLog.create({
      data: {
        studentId: student.id,
        exerciseId: parseInt(exerciseId),
        hintNumber: hintCount + 1,
        hintText
      }
    })

    // Update session progress — notify tutor if student is using many hints
    const newHintCount = hintCount + 1

    await prisma.sessionProgress.upsert({
    where: {
        studentId_courseId: {
        studentId: student.id,
        courseId: exercise.courseId
        }
    },
    update: {
        lastActiveAt: new Date(),
        // Flag as struggling if student has used 2+ hints on same exercise
        status: newHintCount >= 2 ? 'STRUGGLING' : undefined
    },
    create: {
        studentId: student.id,
        courseId: exercise.courseId,
        lastActiveAt: new Date(),
        status: newHintCount >= 2 ? 'STRUGGLING' : 'ON_TRACK'
    }
    })

    res.status(201).json({
      hintNumber: hint.hintNumber,
      hintText: hint.hintText,
      hintsRemaining: 3 - hint.hintNumber
    })
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

// GET - get all hints used by student for an exercise
router.get('/:exerciseId', auth(['STUDENT']), async (req, res) => {
  try {
    const student = await prisma.student.findUnique({
      where: { userId: req.user.userId }
    })

    if (!student) return res.status(404).json({ error: 'Student profile not found' })

    const hints = await prisma.hintLog.findMany({
      where: {
        studentId: student.id,
        exerciseId: parseInt(req.params.exerciseId)
      },
      orderBy: { hintNumber: 'asc' }
    })

    res.json({
      hints,
      hintsUsed: hints.length,
      hintsRemaining: 3 - hints.length
    })
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

module.exports = router