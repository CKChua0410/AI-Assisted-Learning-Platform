const express = require('express')
const prisma = require('../lib/prisma')
const auth = require('../middleware/auth')

const router = express.Router()

router.post('/', auth(['LECTURER']), async (req, res) => {
  const { courseCode, courseName, semester, year } = req.body
  try {
    const lecturer = await prisma.lecturer.findUnique({
      where: { userId: req.user.userId }
    })
    const course = await prisma.course.create({
      data: { courseCode, courseName, semester, year, lecturerId: lecturer.id }
    })
    res.status(201).json(course)
  } catch (err) {
    res.status(400).json({ error: err.message })
  }
})

router.get('/', auth(), async (req, res) => {
  const courses = await prisma.course.findMany({
    include: { lecturer: { include: { user: true } } }
  })
  res.json(courses)
})

router.get('/:id', auth(), async (req, res) => {
  const course = await prisma.course.findUnique({
    where: { id: parseInt(req.params.id) },
    include: { exercises: true }
  })
  if (!course) return res.status(404).json({ error: 'Course not found' })
  res.json(course)
})

router.put('/:id', auth(['LECTURER']), async (req, res) => {
  try {
    const course = await prisma.course.update({
      where: { id: parseInt(req.params.id) },
      data: req.body
    })
    res.json(course)
  } catch (err) {
    res.status(400).json({ error: err.message })
  }
})

router.delete('/:id', auth(['LECTURER']), async (req, res) => {
  await prisma.course.delete({ where: { id: parseInt(req.params.id) } })
  res.json({ message: 'Course deleted' })
})

module.exports = router