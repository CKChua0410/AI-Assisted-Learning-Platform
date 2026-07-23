const express = require('express')
const prisma = require('../lib/prisma')
const auth = require('../middleware/auth')

const router = express.Router()

router.patch('/checkin', auth(['STUDENT']), async (req, res) => {
  const { courseId } = req.body

  if (!courseId) return res.status(400).json({ error: 'courseId is required' })

  try {
    const student = await prisma.student.findUnique({
      where: { userId: req.user.userId }
    })

    if (!student) return res.status(404).json({ error: 'Student profile not found' })

    const existing = await prisma.sessionProgress.findUnique({
      where: {
        studentId_courseId: {
          studentId: student.id,
          courseId: parseInt(courseId)
        }
      }
    })

    const progress = await prisma.sessionProgress.upsert({
      where: {
        studentId_courseId: {
          studentId: student.id,
          courseId: parseInt(courseId)
        }
      },
      update: {
        checkedInAt: existing?.checkedInAt ?? new Date(),
        isOnline: true,
        lastActiveAt: new Date()
      },
      create: {
        studentId: student.id,
        courseId: parseInt(courseId),
        checkedInAt: new Date(),
        isOnline: true,
        lastActiveAt: new Date()
      }
    })

    res.json(progress)
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

router.get('/course/:courseId', auth(['LECTURER']), async (req, res) => {
  try {
    const courseId = parseInt(req.params.courseId)

    const course = await prisma.course.findUnique({
      where: { id: courseId },
      select: { status: true }
    })
    const isSessionDone = course?.status === 'DONE'

    const enrolledCount = await prisma.enrollment.count({
      where: { courseId }
    })

    const presentCount = await prisma.sessionProgress.count({
      where: { courseId, checkedInAt: { not: null } }
    })

    const totalExercises = await prisma.exercise.count({
      where: { courseId, status: { not: 'LOCKED' } }
    })

    const progress = await prisma.sessionProgress.findMany({
      where: { courseId },
      include: {
        student: {
          include: { user: true }
        }
      },
      orderBy: { student: { user: { name: 'asc' } } }
    })

    const enriched = await Promise.all(progress.map(async (p) => {
      const submissions = await prisma.submission.findMany({
        where: {
          studentId: p.studentId,
          exercise: { courseId }
        },
        include: { exercise: true }
      })

      const hintsUsed = await prisma.hintLog.count({
        where: {
          studentId: p.studentId,
          exercise: { courseId }
        }
      })

      const avgScore = submissions.length > 0
        ? submissions.reduce((sum, s) => sum + (s.score || 0), 0) / submissions.length
        : 0

      const gradedCount = submissions.filter(s => s.status === 'GRADED').length
      const hasCompletedAllExercises = totalExercises > 0 && gradedCount >= totalExercises

      let idleMins, currentStatus

      if (isSessionDone || hasCompletedAllExercises) {
        idleMins = null
        currentStatus = hasCompletedAllExercises && !isSessionDone ? 'ON_TRACK' : p.status
      } else {
        idleMins = p.isOnline && p.lastActiveAt
          ? Math.floor((new Date() - new Date(p.lastActiveAt)) / 60000)
          : null

        if (!p.isOnline) {
          currentStatus = p.status
        } else if (idleMins >= 5) {
          currentStatus = 'STRUGGLING'
        } else if (p.status === 'STRUGGLING') {
          currentStatus = 'ON_TRACK'
        } else {
          currentStatus = p.status
        }
      }

      return {
        studentId: p.studentId,
        name: p.student.user.name,
        studentNumber: p.student.studentNumber,
        seatNumber: p.student.seatNumber,
        status: currentStatus,
        overallScore: Math.round(avgScore),
        hintsUsed,
        idleMins,
        helpRequested: p.helpRequested,
        checkedInAt: p.checkedInAt,
        lastActiveAt: p.lastActiveAt,
        submissions: submissions.map(s => ({
          exerciseId: s.exerciseId,
          exerciseTitle: s.exercise.title,
          score: s.score,
          attemptCount: s.attemptCount || 0
        }))
      }
    }))

    const summary = {
      total: enrolledCount,
      present: presentCount,   
      struggling: enriched.filter(s => s.status === 'STRUGGLING').length,
      helpRequested: enriched.filter(s => s.helpRequested).length,
      avgScore: enriched.length > 0 
        ? Math.round(enriched.reduce((sum, s) => sum + s.overallScore, 0) / enriched.length)
        : 0
    }

    res.json({ summary, students: enriched })
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: err.message })
  }
})

// enrollment.js (new file) or add to course.js
router.post('/course/:courseId/enroll', auth(['LECTURER']), async (req, res) => {
  const courseId = parseInt(req.params.courseId)
  const studentId = parseInt(req.body.studentId)

  try {
    const enrollment = await prisma.enrollment.upsert({
      where: { studentId_courseId: { studentId, courseId } },
      update: {},
      create: { studentId, courseId }
    })
    res.status(201).json(enrollment)
  } catch (err) {
    res.status(400).json({ error: err.message })
  }
})

router.patch('/logout', auth(['STUDENT']), async (req, res) => {
  const { courseId } = req.body
  if (!courseId) return res.status(400).json({ error: 'courseId is required' })

  try {
    const student = await prisma.student.findUnique({
      where: { userId: req.user.userId }
    })
    if (!student) return res.status(404).json({ error: 'Student profile not found' })

    const progress = await prisma.sessionProgress.update({
      where: {
        studentId_courseId: {
          studentId: student.id,
          courseId: parseInt(courseId)
        }
      },
      data: { isOnline: false }
    })

    res.json({ message: 'Logged out of session', progress })
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

router.patch('/help', auth(['STUDENT']), async (req, res) => {
  const { courseId } = req.body

  if (!courseId) return res.status(400).json({ error: 'courseId is required' })

  try {
    const student = await prisma.student.findUnique({
      where: { userId: req.user.userId }
    })

    if (!student) return res.status(404).json({ error: 'Student profile not found' })

    const progress = await prisma.sessionProgress.upsert({
      where: {
        studentId_courseId: {
          studentId: student.id,
          courseId: parseInt(courseId)
        }
      },
      update: {
        helpRequested: true,
        status: 'STRUGGLING',
        lastActiveAt: new Date()
      },
      create: {
        studentId: student.id,
        courseId: parseInt(courseId),
        helpRequested: true,
        status: 'STRUGGLING',
        lastActiveAt: new Date()
      }
    })

    res.json({ message: 'Help request sent to your lecturer', progress })
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

router.patch('/help/:studentId/dismiss', auth(['LECTURER']), async (req, res) => {
  const { courseId } = req.body

  if (!courseId) return res.status(400).json({ error: 'courseId is required' })

  try {
    const progress = await prisma.sessionProgress.update({
      where: {
        studentId_courseId: {
          studentId: parseInt(req.params.studentId),
          courseId: parseInt(courseId)
        }
      },
      data: { 
        helpRequested: false, 
        status: "ON_TRACK"
      }
    })

    res.json({ message: 'Help request dismissed', progress })
  } catch (err) {
    res.status(400).json({ error: err.message })
  }
})

router.patch('/activity', auth(['STUDENT']), async (req, res) => {
  const { courseId, status } = req.body

  if (!courseId) return res.status(400).json({ error: 'courseId is required' })

  try {
    const student = await prisma.student.findUnique({
      where: { userId: req.user.userId }
    })

    if (!student) return res.status(404).json({ error: 'Student profile not found' })

    const progress = await prisma.sessionProgress.upsert({
      where: {
        studentId_courseId: {
          studentId: student.id,
          courseId: parseInt(courseId)
        }
      },
      update: {
        lastActiveAt: new Date(),
        isOnline: true,
        ...(status && { status })
      },
      create: {
        studentId: student.id,
        courseId: parseInt(courseId),
        lastActiveAt: new Date(),
        isOnline: true,
        status: status || 'ON_TRACK'
      }
    })

    res.json(progress)
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

module.exports = router