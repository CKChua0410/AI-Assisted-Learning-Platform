const express = require('express')
const prisma = require('../lib/prisma')
const auth = require('../middleware/auth')

const router = express.Router()

router.post('/', auth(['LECTURER']), async (req, res) => {
  const { courseId, title, description, difficulty, exerciseType, deadline } = req.body
  try {
    const exercise = await prisma.exercise.create({
      data: { courseId, title, description, difficulty, exerciseType, deadline: new Date(deadline) }
    })
    res.status(201).json(exercise)
  } catch (err) {
    res.status(400).json({ error: err.message })
  }
})

router.get('/course/:courseId', auth(), async (req, res) => {
  const exercises = await prisma.exercise.findMany({
    where: { courseId: parseInt(req.params.courseId) }
  })
  res.json(exercises)
})

router.get('/:id', auth(), async (req, res) => {
  const exercise = await prisma.exercise.findUnique({
    where: { id: parseInt(req.params.id) }
  })
  if (!exercise) return res.status(404).json({ error: 'Exercise not found' })
  res.json(exercise)
})

router.put('/:id', auth(['LECTURER']), async (req, res) => {
  try {
    const exercise = await prisma.exercise.update({
      where: { id: parseInt(req.params.id) },
      data: req.body
    })
    res.json(exercise)
  } catch (err) {
    res.status(400).json({ error: err.message })
  }
})

router.delete('/:id', auth(['LECTURER']), async (req, res) => {
  await prisma.exercise.delete({ where: { id: parseInt(req.params.id) } })
  res.json({ message: 'Exercise deleted' })
})

module.exports = router