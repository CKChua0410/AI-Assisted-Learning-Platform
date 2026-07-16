const express = require('express')
const prisma = require('../lib/prisma')
const auth = require('../middleware/auth')

const router = express.Router()

// POST - create MCQ questions for an exercise (lecturer only)
router.post('/questions', auth(['LECTURER']), async (req, res) => {
  const { exerciseId, questions } = req.body

  if (!exerciseId || !questions || questions.length === 0) {
    return res.status(400).json({ error: 'exerciseId and questions are required' })
  }

  try {
    const exercise = await prisma.exercise.findUnique({
      where: { id: parseInt(exerciseId) }
    })

    if (!exercise) return res.status(404).json({ error: 'Exercise not found' })
    if (exercise.exerciseType !== 'MCQ' && exercise.exerciseType !== 'QUIZ') {
      return res.status(400).json({ error: 'Exercise must be of type MCQ or QUIZ' })
    }

    // Create all questions with their options
    const created = await Promise.all(questions.map(async (q, index) => {
      return await prisma.question.create({
        data: {
          exerciseId: parseInt(exerciseId),
          questionText: q.questionText,
          orderIndex: q.orderIndex || index,
          options: {
            create: q.options.map((opt, optIndex) => ({
              optionText: opt.optionText,
              isCorrect: opt.isCorrect || false,
              orderIndex: optIndex
            }))
          }
        },
        include: { options: true }
      })
    }))

    res.status(201).json({
      message: 'Questions created successfully',
      questions: created
    })
  } catch (err) {
    res.status(400).json({ error: err.message })
  }
})

// GET - get all questions for an exercise
// Students see questions without isCorrect field
// Lecturers see full details
router.get('/questions/:exerciseId', auth(), async (req, res) => {
  try {
    const questions = await prisma.question.findMany({
      where: { exerciseId: parseInt(req.params.exerciseId) },
      include: { options: { orderBy: { orderIndex: 'asc' } } },
      orderBy: { orderIndex: 'asc' }
    })

    if (!questions.length) {
      return res.status(404).json({ error: 'No questions found for this exercise' })
    }

    // Hide correct answer from students
    if (req.user.role === 'STUDENT') {
      const safeQuestions = questions.map(q => ({
        ...q,
        options: q.options.map(({ isCorrect, ...opt }) => opt)
      }))
      return res.json(safeQuestions)
    }

    res.json(questions)
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

// POST - student submits MCQ answers
router.post('/submit', auth(['STUDENT']), async (req, res) => {
  const { exerciseId, answers } = req.body
  // answers = [{ questionId, optionId }, ...]

  if (!exerciseId || !answers || answers.length === 0) {
    return res.status(400).json({ error: 'exerciseId and answers are required' })
  }

  try {
    const student = await prisma.student.findUnique({
      where: { userId: req.user.userId }
    })

    if (!student) return res.status(404).json({ error: 'Student profile not found' })

    // Get all questions with correct answers
    const questions = await prisma.question.findMany({
      where: { exerciseId: parseInt(exerciseId) },
      include: { options: true }
    })

    if (!questions.length) {
      return res.status(404).json({ error: 'No questions found for this exercise' })
    }

    const questionIds = questions.map(q => q.id)
    await prisma.answer.deleteMany({
      where: { studentId: student.id, questionId: { in: questionIds } }
    })

    // Grade each answer
    let correctCount = 0
    const gradedAnswers = await Promise.all(answers.map(async (a) => {
      const option = await prisma.option.findUnique({
        where: { id: parseInt(a.optionId) }
      })

      const isCorrect = option ? option.isCorrect : false
      if (isCorrect) correctCount++

      // Save answer to database
      return await prisma.answer.create({
        data: {
          studentId: student.id,
          questionId: parseInt(a.questionId),
          optionId: parseInt(a.optionId),
          isCorrect
        }
      })
    }))

    // Calculate score
    const score = Math.round((correctCount / questions.length) * 100)

    // Save or update submission
    const existing = await prisma.submission.findFirst({
      where: { exerciseId: parseInt(exerciseId), studentId: student.id }
    })

    let submission
    if (existing) {
      submission = await prisma.submission.update({
        where: { id: existing.id },
        data: {
          status: 'GRADED',
          score,
          attemptCount: existing.attemptCount + 1,
          submittedAt: new Date()
        }
      })
    } else {
      submission = await prisma.submission.create({
        data: {
          exerciseId: parseInt(exerciseId),
          studentId: student.id,
          status: 'GRADED',
          score,
          attemptCount: 1
        }
      })
    }

    const exerciseRecord = await prisma.exercise.findUnique({
      where: { id: parseInt(exerciseId) }
    })

    await prisma.sessionProgress.upsert({
      where: {
        studentId_courseId: {
          studentId: student.id,
          courseId: exerciseRecord.courseId
        }
      },
      update: {
        lastActiveAt: new Date(),
        isOnline: true,
        status: score >= 70 ? 'ON_TRACK' : 'STRUGGLING'
      },
      create: {
        studentId: student.id,
        courseId: exerciseRecord.courseId,
        lastActiveAt: new Date(),
        isOnline: true,
        status: score >= 70 ? 'ON_TRACK' : 'STRUGGLING'
      }
    })

    res.json({
      score,
      correctCount,
      totalQuestions: questions.length,
      submission,
      answers: gradedAnswers
    })
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

// GET - get student's answers for an exercise
router.get('/answers/:exerciseId', auth(['STUDENT']), async (req, res) => {
  try {
    const student = await prisma.student.findUnique({
      where: { userId: req.user.userId }
    })

    if (!student) return res.status(404).json({ error: 'Student profile not found' })

    const answers = await prisma.answer.findMany({
      where: {
        studentId: student.id,
        question: { exerciseId: parseInt(req.params.exerciseId) }
      },
      include: {
        question: true,
        option: true
      },
      orderBy: { answeredAt: 'desc' }
    })

    res.json(answers)
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

// DELETE - delete a question (lecturer only)
router.delete('/questions/:questionId', auth(['LECTURER']), async (req, res) => {
  try {
    const question = await prisma.question.findUnique({
      where: { id: parseInt(req.params.questionId) }
    })

    if (!question) return res.status(404).json({ error: 'Question not found' })

    await prisma.question.delete({
      where: { id: parseInt(req.params.questionId) }
    })

    res.json({ message: 'Question deleted successfully' })
  } catch (err) {
    res.status(400).json({ error: err.message })
  }
})

module.exports = router