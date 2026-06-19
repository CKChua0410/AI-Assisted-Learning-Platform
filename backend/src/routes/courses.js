const express = require('express')
const prisma = require('../lib/prisma')
const auth = require('../middleware/auth')

const router = express.Router()

// POST - create a course/session
router.post('/', auth(['LECTURER']), async (req, res) => {
  const { courseCode, courseName, semester, year, sessionDate, durationMins, topics, sessionNumber } = req.body

  if (!courseCode || !courseName || !semester || !year) {
    return res.status(400).json({ error: 'All fields are required' })
  }

  try {
    const lecturer = await prisma.lecturer.findUnique({
      where: { userId: req.user.userId }
    })

    if (!lecturer) {
      return res.status(404).json({ error: 'Lecturer profile not found' })
    }

    const course = await prisma.course.create({
      data: {
        courseCode,
        courseName,
        semester,
        year,
        lecturerId: lecturer.id,
        sessionDate: sessionDate ? new Date(sessionDate) : null,
        durationMins: durationMins || 120,
        topics: topics || null,
        sessionNumber: sessionNumber || 1,
        status: 'UPCOMING'
      }
    })
    res.status(201).json(course)
  } catch (err) {
    res.status(400).json({ error: err.message })
  }
})

// GET - all courses
router.get('/', auth(), async (req, res) => {
  try {
    const courses = await prisma.course.findMany({
      include: { lecturer: { include: { user: true } } },
      orderBy: { sessionNumber: 'asc' }
    })
    res.json(courses)
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

// GET - single course with exercises
router.get('/:id', auth(), async (req, res) => {
  try {
    const course = await prisma.course.findUnique({
      where: { id: parseInt(req.params.id) },
      include: {
        exercises: { orderBy: { orderIndex: 'asc' } },
        lecturer: { include: { user: true } }
      }
    })
    if (!course) return res.status(404).json({ error: 'Course not found' })
    res.json(course)
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

// PATCH - update session status (UPCOMING/LIVE/DONE)
router.patch('/:id/status', auth(['LECTURER']), async (req, res) => {
  const { status } = req.body
  const validStatuses = ['UPCOMING', 'LIVE', 'DONE']

  if (!validStatuses.includes(status)) {
    return res.status(400).json({ error: 'Invalid status' })
  }

  try {
    const lecturer = await prisma.lecturer.findUnique({
      where: { userId: req.user.userId }
    })

    const existing = await prisma.course.findUnique({
      where: { id: parseInt(req.params.id) }
    })

    if (!existing) return res.status(404).json({ error: 'Course not found' })
    if (existing.lecturerId !== lecturer.id) {
      return res.status(403).json({ error: 'Not authorized' })
    }

    const course = await prisma.course.update({
      where: { id: parseInt(req.params.id) },
      data: { status }
    })
    res.json(course)
  } catch (err) {
    res.status(400).json({ error: err.message })
  }
})

// PUT - update course details
router.put('/:id', auth(['LECTURER']), async (req, res) => {
  const { courseCode, courseName, semester, year, sessionDate, durationMins, topics, sessionNumber } = req.body
  try {
    const lecturer = await prisma.lecturer.findUnique({
      where: { userId: req.user.userId }
    })

    const existing = await prisma.course.findUnique({
      where: { id: parseInt(req.params.id) }
    })

    if (!existing) return res.status(404).json({ error: 'Course not found' })
    if (existing.lecturerId !== lecturer.id) {
      return res.status(403).json({ error: 'Not authorized to update this course' })
    }

    const course = await prisma.course.update({
      where: { id: parseInt(req.params.id) },
      data: {
        courseCode,
        courseName,
        semester,
        year,
        sessionDate: sessionDate ? new Date(sessionDate) : undefined,
        durationMins,
        topics,
        sessionNumber
      }
    })
    res.json(course)
  } catch (err) {
    res.status(400).json({ error: err.message })
  }
})

// DELETE - delete course
router.delete('/:id', auth(['LECTURER']), async (req, res) => {
  try {
    const lecturer = await prisma.lecturer.findUnique({
      where: { userId: req.user.userId }
    })

    const existing = await prisma.course.findUnique({
      where: { id: parseInt(req.params.id) }
    })

    if (!existing) return res.status(404).json({ error: 'Course not found' })
    if (existing.lecturerId !== lecturer.id) {
      return res.status(403).json({ error: 'Not authorized to delete this course' })
    }

    await prisma.course.delete({ where: { id: parseInt(req.params.id) } })
    res.json({ message: 'Course deleted' })
  } catch (err) {
    res.status(400).json({ error: err.message })
  }
})

module.exports = router