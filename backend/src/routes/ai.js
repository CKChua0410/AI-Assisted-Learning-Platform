const express = require('express')
const prisma = require('../lib/prisma')
const auth = require('../middleware/auth')
const { chat, chatJson, normalizeEscapedWhitespace } = require('../lib/groq')

const router = express.Router()

const feedbackSummaryCache = new Map()

router.post('/generate-exercise', auth(['LECTURER']), async (req, res) => {
  try {
    const { courseId, exerciseType, difficulty } = req.body  // 'CODING' | 'MCQ'
    const targetDifficulty = ['Easy', 'Medium', 'Hard'].includes(difficulty) ? difficulty : 'Easy'
    const course = await prisma.course.findUnique({ where: { id: courseId } })
    if (!course) return res.status(404).json({ error: 'Session not found' })

    const prompt = exerciseType === 'MCQ'
      ? `You are creating a ${targetDifficulty.toLowerCase()}-difficulty Python multiple-choice quiz question for a lab session.
Session name: ${course.courseName}
Topics: ${course.topics || 'general programming fundamentals'}

Generate ONE MCQ exercise with 2-3 questions at ${targetDifficulty} difficulty. Respond ONLY with valid JSON, no markdown:
{
  "title": "short exercise title",
  "description": "1-2 sentence intro for the student",
  "difficulty": "${targetDifficulty}",
  "questions": [
    { "questionText": "...", "options": [{"optionText":"...", "isCorrect":true}, {"optionText":"...", "isCorrect":false}, ...] }
  ]
}`
      : `You are creating a ${targetDifficulty.toLowerCase()}-difficulty Python programming exercise for a lab session.
Session name: ${course.courseName}
Topics: ${course.topics || 'general programming fundamentals'}

Generate ONE coding exercise at ${targetDifficulty} difficulty. Respond ONLY with valid JSON, no markdown, no explanation:
{
  "title": "short exercise title",
  "description": "clear instructions for the student, 1-3 sentences",
  "difficulty": "${targetDifficulty}",
  "starterCode": "python starter code with a comment placeholder, no solution",
  "expectedOutput": "expected stdout if the student solves it correctly"
}

Important: the starterCode value must be a single JSON string — replace every line break in the code with \\n and every double quote with \\". Do not include literal newlines inside any string value.`

    let draft
    try {
      draft = await chatJson(prompt, 'You are an experienced programming instructor designing beginner-friendly exercises. Output valid JSON only.', 3000)
      if (draft.starterCode)    draft.starterCode = normalizeEscapedWhitespace(draft.starterCode)
      if (draft.expectedOutput) draft.expectedOutput = normalizeEscapedWhitespace(draft.expectedOutput)
    } catch (e) {
      console.error('Bad AI generate-exercise JSON:', e.raw)
      return res.status(502).json({ error: 'AI returned an unparsable response. Please try again.' })
    }

    res.json(draft)
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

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

    // Full class roster — every enrolled student, not just struggling ones, so the
    // AI can reference specific students by name across the whole class
    const studentRoster = sessionProgress.map(p => {
      const studentSubs = allSubmissions.filter(s => s.studentId === p.studentId)
      const studentHints = allHints.filter(h => h.studentId === p.studentId)
      return `- ${p.student.user.name} (${p.student.seatNumber || 'no seat'}) [${p.status}]: ${Math.round(p.overallScore)}% avg, ${studentSubs.length} submissions, ${studentHints.length} hints used`
    }).join('\n')

    // Seperated struggling students details for AI to prioritise 
    const strugglingDetails = strugglingStudents.map(p => {
      const studentSubs = allSubmissions.filter(s => s.studentId === p.studentId)
      const studentHints = allHints.filter(h => h.studentId === p.studentId)
      return `- ${p.student.user.name} (${p.student.seatNumber || 'no seat'}): ${studentSubs.length} submissions, ${studentHints.length} hints used, idle ${Math.floor((new Date() - new Date(p.lastActiveAt)) / 60000)} mins`
    }).join('\n')

    // Per-student AI feedback already given on their submissions — gives the plan
    // concrete, individual talking points instead of only aggregate numbers.
    // Capped at 30 entries to keep the prompt within a reasonable token budget.
    const feedbackByStudent = allSubmissions
      .filter(s => s.feedback)
      .sort((a, b) => new Date(b.submittedAt) - new Date(a.submittedAt))
      .slice(0, 30)
      .map(s => {
        const p = sessionProgress.find(sp => sp.studentId === s.studentId)
        const name = p ? p.student.user.name : `Student #${s.studentId}`
        return `- ${name} — "${s.exercise.title}": ${s.feedback}`
      })
      .join('\n')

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

FULL CLASS ROSTER:
${studentRoster || 'No students enrolled yet.'}

STRUGGLING STUDENTS (priority detail):
${strugglingDetails || 'No struggling students detected.'}

AI FEEDBACK GIVEN TO STUDENTS ON THEIR SUBMISSIONS (most recent first):
${feedbackByStudent || 'No feedback generated yet.'}
    `.trim()

    // Plan type instructions
    const planInstructions = {
      immediate: `Generate an IMMEDIATE INTERVENTION PLAN for right now during the current lab session. Include:
1. Priority action list — who to help first with seat locations
2. Specific talking points and questions to ask each struggling student, drawing on their actual feedback history where available
3. A recommended group intervention if many students share the same issue
4. How to manage advanced students during this time
Use clear priority labels: URGENT / HIGH / MEDIUM.`,

      next: `Generate a NEXT SESSION TEACHING PLAN. Include:
1. Recommended session objectives based on current gaps
2. Suggested lesson structure with time allocation
3. Specific exercises to prepare
4. Differentiated activities for struggling vs advanced students, naming students where the data supports it
5. Key checkpoints during the session`,

      weekly: `Generate a 2-WEEK ADAPTIVE CURRICULUM PLAN. Include Week 1 and Week 2 with:
- Learning objectives per session
- Topics and exercise types
- Differentiated paths for struggling and advanced students, naming students where the data supports it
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
- Reference actual student names, scores, and feedback content where relevant — do not invent names or details not present in the data above
- End with a "Key Metric to Watch" section`

    const maxTokensByPlanType = {
      immediate: 1500,
      next: 2000,
      weekly: 4000
    }

    const plan = await chat(
      prompt,
      'You are an expert educational consultant that gives specific, data-driven teaching recommendations.',
      maxTokensByPlanType[planType]
    )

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

router.get('/alerts/:courseId', auth(['LECTURER']), async (req, res) => {
  const courseId = parseInt(req.params.courseId)
  try {
    const progress = await prisma.sessionProgress.findMany({
      where: { courseId },
      include: { student: { include: { user: true } } }
    })
    const submissions = await prisma.submission.findMany({
      where: { exercise: { courseId } },
      include: { exercise: true },
      orderBy: { submittedAt: 'desc' }
    })
    const hints = await prisma.hintLog.findMany({ where: { exercise: { courseId } } })

    const feedbackSamples = submissions
    .filter(s => s.feedback)
    .slice(0, 20) 
    .map(s => `- ${s.exercise.title}: "${s.feedback}"`)
    .join('\n')

    const studentSummaries = progress.map(p => {
      const subs = submissions.filter(s => s.studentId === p.studentId)
      const latestSub = subs[0]
      return {
        studentId: p.studentId,
        name: p.student.user.name,
        seat: p.student.seatNumber,
        status: p.status,
        overallScore: p.overallScore,
        idleMins: p.idleMins,
        helpRequested: p.helpRequested,
        attemptsOnCurrent: latestSub?.attemptCount || 0,
        currentExercise: latestSub?.exercise?.title || null,
        lastError: latestSub?.errorMessage || null,
        hintsUsed: hints.filter(h => h.studentId === p.studentId).length
      }
    })

    const heavyHintUsers = studentSummaries.filter(s => s.hintsUsed >= 3)
    const totalStudents = progress.length
    const avgScore = totalStudents
      ? progress.reduce((s, p) => s + p.overallScore, 0) / totalStudents : 0

    const dataContext = `
      CLASS SNAPSHOT (${totalStudents} students, avg progress ${Math.round(avgScore)}%):
      ${studentSummaries.map(s => `- [id:${s.studentId}] ${s.name} (${s.seat || 'no seat'}) [${s.status}]: ${Math.round(s.overallScore)}%, idle ${s.idleMins}min, help requested: ${s.helpRequested}, ${s.hintsUsed} hints, ${s.attemptsOnCurrent} attempts on "${s.currentExercise || 'none'}"${s.lastError ? `, last error: "${s.lastError}"` : ''}`).join('\n')}

      HINT USAGE: ${heavyHintUsers.length} student(s) have used 3+ hints: ${heavyHintUsers.map(s => s.name).join(', ') || 'none'}

      RECENT AI FEEDBACK GIVEN TO STUDENTS:
      ${feedbackSamples || 'No feedback generated yet.'}`.trim()

    const prompt = `You are monitoring a live programming lab. Based ONLY on the data below, return up to 4 alerts a tutor should see right now.

${dataContext}

Return ONLY a JSON array, no markdown, no extra text. Each item:
{"severity":"urgent"|"warning"|"info","title":string,"message":string,"studentIds":[number]}

Rules:
- urgent: one student idle a long time (e.g. idle >= 10 min) or many failed attempts on the same exercise
- warning: if HINT USAGE shows 1 or more students with 3+ hints, generate exactly one warning-severity alert referencing that count and the students' names
- warning: if RECENT AI FEEDBACK shows the same concept (e.g. loop termination, type conversion) mentioned across multiple feedback entries, generate one warning-severity alert naming that concept and suggesting the tutor address it with the class
- info: a positive trend worth noting
- studentIds must contain the numeric [id:] values from the CLASS SNAPSHOT above for every student named or referenced in the alert — never leave it empty when the alert concerns specific students; leave it empty only for class-wide alerts with no individual student
- Only alert on what the data actually shows — don't invent numbers or names
- If nothing warrants an alert, return []`

    let alerts = []
    try {
      alerts = await chatJson(prompt, 'You are a precise classroom monitoring assistant. Output valid JSON only.')
    } catch (e) {
      console.error('Bad AI alerts JSON:', e.raw)
    }

    res.json({ alerts, generatedAt: new Date() })
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

router.get('/my-feedback-summary', auth(['STUDENT']), async (req, res) => {
  try {
    const student = await prisma.student.findUnique({
      where: { userId: req.user.userId }
    })
    if (!student) return res.status(404).json({ error: 'Student profile not found' })

    const submissions = await prisma.submission.findMany({
      where: { studentId: student.id, feedback: { not: null } },
      include: { exercise: { include: { course: true } } },
      orderBy: { submittedAt: 'desc' }
    })

    if (submissions.length === 0) {
      return res.json({ alerts: [], generatedAt: new Date() })
    }

    const cached = feedbackSummaryCache.get(student.id)
    if (cached && cached.submissionCount === submissions.length) {
      return res.json({ alerts: cached.alerts, generatedAt: cached.generatedAt, cached: true })
    }

    const dataContext = submissions.map(s =>
      `- Session ${s.exercise.course.sessionNumber} (${s.exercise.course.courseName}) — "${s.exercise.title}" (${s.exercise.difficulty}): score=${s.score ?? 'ungraded'}%, attempts=${s.attemptCount}, feedback="${s.feedback}"`
    ).join('\n')

    const prompt = `You are reviewing a student's exercise feedback history across lab sessions.

STUDENT SUBMISSION HISTORY:
${dataContext}

TASK: Identify recurring strengths and weaknesses across these submissions. Return ONLY a JSON array, no markdown, no extra text. Each item:
{"severity":"strength"|"weakness"|"tip","title":string,"message":string,"sessionNumbers":[number]}

Rules:
- "message" must reference the specific lab session(s) where the pattern showed up (e.g. "seen in Session 3 and Session 5")
- Base everything ONLY on the feedback text and scores given — don't invent topics not mentioned
- Return up to 4 items total, ordered most important first
- If there's not enough data for a category, omit it`

    let alerts = []
    try {
      alerts = await chatJson(prompt, 'You are a precise, encouraging academic feedback synthesizer. Output valid JSON only.')
    } catch (e) {
      console.error('Bad AI feedback-summary JSON:', e.raw)
    }

    const generatedAt = new Date()
    feedbackSummaryCache.set(student.id, { alerts, generatedAt, submissionCount: submissions.length })

    res.json({ alerts, generatedAt })
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

module.exports = router