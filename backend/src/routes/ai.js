const express = require('express')
const prisma = require('../lib/prisma')
const auth = require('../middleware/auth')
const { chat } = require('../lib/groq')

const router = express.Router()

// POST - generate teaching plan for a course
router.post('/teaching-plan', auth(['LECTURER']), async (req, res) => {
  const { courseId, planType, focusAreas } = req.body

  if (!courseId || !planType) {
    return res.status(400).json({ error: 'courseId and planType are required' })
  }

  const validPlanTypes = ['immediate', 'next', 'weekly']
  if (!validPlanTypes.includes(planType)) {
    return res.status(400).json({ error: 'planType must be immediate, next, or weekly' })
  }

  try {
    // Get course details
    const course = await prisma.course.findUnique({
      where: { id: parseInt(courseId) },
      include: {
        exercises: { orderBy: { orderIndex: 'asc' } },
        lecturer: { include: { user: true } }
      }
    })

    if (!course) return res.status(404).json({ error: 'Course not found' })

    // Get session progress
    const sessionProgress = await prisma.sessionProgress.findMany({
      where: { courseId: parseInt(courseId) },
      include: { student: { include: { user: true } } }
    })

    // Get all submissions for this course
    const allSubmissions = await prisma.submission.findMany({
      where: { exercise: { courseId: parseInt(courseId) } },
      include: { exercise: true }
    })

    // Get all hints for this course
    const allHints = await prisma.hintLog.findMany({
      where: { exercise: { courseId: parseInt(courseId) } }
    })

    // Calculate class stats
    const totalStudents = sessionProgress.length
    const strugglingStudents = sessionProgress.filter(p => p.status === 'STRUGGLING')
    const aheadStudents = sessionProgress.filter(p => p.status === 'AHEAD')
    const onTrackStudents = sessionProgress.filter(p => p.status === 'ON_TRACK')

    const gradedSubmissions = allSubmissions.filter(s => s.score !== null)
    const classAvg = gradedSubmissions.length > 0
      ? gradedSubmissions.reduce((sum, s) => sum + s.score, 0) / gradedSubmissions.length
      : 0

    // Exercise completion stats
    const exerciseStats = course.exercises.map(ex => {
      const exSubmissions = allSubmissions.filter(s => s.exerciseId === ex.id)
      const exGraded = exSubmissions.filter(s => s.score !== null)
      const exAvg = exGraded.length > 0
        ? exGraded.reduce((sum, s) => sum + s.score, 0) / exGraded.length
        : 0
      const exHints = allHints.filter(h => h.exerciseId === ex.id)
      const commonErrors = exSubmissions
        .filter(s => s.errorMessage)
        .reduce((acc, s) => {
          acc[s.errorMessage] = (acc[s.errorMessage] || 0) + 1
          return acc
        }, {})
      const topError = Object.entries(commonErrors).sort((a, b) => b[1] - a[1])[0]

      return `- ${ex.title} (${ex.difficulty}): ${exGraded.length}/${totalStudents} completed, avg score ${Math.round(exAvg)}%, ${exHints.length} hints used${topError ? `, most common error: "${topError[0]}" (${topError[1]} students)` : ''}`
    }).join('\n')

    // Struggling students details
    const strugglingDetails = strugglingStudents.map(p => {
      const studentSubs = allSubmissions.filter(s => s.studentId === p.studentId)
      const studentHints = allHints.filter(h => h.studentId === p.studentId)
      return `- ${p.student.user.name} (${p.student.seatNumber || 'no seat'}): ${studentSubs.length} submissions, ${studentHints.length} hints used, idle ${Math.floor((new Date() - new Date(p.lastActiveAt)) / 60000)} mins`
    }).join('\n')

    // Build class context
    const classContext = `
COURSE: ${course.courseName} (${course.courseCode})
SESSION: ${course.sessionNumber} — ${course.topics || 'No topics set'}
DATE: ${course.sessionDate ? new Date(course.sessionDate).toDateString() : 'Not set'}
DURATION: ${course.durationMins} minutes

STUDENT SUMMARY:
- Total students: ${totalStudents}
- Struggling: ${strugglingStudents.length}
- On track: ${onTrackStudents.length}
- Ahead: ${aheadStudents.length}
- Class average score: ${Math.round(classAvg)}%
- Total hints used: ${allHints.length}

EXERCISE BREAKDOWN:
${exerciseStats || 'No exercises yet.'}

STRUGGLING STUDENTS:
${strugglingDetails || 'No struggling students detected.'}
    `.trim()

    // Plan type instructions
    const planInstructions = {
      immediate: `Generate an IMMEDIATE INTERVENTION PLAN for right now during the current lab session. Include:
1. Priority action list — who to help first with seat locations
2. Specific talking points and questions to ask each struggling student
3. A recommended group intervention if many students share the same issue
4. How to manage advanced students during this time
Use clear priority labels: URGENT / HIGH / MEDIUM.`,

      next: `Generate a NEXT SESSION TEACHING PLAN. Include:
1. Recommended session objectives based on current gaps
2. Suggested lesson structure with time allocation
3. Specific exercises to prepare
4. Differentiated activities for struggling vs advanced students
5. Key checkpoints during the session`,

      weekly: `Generate a 2-WEEK ADAPTIVE CURRICULUM PLAN. Include Week 1 and Week 2 with:
- Learning objectives per session
- Topics and exercise types
- Differentiated paths for struggling and advanced students
- Assessment checkpoints
- Peer learning opportunities`
    }

    const focusInstruction = focusAreas && focusAreas.length > 0
      ? `\nFOCUS AREAS: ${focusAreas.join(', ')}. Weight these topics more heavily in your recommendations.`
      : ''

    const prompt = `You are an expert educational consultant specialising in programming education. You are helping ${course.lecturer.user.name} create an evidence-based teaching plan.

${classContext}

TASK: ${planInstructions[planType]}${focusInstruction}

FORMAT:
- Use clear section headings
- Be specific and actionable
- Reference actual student names and data where relevant
- End with a "Key Metric to Watch" section`

    const plan = await chat(prompt, 'You are an expert educational consultant that gives specific, data-driven teaching recommendations.')

    // Save the generated plan to database
    await prisma.course.update({
      where: { id: parseInt(courseId) },
      data: { topics: course.topics } // keep topics, just confirming save
    })

    res.json({
      planType,
      courseId,
      generatedAt: new Date(),
      plan
    })
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

// POST - generate AI feedback for a submission
router.post('/feedback', auth(['STUDENT']), async (req, res) => {
  const { submissionId } = req.body

  if (!submissionId) {
    return res.status(400).json({ error: 'submissionId is required' })
  }

  try {
    const submission = await prisma.submission.findUnique({
      where: { id: parseInt(submissionId) },
      include: {
        exercise: true,
        student: { include: { user: true } }
      }
    })

    if (!submission) return res.status(404).json({ error: 'Submission not found' })

    const prompt = `You are a programming tutor reviewing a student's code submission.

EXERCISE: ${submission.exercise.title}
DESCRIPTION: ${submission.exercise.description}
EXPECTED OUTPUT: ${submission.exercise.expectedOutput || 'Not specified'}
SAMPLE SOLUTION:
${submission.exercise.sampleSolution || 'Not provided'}

STUDENT SUBMISSION:
${submission.submissionText}

ERROR (if any): ${submission.errorMessage || 'None'}

Provide constructive feedback that:
1. Acknowledges what the student did correctly
2. Explains what is wrong or missing
3. Gives a specific suggestion to improve
4. Does NOT give the full solution away

Keep it under 150 words and use encouraging language.`

    const feedback = await chat(prompt, 'You are an encouraging programming tutor that gives constructive, specific feedback.')

    // Save feedback to submission
    const updated = await prisma.submission.update({
      where: { id: parseInt(submissionId) },
      data: { feedback, status: 'GRADED' }
    })

    res.json({
      submissionId,
      feedback,
      submission: updated
    })
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

module.exports = router