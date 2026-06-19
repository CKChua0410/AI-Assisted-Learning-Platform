const express = require('express')
const prisma = require('../lib/prisma')
const auth = require('../middleware/auth')

const router = express.Router()

// POST - create exercise
router.post('/', auth(['LECTURER']), async (req, res) => {
  const { courseId, title, description, difficulty, exerciseType, starterCode, sampleSolution, expectedOutput, orderIndex } = req.body

  if (!courseId || !title || !description || !difficulty || !exerciseType) {
    return res.status(400).json({ error: 'All fields are required' })
  }

  try {
    const exercise = await prisma.exercise.create({
      data: {
        courseId: parseInt(courseId),
        title,
        description,
        difficulty,
        exerciseType,
        starterCode: starterCode || null,
        sampleSolution: sampleSolution || null,
        expectedOutput: expectedOutput || null,
        orderIndex: orderIndex || 0,
        status: 'LOCKED'
      }
    })
    res.status(201).json(exercise)
  } catch (err) {
    res.status(400).json({ error: err.message })
  }
})

// GET - all exercises for a course
router.get('/course/:courseId', auth(), async (req, res) => {
  try {
    const exercises = await prisma.exercise.findMany({
      where: { courseId: parseInt(req.params.courseId) },
      orderBy: { orderIndex: 'asc' }
    })
    res.json(exercises)
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

// GET - single exercise
// Students get starterCode only, lecturers get sampleSolution too
router.get('/:id', auth(), async (req, res) => {
  try {
    const exercise = await prisma.exercise.findUnique({
      where: { id: parseInt(req.params.id) }
    })
    if (!exercise) return res.status(404).json({ error: 'Exercise not found' })

    // Hide sample solution from students
    if (req.user.role === 'STUDENT') {
      const { sampleSolution, ...safeExercise } = exercise
      return res.json(safeExercise)
    }

    res.json(exercise)
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

// PATCH - update exercise status (LOCKED/ACTIVE/COMPLETE)
router.patch('/:id/status', auth(['LECTURER']), async (req, res) => {
  const { status } = req.body
  const validStatuses = ['LOCKED', 'ACTIVE', 'COMPLETE']

  if (!validStatuses.includes(status)) {
    return res.status(400).json({ error: 'Invalid status' })
  }

  try {
    const exercise = await prisma.exercise.update({
      where: { id: parseInt(req.params.id) },
      data: { status }
    })
    res.json(exercise)
  } catch (err) {
    res.status(400).json({ error: err.message })
  }
})

// PUT - update exercise details
router.put('/:id', auth(['LECTURER']), async (req, res) => {
  const { title, description, difficulty, exerciseType, starterCode, sampleSolution, expectedOutput, orderIndex } = req.body
  try {
    const existing = await prisma.exercise.findUnique({
      where: { id: parseInt(req.params.id) }
    })
    if (!existing) return res.status(404).json({ error: 'Exercise not found' })

    const exercise = await prisma.exercise.update({
      where: { id: parseInt(req.params.id) },
      data: {
        title,
        description,
        difficulty,
        exerciseType,
        starterCode,
        sampleSolution,
        expectedOutput,
        orderIndex
      }
    })
    res.json(exercise)
  } catch (err) {
    res.status(400).json({ error: err.message })
  }
})

// DELETE - delete exercise
router.delete('/:id', auth(['LECTURER']), async (req, res) => {
  try {
    const existing = await prisma.exercise.findUnique({
      where: { id: parseInt(req.params.id) }
    })
    if (!existing) return res.status(404).json({ error: 'Exercise not found' })

    await prisma.exercise.delete({ where: { id: parseInt(req.params.id) } })
    res.json({ message: 'Exercise deleted' })
  } catch (err) {
    res.status(400).json({ error: err.message })
  }
})

module.exports = router