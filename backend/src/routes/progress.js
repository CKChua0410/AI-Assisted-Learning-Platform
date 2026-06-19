const express = require('express')
const prisma = require('../lib/prisma')
const auth = require('../middleware/auth')

const router = express.Router()

// GET - live monitor data for a course (lecturer only)
router.get('/course/:courseId', auth(['LECTURER']), async (req, res) => {
  try {
    const courseId = parseInt(req.params.courseId)

    const progress = await prisma.sessionProgress.findMany({
      where: { courseId },
      include: {
        student: {
          include: { user: true }
        }
      },
      orderBy: { status: 'asc' }
    })

    // Get submission data for each student
    const enriched = await Promise.all(progress.map(async (p) => {
      const submissions = await prisma.submission.findMany({
        where: {
          studentId: p.studentId,
          exercise: { courseId }
        },
        include: { exercise: true }
      })

      const hints = await prisma.hintLog.count({
        where: {
          studentId: p.studentId,
          exercise: { courseId }
        }
      })

      const avgScore = submissions.length > 0
        ? submissions.reduce((sum, s) => sum + (s.score || 0), 0) / submissions.length
        : 0

      const idleMins = Math.floor(
        (new Date() - new Date(p.lastActiveAt)) / 60000
      )

      if (idleMins >= 5 && p.status !== 'STRUGGLING') {
        await prisma.sessionProgress.update({
            where: {
            studentId_courseId: {
                studentId: p.studentId,
                courseId
            }
            },
            data: { status: 'STRUGGLING' }
        })
        p.status = 'STRUGGLING' // update local object too
        }

      return {
        studentId: p.studentId,
        name: p.student.user.name,
        studentNumber: p.student.studentNumber,
        seatNumber: p.student.seatNumber,
        status: p.status,
        overallScore: Math.round(avgScore),
        hintsUsed: hints,
        idleMins,
        helpRequested: p.helpRequested,
        lastActiveAt: p.lastActiveAt,
        submissions: submissions.map(s => ({
          exerciseId: s.exerciseId,
          exerciseTitle: s.exercise.title,
          score: s.score,
          status: s.status,
          attemptCount: s.attemptCount,
          errorMessage: s.errorMessage
        }))
      }
    }))

    // Summary stats for the tutor dashboard
    const summary = {
      total: enriched.length,
      struggling: enriched.filter(s => s.status === 'STRUGGLING').length,
      onTrack: enriched.filter(s => s.status === 'ON_TRACK').length,
      ahead: enriched.filter(s => s.status === 'AHEAD').length,
      helpRequested: enriched.filter(s => s.helpRequested).length,
      avgScore: enriched.length > 0
        ? Math.round(enriched.reduce((sum, s) => sum + s.overallScore, 0) / enriched.length)
        : 0
    }

    res.json({ summary, students: enriched })
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

// PATCH - student requests help (raises hand)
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

// PATCH - lecturer dismisses help request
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
      data: { helpRequested: false }
    })

    res.json({ message: 'Help request dismissed', progress })
  } catch (err) {
    res.status(400).json({ error: err.message })
  }
})

// PATCH - update student activity (called periodically from frontend)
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
        ...(status && { status })
      },
      create: {
        studentId: student.id,
        courseId: parseInt(courseId),
        lastActiveAt: new Date(),
        status: status || 'ON_TRACK'
      }
    })

    res.json(progress)
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

module.exports = router