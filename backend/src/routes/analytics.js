const express = require('express')
const prisma = require('../lib/prisma')
const auth = require('../middleware/auth')

const router = express.Router()

// GET - student's own performance analytics
router.get('/my', auth(['STUDENT']), async (req, res) => {
  try {
    const student = await prisma.student.findUnique({
      where: { userId: req.user.userId }
    })

    if (!student) return res.status(404).json({ error: 'Student profile not found' })

    const submissions = await prisma.submission.findMany({
      where: { studentId: student.id },
      include: { exercise: true }
    })

    const hints = await prisma.hintLog.findMany({
      where: { studentId: student.id },
      include: { exercise: true }
    })

    // Score per exercise
    const exerciseBreakdown = submissions.map(s => ({
      exerciseId: s.exerciseId,
      exerciseTitle: s.exercise.title,
      difficulty: s.exercise.difficulty,
      score: s.score,
      status: s.status,
      attemptCount: s.attemptCount,
      timeSpentMins: s.timeSpentMins,
      errorMessage: s.errorMessage,
      feedback: s.feedback,
      hintsUsed: hints.filter(h => h.exerciseId === s.exerciseId).length
    }))

    // Overall stats
    const gradedSubmissions = submissions.filter(s => s.score !== null)
    const avgScore = gradedSubmissions.length > 0
      ? gradedSubmissions.reduce((sum, s) => sum + s.score, 0) / gradedSubmissions.length
      : 0

    const totalHints = hints.length
    const totalAttempts = submissions.reduce((sum, s) => sum + s.attemptCount, 0)

    // Score by difficulty
    const byDifficulty = {}
    for (const s of gradedSubmissions) {
      const diff = s.exercise.difficulty
      if (!byDifficulty[diff]) byDifficulty[diff] = { total: 0, count: 0 }
      byDifficulty[diff].total += s.score
      byDifficulty[diff].count += 1
    }
    const difficultyBreakdown = Object.entries(byDifficulty).map(([difficulty, data]) => ({
      difficulty,
      avgScore: Math.round(data.total / data.count)
    }))

    // Identify strengths and weaknesses
    const strengths = exerciseBreakdown
      .filter(e => e.score >= 80)
      .map(e => ({ title: e.exerciseTitle, score: e.score }))

    const weaknesses = exerciseBreakdown
      .filter(e => e.score !== null && e.score < 60)
      .map(e => ({ title: e.exerciseTitle, score: e.score, errorMessage: e.errorMessage }))

    res.json({
      overview: {
        avgScore: Math.round(avgScore),
        totalSubmissions: submissions.length,
        totalHintsUsed: totalHints,
        totalAttempts,
        completedExercises: gradedSubmissions.length
      },
      exerciseBreakdown,
      difficultyBreakdown,
      strengths,
      weaknesses
    })
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

// GET - single student analytics (lecturer only)
router.get('/student/:studentId', auth(['LECTURER']), async (req, res) => {
  try {
    const student = await prisma.student.findUnique({
      where: { id: parseInt(req.params.studentId) },
      include: { user: true }
    })

    if (!student) return res.status(404).json({ error: 'Student not found' })

    const submissions = await prisma.submission.findMany({
      where: { studentId: student.id },
      include: { exercise: true },
      orderBy: { submittedAt: 'desc' }
    })

    const hints = await prisma.hintLog.findMany({
      where: { studentId: student.id },
      include: { exercise: true }
    })

    const gradedSubmissions = submissions.filter(s => s.score !== null)
    const avgScore = gradedSubmissions.length > 0
      ? gradedSubmissions.reduce((sum, s) => sum + s.score, 0) / gradedSubmissions.length
      : 0

    // Struggling indicators
    const strugglingSignals = []
    if (hints.length >= 5) strugglingSignals.push(`Used ${hints.length} hints total`)
    const failedExercises = submissions.filter(s => s.attemptCount >= 3 && s.score < 70)
    if (failedExercises.length > 0) strugglingSignals.push(`${failedExercises.length} exercise(s) with 3+ attempts`)
    const lowScores = gradedSubmissions.filter(s => s.score < 50)
    if (lowScores.length > 0) strugglingSignals.push(`${lowScores.length} exercise(s) scored below 50%`)

    res.json({
      student: {
        id: student.id,
        name: student.user.name,
        studentNumber: student.studentNumber,
        seatNumber: student.seatNumber
      },
      overview: {
        avgScore: Math.round(avgScore),
        totalSubmissions: submissions.length,
        totalHintsUsed: hints.length,
        completedExercises: gradedSubmissions.length
      },
      strugglingSignals,
      submissions: submissions.map(s => ({
        exerciseId: s.exerciseId,
        exerciseTitle: s.exercise.title,
        score: s.score,
        status: s.status,
        attemptCount: s.attemptCount,
        feedback: s.feedback,
        errorMessage: s.errorMessage,
        hintsUsed: hints.filter(h => h.exerciseId === s.exerciseId).length
      }))
    })
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

// GET - full class analytics for a course (lecturer only)
router.get('/course/:courseId', auth(['LECTURER']), async (req, res) => {
  try {
    const courseId = parseInt(req.params.courseId)

    const exercises = await prisma.exercise.findMany({
      where: { courseId },
      orderBy: { orderIndex: 'asc' }
    })

    const exerciseStats = await Promise.all(exercises.map(async (ex) => {
      const submissions = await prisma.submission.findMany({
        where: { exerciseId: ex.id }
      })

      const gradedSubmissions = submissions.filter(s => s.score !== null)
      const avgScore = gradedSubmissions.length > 0
        ? gradedSubmissions.reduce((sum, s) => sum + s.score, 0) / gradedSubmissions.length
        : 0

      const commonErrors = submissions
        .filter(s => s.errorMessage)
        .reduce((acc, s) => {
          acc[s.errorMessage] = (acc[s.errorMessage] || 0) + 1
          return acc
        }, {})

      const topErrors = Object.entries(commonErrors)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 3)
        .map(([error, count]) => ({ error, count }))

      const hintsCount = await prisma.hintLog.count({
        where: { exerciseId: ex.id }
      })

      return {
        exerciseId: ex.id,
        title: ex.title,
        difficulty: ex.difficulty,
        status: ex.status,
        totalSubmissions: submissions.length,
        completedCount: gradedSubmissions.length,
        avgScore: Math.round(avgScore),
        totalHintsUsed: hintsCount,
        topErrors
      }
    }))

    // Class overview
    const allSubmissions = await prisma.submission.findMany({
      where: { exercise: { courseId } }
    })

    const allGraded = allSubmissions.filter(s => s.score !== null)
    const classAvg = allGraded.length > 0
      ? allGraded.reduce((sum, s) => sum + s.score, 0) / allGraded.length
      : 0

    const strugglingStudents = await prisma.sessionProgress.findMany({
      where: { courseId, status: 'STRUGGLING' },
      include: { student: { include: { user: true } } }
    })

    // --- topicStats: aggregate scores by Course.topics across all sessions ---
    const sessionsWithTopics = await prisma.course.findMany({
      where: { topics: { not: null } },
      include: {
        exercises: {
          include: { submissions: { where: { score: { not: null } } } }
        }
      }
    })

    const topicMap = {}
    for (const session of sessionsWithTopics) {
      const tags = session.topics.split(',').map(t => t.trim().toLowerCase()).filter(Boolean)
      for (const ex of session.exercises) {
        for (const sub of ex.submissions) {
          for (const tag of tags) {
            topicMap[tag] ??= { scores: [], strugglingStudents: new Set() }
            topicMap[tag].scores.push(sub.score)
            if (sub.score < 70) topicMap[tag].strugglingStudents.add(sub.studentId)
          }
        }
      }
    }

    const topicStats = Object.entries(topicMap).map(([topic, v]) => ({
      topic,
      avgScore: Math.round(v.scores.reduce((a, b) => a + b, 0) / v.scores.length),
      studentsBelow70: v.strugglingStudents.size
    }))

    res.json({
      overview: {
        classAvgScore: Math.round(classAvg),
        totalSubmissions: allSubmissions.length,
        strugglingCount: strugglingStudents.length,
        strugglingStudents: strugglingStudents.map(p => ({
          studentId: p.studentId,
          name: p.student.user.name,
          studentNumber: p.student.studentNumber,
          seatNumber: p.student.seatNumber
        }))
      },
      exerciseStats,
      topicStats
    })
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

// GET - completion overview across all lab sessions (lecturer only)
router.get('/sessions-overview', auth(['LECTURER']), async (req, res) => {
  try {
    const courses = await prisma.course.findMany({
      orderBy: { sessionNumber: 'asc' },
      include: {
        exercises: true,
        enrollments: true
      }
    })

    const sessionsOverview = await Promise.all(courses.map(async (course) => {
      const totalStudents = course.enrollments.length
      const totalExercises = course.exercises.length

      if (totalStudents === 0 || totalExercises === 0) {
        return {
          courseId: course.id,
          sessionNumber: course.sessionNumber,
          courseName: course.courseName,
          status: course.status,
          completedCount: 0,
          totalPossible: 0,
          completionPct: 0
        }
      }

      const exerciseIds = course.exercises.map(ex => ex.id)
      const gradedSubmissions = await prisma.submission.findMany({
        where: { exerciseId: { in: exerciseIds }, status: 'GRADED' },
        select: { studentId: true, exerciseId: true }
      })

      const completedExercisesByStudent = {}
      for (const sub of gradedSubmissions) {
        completedExercisesByStudent[sub.studentId] = (completedExercisesByStudent[sub.studentId] || 0) + 1
      }

      const completedStudents = Object.values(completedExercisesByStudent)
        .filter(count => count === totalExercises).length

      return {
        courseId: course.id,
        sessionNumber: course.sessionNumber,
        courseName: course.courseName,
        status: course.status,
        completedCount: completedStudents,
        totalPossible: totalStudents,
        completionPct: Math.round((completedStudents / totalStudents) * 100)
      }
    }))

    res.json({ sessions: sessionsOverview })
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

router.get('/course/:courseId/completion', auth(), async (req, res) => {
  try {
    const courseId = parseInt(req.params.courseId)
    const exercises = await prisma.exercise.findMany({
      where: { courseId },
      orderBy: { orderIndex: 'asc' }
    })
    const totalStudents = await prisma.enrollment.count({ where: { courseId } })

    const exerciseStats = await Promise.all(exercises.map(async (ex) => {
      const completedCount = await prisma.submission.count({
        where: { exerciseId: ex.id, status: 'GRADED' }
      })
      return { exerciseId: ex.id, completedCount }
    }))

    res.json({ totalStudents, exerciseStats })
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

router.get('/my/sessions', auth(['STUDENT']), async (req, res) => {
  try {
    const student = await prisma.student.findUnique({
      where: { userId: req.user.userId }
    })
    if (!student) return res.status(404).json({ error: 'Student profile not found' })

    const submissions = await prisma.submission.findMany({
      where: { studentId: student.id },
      include: { exercise: { include: { course: true } } }
    })

    const bySession = {}
    submissions.forEach(s => {
      const course = s.exercise.course
      if (!bySession[course.id]) {
        bySession[course.id] = {
          courseId: course.id,
          sessionNumber: course.sessionNumber,
          courseName: course.courseName,
          scores: []
        }
      }
      if (s.score !== null) bySession[course.id].scores.push(s.score)
    })

    const sessions = Object.values(bySession)
      .map(s => ({
        courseId: s.courseId,
        sessionNumber: s.sessionNumber,
        courseName: s.courseName,
        avgScore: s.scores.length > 0
          ? Math.round(s.scores.reduce((a, b) => a + b, 0) / s.scores.length)
          : null,
        exercisesGraded: s.scores.length
      }))
      .sort((a, b) => a.sessionNumber - b.sessionNumber)

    res.json({ sessions })
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

module.exports = router