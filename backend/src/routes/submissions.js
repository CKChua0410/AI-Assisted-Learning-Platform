const express = require('express')
const prisma = require('../lib/prisma')
const auth = require('../middleware/auth')

const router = express.Router()

router.post('/', auth(['STUDENT']), async (req, res) => {
  const { exerciseId, submissionText, fileUrl, timeSpentMins } = req.body

  if (!exerciseId || !submissionText) {
    return res.status(400).json({ error: 'exerciseId and submissionText are required' })
  }

  try {
    const student = await prisma.student.findUnique({
      where: { userId: req.user.userId }
    })

    if (!student) return res.status(404).json({ error: 'Student profile not found' })

    const exercise = await prisma.exercise.findUnique({
      where: { id: parseInt(exerciseId) },
      include: { course: true }
    })
    if (!exercise) return res.status(404).json({ error: 'Exercise not found' })
    if (exercise.course.status === 'DONE') {
      return res.status(403).json({ error: 'This lab session has ended. Submissions are closed.' })
    }

    const existing = await prisma.submission.findFirst({
      where: { exerciseId: parseInt(exerciseId), studentId: student.id }
    })

    if (existing) {
      const updated = await prisma.submission.update({
        where: { id: existing.id },
        data: {
          submissionText,
          fileUrl: fileUrl || null,
          status: 'SUBMITTED',
          submittedAt: new Date(),
          attemptCount: existing.attemptCount + 1,
          timeSpentMins: timeSpentMins || null
        }
      })
      return res.json(updated)
    }

    const submission = await prisma.submission.create({
      data: {
        exerciseId: parseInt(exerciseId),
        studentId: student.id,
        submissionText,
        fileUrl: fileUrl || null,
        status: 'SUBMITTED',
        timeSpentMins: timeSpentMins || null,
        attemptCount: 1
      }
    })
    res.status(201).json(submission)
  } catch (err) {
    res.status(400).json({ error: err.message })
  }
})

router.get('/exercise/:exerciseId', auth(['LECTURER']), async (req, res) => {
  try {
    const submissions = await prisma.submission.findMany({
      where: { exerciseId: parseInt(req.params.exerciseId) },
      include: { student: { include: { user: true } } },
      orderBy: { submittedAt: 'desc' }
    })
    res.json(submissions)
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

router.get('/my', auth(['STUDENT']), async (req, res) => {
  try {
    const student = await prisma.student.findUnique({
      where: { userId: req.user.userId }
    })

    if (!student) return res.status(404).json({ error: 'Student profile not found' })

    const submissions = await prisma.submission.findMany({
      where: { studentId: student.id },
      include: { exercise: true },
      orderBy: { submittedAt: 'desc' }
    })
    res.json(submissions)
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

router.get('/:id', auth(), async (req, res) => {
  try {
    const submission = await prisma.submission.findUnique({
      where: { id: parseInt(req.params.id) },
      include: { 
        exercise: true, 
        student: { 
          include: { user: true } 
        } 
      }
    })

    if (!submission) {
      return res.status(404).json({ error: 'Submission not found' })
    }

    if (req.user.role === 'STUDENT') {
      const student = await prisma.student.findUnique({
        where: { userId: req.user.userId }
      })

      if (!student || submission.studentId !== student.id) {
        return res.status(403).json({ error: 'Not authorized to view this submission' })
      }
    } 
    else if (req.user.role === 'LECTURER') {
    } 
    else {
      return res.status(403).json({ error: 'Not authorized' })
    }

    res.json(submission)
  } catch (err) {
    console.error(err)
    res.status(500).json({ error: err.message })
  }
})

router.patch('/:id/grade', auth(['LECTURER']), async (req, res) => {
  const { score, feedback } = req.body

  if (score === undefined || score < 0 || score > 100) {
    return res.status(400).json({ error: 'Score must be between 0 and 100' })
  }

  try {
    const submission = await prisma.submission.update({
      where: { id: parseInt(req.params.id) },
      data: {
        score,
        feedback: feedback || null,
        status: 'GRADED'
      }
    })
    res.json(submission)
  } catch (err) {
    res.status(400).json({ error: err.message })
  }
})

router.patch('/:id/error', auth(['STUDENT']), async (req, res) => {
  const { errorMessage } = req.body
  try {
    const submission = await prisma.submission.update({
      where: { id: parseInt(req.params.id) },
      data: { errorMessage }
    })
    res.json(submission)
  } catch (err) {
    res.status(400).json({ error: err.message })
  }
})

module.exports = router