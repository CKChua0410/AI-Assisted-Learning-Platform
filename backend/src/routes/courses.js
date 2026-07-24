const express = require('express')
const prisma = require('../lib/prisma')
const auth = require('../middleware/auth')

const router = express.Router()

router.post('/', auth(['LECTURER']), async (req, res) => {
  const { courseCode, courseName, semester, year, sessionDate, durationMins, topics, sessionNumber, status, targetProgram, targetYear } = req.body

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

    const newSessionNumber = sessionNumber || 1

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
        sessionNumber: newSessionNumber,
        status: status || 'UPCOMING'
      }
    })

    // Collect studentIds to enroll from all applicable sources, then dedupe.
    const studentIdsToEnroll = new Set()

    // Source 1: carry over enrollments from the previous session of this course
    const previousSession = await prisma.course.findFirst({
      where: {
        courseCode,
        sessionNumber: { lt: newSessionNumber }
      },
      orderBy: { sessionNumber: 'desc' }
    })

    if (previousSession) {
      const previousEnrollments = await prisma.enrollment.findMany({
        where: { courseId: previousSession.id },
        select: { studentId: true }
      })
      previousEnrollments.forEach(e => studentIdsToEnroll.add(e.studentId))
    }

    // Source 2: explicit program/year targeting (existing behaviour, unchanged)
    if (targetProgram && targetYear) {
      const matchingStudents = await prisma.student.findMany({
        where: { program: targetProgram, year: parseInt(targetYear) },
        select: { id: true }
      })
      matchingStudents.forEach(s => studentIdsToEnroll.add(s.id))
    }

    if (studentIdsToEnroll.size > 0) {
      await prisma.enrollment.createMany({
        data: Array.from(studentIdsToEnroll).map(id => ({
          studentId: id,
          courseId: course.id
        })),
        skipDuplicates: true
      })
    }

    const autoEnrolledCount = await prisma.enrollment.count({
      where: { courseId: course.id }
    })

    res.status(201).json({
      ...course,
      autoEnrolledCount,
      carriedOverFromSession: previousSession ? previousSession.sessionNumber : null
    })
  } catch (err) {
    res.status(400).json({ error: err.message })
  }
})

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

router.get('/code/:courseCode/summary', auth(), async (req, res) => {
  try {
    const { courseCode } = req.params

    const sessions = await prisma.course.findMany({
      where: { courseCode },
      select: { id: true }
    })
    const sessionIds = sessions.map(s => s.id)

    if (sessionIds.length === 0) {
      return res.json({ enrolledCount: 0, avgScore: 0, completed: 0, total: 0 })
    }

    const enrollments = await prisma.enrollment.findMany({
      where: { courseId: { in: sessionIds } },
      select: { studentId: true },
      distinct: ['studentId']
    })

    const doneCount = await prisma.course.count({
      where: { courseCode, status: 'DONE' }
    })

    const submissions = await prisma.submission.findMany({
      where: { exercise: { courseId: { in: sessionIds } } },
      select: { score: true }
    })
    const avgScore = submissions.length > 0
      ? Math.round(submissions.reduce((sum, s) => sum + (s.score || 0), 0) / submissions.length)
      : 0

    res.json({
      enrolledCount: enrollments.length,
      avgScore,
      completed: doneCount,
      total: sessionIds.length
    })
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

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

    const updateData = { status }
    if (status === 'LIVE') {
      updateData.liveStartedAt = new Date()   // NEW — stamp the real go-live moment
    }

    const course = await prisma.course.update({
      where: { id: parseInt(req.params.id) },
      data: updateData
    })
    res.json(course)
  } catch (err) {
    res.status(400).json({ error: err.message })
  }
})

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

// GET - list currently enrolled students for a session
router.get('/:id/enrollments', auth(['LECTURER']), async (req, res) => {
  try {
    const enrollments = await prisma.enrollment.findMany({
      where: { courseId: parseInt(req.params.id) },
      include: { student: { include: { user: true } } },
      orderBy: { enrolledAt: 'asc' }
    })
    res.json(enrollments.map(e => ({
      studentId: e.studentId,
      name: e.student.user.name,
      studentNumber: e.student.studentNumber,
      program: e.student.program,
      year: e.student.year
    })))
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

// GET - search students NOT yet enrolled in this session (for adding)
router.get('/:id/enrollment-candidates', auth(['LECTURER']), async (req, res) => {
  try {
    const courseId = parseInt(req.params.id)
    const search = (req.query.search || '').trim()

    const enrolled = await prisma.enrollment.findMany({
      where: { courseId },
      select: { studentId: true }
    })
    const enrolledIds = enrolled.map(e => e.studentId)

    const students = await prisma.student.findMany({
      where: {
        id: { notIn: enrolledIds },
        ...(search ? { user: { name: { contains: search, mode: 'insensitive' } } } : {})
      },
      include: { user: true },
      take: 20
    })

    res.json(students.map(s => ({
      studentId: s.id,
      name: s.user.name,
      studentNumber: s.studentNumber,
      program: s.program,
      year: s.year
    })))
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

// POST - enroll one or more students into this session
router.post('/:id/enroll', auth(['LECTURER']), async (req, res) => {
  const { studentIds } = req.body
  if (!Array.isArray(studentIds) || studentIds.length === 0) {
    return res.status(400).json({ error: 'studentIds array required' })
  }
  try {
    const courseId = parseInt(req.params.id)
    await prisma.enrollment.createMany({
      data: studentIds.map(id => ({ studentId: parseInt(id), courseId })),
      skipDuplicates: true
    })
    res.json({ message: `${studentIds.length} student(s) enrolled` })
  } catch (err) {
    res.status(400).json({ error: err.message })
  }
})

// DELETE - remove one student from this session
router.delete('/:id/enroll/:studentId', auth(['LECTURER']), async (req, res) => {
  try {
    await prisma.enrollment.deleteMany({
      where: {
        courseId: parseInt(req.params.id),
        studentId: parseInt(req.params.studentId)
      }
    })
    res.json({ message: 'Student removed from session' })
  } catch (err) {
    res.status(400).json({ error: err.message })
  }
})

module.exports = router