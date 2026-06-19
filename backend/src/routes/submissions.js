const express = require('express')
const prisma = require('../lib/prisma')
const auth = require('../middleware/auth')

const router = express.Router()

router.post('/', auth(['STUDENT']), async (req, res) => {
  const { exerciseId, submissionText, fileUrl } = req.body
  try {
    const student = await prisma.student.findUnique({
      where: { userId: req.user.userId }
    })
    const submission = await prisma.submission.create({
      data: { exerciseId, studentId: student.id, submissionText, fileUrl, status: 'SUBMITTED' }
    })
    res.status(201).json(submission)
  } catch (err) {
    res.status(400).json({ error: err.message })
  }
})

router.get('/exercise/:exerciseId', auth(['LECTURER']), async (req, res) => {
  const submissions = await prisma.submission.findMany({
    where: { exerciseId: parseInt(req.params.exerciseId) },
    include: { student: { include: { user: true } } }
  })
  res.json(submissions)
})

router.get('/my', auth(['STUDENT']), async (req, res) => {
  const student = await prisma.student.findUnique({
    where: { userId: req.user.userId }
  })
  const submissions = await prisma.submission.findMany({
    where: { studentId: student.id },
    include: { exercise: true }
  })
  res.json(submissions)
})

router.get('/:id', auth(), async (req, res) => {
  const submission = await prisma.submission.findUnique({
    where: { id: parseInt(req.params.id) },
    include: { exercise: true, student: { include: { user: true } } }
  })
  if (!submission) return res.status(404).json({ error: 'Submission not found' })
  res.json(submission)
})

module.exports = router