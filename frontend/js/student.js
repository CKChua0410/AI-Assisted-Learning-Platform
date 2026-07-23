let currentExerciseId = null
const exerciseStartTimes = {}
let trackedLabSessionStatus = null

// ============================================================ STUDENT NAV ============================================================
function showStudentView(view, btn) {
  console.log('showStudentView called:', view)

  if (view !== 'lab') {
    stopPolling('studentActivity')
    stopPolling('labExercises')
    stopPolling('labSessionStatus')
  }

  document.querySelectorAll('#page-student .nav-item').forEach(b => b.classList.remove('active'))
  if (btn) btn.classList.add('active')

  const views = ['sv-dashboard', 'sv-lab-sessions', 'sv-lab', 'sv-feedback']
  views.forEach(id => {
    const el = document.getElementById(id)
    if (el) el.classList.add('hidden')
    else console.warn('Missing element:', id)
  })

  const map = {
    dashboard: 'sv-dashboard',
    'lab-sessions': 'sv-lab-sessions',
    lab: 'sv-lab',
    feedback: 'sv-feedback'
  }

  const target = document.getElementById(map[view])
  if (target) target.classList.remove('hidden')
  else { console.error('Target view not found:', map[view]); return }

  const navItems = document.querySelectorAll('#page-student .nav-item')
  if (view === 'lab' || view === 'lab-sessions') navItems[1]?.classList.add('active')

  if (view === 'dashboard')     loadStudentDashboard()
  if (view === 'lab-sessions') {renderSessionList('s-session-list', 'student') 
                                loadLabSessionStats()}
  if (view === 'feedback')      loadStudentPerformance()
}

// ============================================================ STUDENT DASHBOARD ============================================================
async function loadStudentDashboard() {
  try {
    const [data, courses] = await Promise.all([
      apiCall('/analytics/my'),
      apiCall('/courses')
    ])

    renderPerformanceAnalysis(data)

    const statCards = document.querySelectorAll('#sv-dashboard .stat-grid .stat-card')
    statCards[0].querySelector('.stat-value').textContent = `${Math.round(data.overview.avgScore)}%`
    statCards[1].querySelector('.stat-value').textContent = `${data.overview.completedExercises}`
    statCards[2].querySelector('.stat-value').textContent = `${data.overview.totalHintsUsed}`
    statCards[3].querySelector('.stat-value').textContent =
      `${courses.filter(c => c.status === 'DONE').length}`

    const tbody = document.querySelector('#sv-dashboard table tbody')
    tbody.innerHTML = data.exerciseBreakdown && data.exerciseBreakdown.length > 0
      ? data.exerciseBreakdown.map(e => `
          <tr style="border-bottom:1px solid var(--border);">
            <td style="padding:12px 0;font-weight:500;">${e.exerciseTitle}</td>
            <td><span class="badge badge-blue">${e.difficulty || 'Coding'}</span></td>
            <td style="padding:12px 0;color:${e.score >= 70 ? 'var(--green)' : 'var(--amber)'};font-weight:600;">
              ${e.score !== null && e.score !== undefined ? Math.round(e.score) + '%' : '—'}
            </td>
            <td><span class="badge ${e.status === 'GRADED' ? 'badge-green' : 'badge-amber'}">
              ${e.status === 'GRADED' ? 'Completed' : 'In Progress'}
            </span></td>
            <td style="padding:12px 0;">
              ${e.feedback
                ? `<span style="color:var(--teal);cursor:pointer;"
                    onclick="viewFeedback(${e.exerciseId})">View</span>`
                : '—'}
            </td>
          </tr>`).join('')
      : `<tr><td colspan="5" style="padding:20px;text-align:center;color:var(--slate);">
           No submissions yet.
         </td></tr>`
    
    await loadAiFeedbackSummary()

  } catch (err) {
    console.error('Failed to load dashboard:', err)
  }
}

function renderPerformanceAnalysis(data) {
  const strengthsEl  = document.getElementById('dashboard-strengths-list')
  const weaknessesEl = document.getElementById('dashboard-weaknesses-list')
  if (!strengthsEl || !weaknessesEl) return

  const topStrengths  = [...data.strengths].sort((a, b) => b.score - a.score).slice(0, 2)
  const topWeaknesses = [...data.weaknesses].sort((a, b) => a.score - b.score).slice(0, 2)

  strengthsEl.innerHTML = topStrengths.length > 0
    ? topStrengths.map(s => performanceBarHtml(s.title, s.score, 'var(--green)')).join('')
    : '<div style="font-size:12px;color:var(--slate);">Complete more exercises to see strengths.</div>'

  weaknessesEl.innerHTML = topWeaknesses.length > 0
    ? topWeaknesses.map(w => performanceBarHtml(w.title, w.score, w.score < 40 ? 'var(--red)' : 'var(--amber)')).join('')
    : '<div style="font-size:12px;color:var(--slate);">No weak areas detected yet.</div>'
}

function performanceBarHtml(title, score, color) {
  return `
    <div>
      <div style="display:flex;justify-content:space-between;font-size:13px;margin-bottom:4px;">
        <span>${title}</span><span style="color:${color};font-weight:600;">${score}%</span>
      </div>
      <div class="progress-wrap">
        <div class="progress-bar" style="width:${score}%;background:${color};"></div>
      </div>
    </div>`
}

// ============================================================ SESSION LIST ============================================================
async function renderSessionList(containerId, role) {
  const container = document.getElementById(containerId)
  container.innerHTML = '<div style="padding:20px;text-align:center;color:var(--slate);">Loading sessions...</div>'

  try {
    const courses = await apiCall('/courses')
    if (!courses.length) {
      container.innerHTML = '<div style="padding:20px;text-align:center;color:var(--slate);">No sessions found.</div>'
      return
    }

    container.innerHTML = courses.map(s => {
      const isLive     = s.status === 'LIVE'
      const isUpcoming = s.status === 'UPCOMING'

      // Tutors can enter any session (to prep exercises ahead of time);
      // students can only enter LIVE or DONE sessions
      const clickable = role === 'tutor' || !isUpcoming

      const clickFn = role === 'tutor'
        ? `goToSession5Exercises(${s.id})`
        : (isLive || s.status === 'DONE' ? `loadStudentLab(${s.id})` : '')

      return `
        <div class="session-row ${isLive ? 'session-live' : ''} ${isUpcoming ? 'session-upcoming' : ''}"
          ${clickable && clickFn ? `onclick="${clickFn}"` : ''}
          style="${!clickable ? 'pointer-events:none;opacity:0.6;' : 'cursor:pointer;'}">
          <div class="session-num"
            style="background:${isLive ? '#ccfbf1' : isUpcoming ? '#f1f5f9' : '#f0fdf4'};
                   color:${isLive ? '#0d9488' : isUpcoming ? '#94a3b8' : '#16a34a'};">
            ${s.sessionNumber}
          </div>
          <div style="flex:1;min-width:0;">
            <div style="display:flex;align-items:center;gap:8px;margin-bottom:3px;">
              <span style="font-size:13px;font-weight:600;color:var(--navy);">${s.courseName}</span>
              ${sessionStatusBadge(s.status)}
            </div>
            <div style="font-size:12px;color:var(--slate);">
              ${s.sessionDate ? new Date(s.sessionDate).toDateString() : 'TBD'}
              · ${s.durationMins} min
              · ${s.topics || 'No topics set'}
            </div>
          </div>
          <div style="text-align:right;flex-shrink:0;">
            ${isLive ? `<div style="font-size:11px;color:var(--teal);font-weight:600;">Live Now</div>` : ''}
            ${clickable
              ? `<svg width="14" height="14" fill="none" stroke="var(--slate)" stroke-width="2" viewBox="0 0 24 24">
                   <polyline points="9 18 15 12 9 6"/></svg>`
              : ''}
          </div>
        </div>`
    }).join('')
  } catch (err) {
    container.innerHTML = `<div style="padding:20px;text-align:center;color:var(--red);">
      Failed to load: ${err.message}
    </div>`
  }
}

async function loadLabSessionStats() {
  try {
    const courses = await apiCall('/courses')
    const completed = courses.filter(c => c.status === 'DONE').length
    const total = courses.length

    const data = await apiCall('/analytics/my')

    let enrolledCount = 0
    if (courses.length > 0) {
      const courseCode = courses[0].courseCode
      const stats = await apiCall(`/courses/code/${courseCode}/summary`)
      enrolledCount = stats.enrolledCount
    }

    const statCards = document.querySelectorAll('#sv-lab-sessions .stat-grid .stat-card')
    statCards[0].querySelector('.stat-value').textContent = `${completed}/${total}`
    statCards[1].querySelector('.stat-value').textContent = `${enrolledCount}`   // FIXED
    statCards[2].querySelector('.stat-value').textContent = `${Math.round(data.overview.avgScore)}%`
  } catch (err) {
    console.error('Failed to load lab session stats:', err)
  }
}

async function loadAiFeedbackSummary() {
  const container = document.getElementById('ai-feedback-summary')
  if (!container) return
  try {
    const { alerts } = await apiCall('/ai/my-feedback-summary')
    container.innerHTML = alerts.length > 0
      ? alerts.map(a => {
          const cls = a.severity === 'weakness' ? 'alert-amber' : a.severity === 'strength' ? 'alert-green' : 'alert-blue'
          const label = a.severity === 'weakness' ? '#92400e' : a.severity === 'strength' ? '#166534' : '#1d4ed8'
          const text = a.severity === 'weakness' ? '#78350f' : a.severity === 'strength' ? '#15803d' : '#1e40af'
          const icon = a.severity === 'weakness' ? '⚠' : a.severity === 'strength' ? '✓' : '💡'
          return `
            <div class="alert ${cls}" style="margin-bottom:10px;">
              <div style="font-size:12px;font-weight:600;color:${label};margin-bottom:4px;">${icon} ${a.title}</div>
              <div style="font-size:13px;color:${text};">${a.message}</div>
            </div>`
        }).join('')
      : '<div style="text-align:center;color:var(--slate);font-size:13px;padding:12px 0;">Complete some exercises to see AI feedback.</div>'
  } catch (err) {
    console.error('Failed to load AI feedback summary:', err)
    container.innerHTML = '<div style="text-align:center;color:var(--red);font-size:13px;">Failed to load feedback.</div>'
  }
}

// ============================================================ STUDENT LAB ============================================================
async function loadStudentLab(courseId) {
  currentCourseId = courseId
  showStudentView('lab', document.querySelector('#page-student .nav-item:nth-child(2)'))

    try {
      // GET /api/exercises/course/:courseId
      const exercises = await apiCall(`/exercises/course/${courseId}`)
      const course = await apiCall(`/courses/${courseId}`)   
      trackedLabSessionStatus = course.status

      loadLabSessionHeader(course)          
      updateSessionProgressUI(course)   
      updateLabStatusBadge(course)    
      await loadYourProgress(exercises)     
      await loadClassProgress(courseId, exercises)

      // PATCH /api/progress/checkin — one-time check-in for this session
      await apiCall('/progress/checkin', 'PATCH', { courseId }).catch(err =>
        console.warn('Check-in failed:', err.message))

      // PATCH /api/progress/activity — update last active timestamp
      await apiCall('/progress/activity', 'PATCH', { courseId })

      startPolling('studentActivity', () => {
      apiCall('/progress/activity', 'PATCH', { courseId }).catch(err =>
        console.warn('Activity ping failed:', err.message))
    }, 60000)

    const tabBar = document.querySelector('#sv-lab .tab-bar')
    tabBar.innerHTML = exercises.map((ex, i) => `
      <button class="tab ${i === 0 ? 'active' : ''}"
        onclick="loadExercise(${ex.id}, this)"
        ${ex.status === 'LOCKED' ? 'disabled style="opacity:0.5;cursor:not-allowed;"' : ''}>
        Exercise ${i + 1} ${ex.status === 'LOCKED' ? '🔒' : ''}
      </button>`).join('')

    if (exercises.length > 0) {
      loadExercise(exercises[0].id, tabBar.firstElementChild)
    }

    startPolling('labExercises', async () => {
      try {
        const freshExercises = await apiCall(`/exercises/course/${courseId}`)
        renderLabTabs(freshExercises)
      } catch (err) {
        console.warn('Lab refresh failed:', err.message)
      }
    }, 15000)

    startPolling('labSessionStatus', async () => {
      try {
        const freshCourse = await apiCall(`/courses/${courseId}`)
        if (trackedLabSessionStatus === 'LIVE' && freshCourse.status === 'DONE') {
          showToast('⏱ This lab session has ended. Your work has been saved.', 'warning')
          stopPolling('studentActivity')
          stopPolling('labExercises')
          stopPolling('labSessionStatus')
        }
        trackedLabSessionStatus = freshCourse.status
        updateLabStatusBadge(freshCourse)   
      } catch (err) {
        console.warn('Session status check failed:', err.message)
      }
    }, 20000)

  } catch (err) {
    console.error('Failed to load lab:', err)
  }
}

function renderLabTabs(exercises) {
  const tabBar = document.querySelector('#sv-lab .tab-bar')
  const activeTabIndex = [...tabBar.children].findIndex(t => t.classList.contains('active'))

  tabBar.innerHTML = exercises.map((ex, i) => `
    <button class="tab ${i === (activeTabIndex === -1 ? 0 : activeTabIndex) ? 'active' : ''}"
      onclick="loadExercise(${ex.id}, this)"
      ${ex.status === 'LOCKED' ? 'disabled style="opacity:0.5;cursor:not-allowed;"' : ''}>
      Exercise ${i + 1} ${ex.status === 'LOCKED' ? '🔒' : ''}
    </button>`).join('')
}

function updateLabStatusBadge(course) {
  const badge = document.getElementById('sv-lab-status-badge')
  if (!badge) return

  if (course.status === 'LIVE') {
    badge.innerHTML = `<span class="pulse-dot" style="background:white;width:6px;height:6px;"></span>LIVE`
    badge.style.background = ''
  } else if (course.status === 'DONE') {
    badge.innerHTML = `COMPLETED`
    badge.style.background = 'var(--green)'
  } else if (course.status === 'UPCOMING') {
    badge.innerHTML = `UPCOMING`
    badge.style.background = 'var(--slate)'
  }
}

async function loadExercise(exerciseId, btn) {
  currentExerciseId = exerciseId
  try {
    // GET /api/exercises/:id
    const exercise = await apiCall(`/exercises/${exerciseId}`)
    // GET /api/hints/:exerciseId
    const hintsData = await apiCall(`/hints/${exerciseId}`)

    exerciseStartTimes[exerciseId] = Date.now()

    document.querySelectorAll('#sv-lab .tab').forEach(t => t.classList.remove('active'))
    if (btn) btn.classList.add('active')

    // Reset exercise container to known ID
    const container = document.getElementById(`ex-${exerciseId}`) ||
                      (() => {
                        const el = document.querySelector('#sv-lab [id^="ex-"], #sv-lab #ex1')
                        if (el) el.id = `ex-${exerciseId}`
                        return el
                      })()

    if (!container) { console.error('Exercise container not found'); return }

    if (exercise.exerciseType === 'MCQ' || exercise.exerciseType === 'QUIZ') {
      await loadMCQExercise(exercise, container, hintsData, trackedLabSessionStatus)
    } else {
      let previousSubmission = null
      try {
        const mySubmissions = await apiCall('/submissions/my')
        previousSubmission = mySubmissions.find(s => s.exerciseId === exerciseId) || null
      } catch (err) {
        console.warn('Could not load previous submission:', err.message)
      }
      loadCodingExercise(exercise, container, hintsData, previousSubmission, trackedLabSessionStatus)
    }

    // Update hint badge and box
    document.getElementById('hint-badge').textContent =
      `${hintsData.hintsUsed} hint${hintsData.hintsUsed !== 1 ? 's' : ''} used`

    if (hintsData.hints.length > 0) {
      const lastHint = hintsData.hints[hintsData.hints.length - 1]
      document.getElementById('hint-box').innerHTML =
        `<strong>Hint ${lastHint.hintNumber}:</strong> ${lastHint.hintText}`
    } else {
      document.getElementById('hint-box').innerHTML =
        'No hints used yet. Click "Get Hint" when you need help.'
    }
  } catch (err) {
    console.error('Failed to load exercise:', err)
  }
}

function loadCodingExercise(exercise, container, hintsData, previousSubmission, courseStatus) {
  const hasPrevious = !!previousSubmission
  const codeToShow = hasPrevious
    ? previousSubmission.submissionText
    : (exercise.starterCode || '# Write your solution here')
  const isSessionDone = courseStatus === 'DONE'

  container.innerHTML = `
    <div style="display:flex;align-items:start;justify-content:space-between;margin-bottom:12px;">
      <div>
        <div style="font-size:15px;font-weight:600;margin-bottom:4px;">${exercise.title}</div>
        <div style="font-size:13px;color:var(--slate);">${exercise.description}</div>
      </div>
      <div style="display:flex;gap:6px;align-items:center;flex-shrink:0;">
        <span class="badge badge-${
          exercise.difficulty === 'Easy' ? 'green' :
          exercise.difficulty === 'Medium' ? 'amber' : 'red'
        }">${exercise.difficulty}</span>
        ${exStatusBadge(exercise.status)}
      </div>
    </div>

    <div class="code-editor" id="code-editor-${exercise.id}"
      contenteditable="${!isSessionDone}"
      style="outline:none;min-height:160px;margin-bottom:12px;"
    >${escHtml(codeToShow)}</div>

    ${hasPrevious ? `
    <div class="alert ${previousSubmission.score >= 70 ? 'alert-green' : 'alert-amber'}" style="margin-bottom:12px;">
      <div style="font-size:13px;font-weight:600;">
        Previous attempt · ${previousSubmission.status === 'GRADED' ? `Score: ${previousSubmission.score}%` : 'Submitted, awaiting grading'}
        · Attempt ${previousSubmission.attemptCount}
      </div>
      ${previousSubmission.feedback ? `<div style="font-size:12px;margin-top:4px;">${escHtml(previousSubmission.feedback)}</div>` : ''}
    </div>` : ''}

    <div style="display:flex;gap:8px;margin-top:12px;">
      ${isSessionDone
        ? (previousSubmission?.feedback
            ? `<button class="btn btn-primary btn-sm" onclick="viewFeedback(${exercise.id})">📄 View Feedback</button>`
            : hasPrevious
              ? `<button class="btn btn-secondary btn-sm" disabled>No feedback available yet</button>`
              : `<button class="btn btn-secondary btn-sm" disabled>Session ended · Not submitted</button>`)
        : `<button class="btn btn-primary btn-sm" onclick="submitCodingAnswer(${exercise.id})">
            ▶ ${hasPrevious ? 'Resubmit' : 'Submit'}
          </button>`
      }
      <button class="btn btn-secondary btn-sm" onclick="getHint(${exercise.id})"
        ${isSessionDone || hintsData.hintsRemaining === 0 ? 'disabled' : ''}>
        💡 ${hintsData.hintsRemaining === 0 ? 'No hints remaining' : 'Get Hint'}
      </button>
    </div>
    <div id="submit-output-${exercise.id}" class="hidden"
      style="margin-top:12px;background:#0f172a;border-radius:8px;padding:12px;
             font-family:'DM Mono',monospace;font-size:12px;color:#86efac;"></div>`
}

async function loadMCQExercise(exercise, container, hintsData, courseStatus) {
  try {
    const questions = await apiCall(`/mcq/questions/${exercise.id}`)

    let previousAnswersByQuestion = {}
    let previousSubmission = null
    try {
      const previousAnswers = await apiCall(`/mcq/answers/${exercise.id}`)
      previousAnswers.forEach(a => { previousAnswersByQuestion[a.questionId] = a.optionId })

      const mySubmissions = await apiCall('/submissions/my')
      previousSubmission = mySubmissions.find(s => s.exerciseId === exercise.id) || null
    } catch (err) {
      console.warn('Could not load previous MCQ answers:', err.message)
    }

    const hasPrevious = Object.keys(previousAnswersByQuestion).length > 0
    const isSessionDone = courseStatus === 'DONE'

    container.innerHTML = `
      <div style="display:flex;align-items:start;justify-content:space-between;margin-bottom:16px;">
        <div>
          <div style="font-size:15px;font-weight:600;margin-bottom:4px;">${exercise.title}</div>
          <div style="font-size:13px;color:var(--slate);">${exercise.description}</div>
        </div>
        <span class="badge badge-teal">MCQ</span>
      </div>
      ${hasPrevious && previousSubmission ? `
      <div class="alert ${previousSubmission.score >= 70 ? 'alert-green' : 'alert-amber'}" style="margin-bottom:16px;">
        <div style="font-size:13px;font-weight:600;">
          Previous attempt · Score: ${previousSubmission.score}% · Attempt ${previousSubmission.attemptCount}
        </div>
      </div>` : ''}
      <div id="mcq-questions-${exercise.id}">
        ${questions.map((q, qi) => `
          <div style="margin-bottom:20px;">
            <div style="font-size:13px;font-weight:600;margin-bottom:10px;">${qi + 1}. ${escHtml(q.questionText)}</div>
            <div style="display:flex;flex-direction:column;gap:8px;">
              ${q.options.map(opt => `
                <label style="display:flex;align-items:center;gap:10px;padding:10px 14px;
                  border:1.5px solid var(--border);border-radius:8px;cursor:pointer;font-size:13px;"
                  onmouseover="this.style.borderColor='var(--teal)'"
                  onmouseout="this.style.borderColor='var(--border)'">
                  <input type="radio" name="q-${q.id}" value="${opt.id}"
                    ${previousAnswersByQuestion[q.id] === opt.id ? 'checked' : ''}
                    style="accent-color:var(--teal);"/>
                  ${escHtml(opt.optionText)}
                </label>`).join('')}
            </div>
          </div>`).join('')}
      </div>
      ${isSessionDone ? `
      <div class="alert alert-amber" style="margin-bottom:12px;">
        <div style="font-size:13px;font-weight:600;">⏱ This lab session has ended. Submissions are closed.</div>
      </div>` : ''}
      ${isSessionDone
        ? (hasPrevious
            ? `<button class="btn btn-secondary btn-sm" disabled>Session ended · Answers locked</button>`
            : `<button class="btn btn-secondary btn-sm" disabled>Session ended · Not submitted</button>`)
        : `<button class="btn btn-primary" onclick="submitMCQAnswers(${exercise.id})">
            ${hasPrevious ? 'Resubmit Answers' : 'Submit Answers'}
          </button>`
      }
      <div id="mcq-result-${exercise.id}" class="hidden" style="margin-top:12px;"></div>`
  } catch (err) {
    container.innerHTML = `<div style="color:var(--red);">Failed to load questions: ${err.message}</div>`
  }
}

function loadLabSessionHeader(course) {
  const titleEl = document.getElementById('sv-lab-title')
  if (titleEl) {
    titleEl.textContent = `${course.courseName} — Session ${course.sessionNumber}${course.topics ? ' — ' + course.topics : ''}`
  }
  const subtitleEl = document.getElementById('sv-lab-subtitle')
  if (subtitleEl) {
    const lecturerName = course.lecturer?.user?.name || 'TBD'
    subtitleEl.textContent = `Instructor: ${lecturerName} · Duration: ${course.durationMins} min`
  }
}

function updateSessionProgressUI(course) {
  const elapsedMins = course.status === 'LIVE' && course.liveStartedAt
    ? Math.max(0, Math.round((Date.now() - new Date(course.liveStartedAt).getTime()) / 60000))
    : 0
  const pct = course.durationMins > 0
    ? Math.min(100, Math.round((elapsedMins / course.durationMins) * 100))
    : 0

  const elapsedEl = document.getElementById('sv-lab-elapsed')
  if (elapsedEl) elapsedEl.textContent = `${elapsedMins} / ${course.durationMins} minutes elapsed`

  const barEl = document.getElementById('sv-lab-progressbar')
  if (barEl) barEl.style.width = `${pct}%`
}

async function loadYourProgress(exercises) {
  const container = document.getElementById('sv-lab-your-progress')
  if (!container) return
  try {
    const mySubmissions = await apiCall('/submissions/my')
    container.innerHTML = exercises.map((ex, i) => {
      const sub = mySubmissions.find(s => s.exerciseId === ex.id)
      let statusText, bg, border, color
      if (ex.status === 'LOCKED') {
        statusText = 'Locked 🔒'; bg = 'var(--surface)'; border = 'var(--border)'; color = 'var(--slate)'
      } else if (sub && sub.score !== null) {
        statusText = `${sub.score}% ✓`; bg = 'var(--green-pale)'; border = '#bbf7d0'; color = 'var(--green)'
      } else if (sub) {
        statusText = 'In Progress'; bg = 'var(--amber-pale)'; border = '#fcd34d'; color = 'var(--amber)'
      } else {
        statusText = 'Not started'; bg = 'var(--surface)'; border = 'var(--border)'; color = 'var(--slate)'
      }
      return `
        <div style="display:flex;align-items:center;justify-content:space-between;padding:10px;background:${bg};border-radius:8px;border:1px solid ${border};">
          <span style="font-size:13px;font-weight:500;">Exercise ${i + 1}</span>
          <span style="font-size:13px;font-weight:700;color:${color};">${statusText}</span>
        </div>`
    }).join('')
  } catch (err) {
    console.error('Failed to load your progress:', err)
    container.innerHTML = '<div style="color:var(--red);font-size:13px;">Failed to load.</div>'
  }
}

async function loadClassProgress(courseId, exercises) {
  const container = document.getElementById('sv-lab-class-progress')
  if (!container) return
  try {
    const data = await apiCall(`/analytics/course/${courseId}/completion`)
    container.innerHTML = exercises.map((ex, i) => {
      const stat = data.exerciseStats.find(e => e.exerciseId === ex.id)
      const completed = stat?.completedCount || 0
      const pct = data.totalStudents > 0 ? Math.round((completed / data.totalStudents) * 100) : 0
      return `
        <div>
          <div style="display:flex;justify-content:space-between;font-size:12px;color:#94a3b8;margin-bottom:4px;">
            <span>Exercise ${i + 1}</span><span>${completed}/${data.totalStudents}</span>
          </div>
          <div class="progress-wrap" style="background:#334155;">
            <div class="progress-bar" style="width:${pct}%;background:var(--teal);"></div>
          </div>
        </div>`
    }).join('')
  } catch (err) {
    console.error('Failed to load class progress:', err)
    container.innerHTML = '<div style="color:#f87171;font-size:12px;">Failed to load.</div>'
  }
}

// ============================================================ SUBMISSIONS ============================================================
async function submitCodingAnswer(exerciseId) {
  const codeInput = document.getElementById(`code-editor-${exerciseId}`)
  const output    = document.getElementById(`submit-output-${exerciseId}`)

  if (!codeInput) return
  const submissionText = codeInput.innerText.trim()

  if (!submissionText || submissionText === '# Write your solution here') {
    output.classList.remove('hidden')
    output.style.color = '#f87171'
    output.textContent = '✗ Please write your solution before submitting.'
    return
  }

  output.classList.remove('hidden')
  output.style.color = '#94a3b8'
  output.textContent = 'Submitting...'

  const startTime = exerciseStartTimes[exerciseId]
  const timeSpentMins = startTime
    ? Math.max(1, Math.round((Date.now() - startTime) / 60000))
    : null

  try {
    // POST /api/submissions
    const submission = await apiCall('/submissions', 'POST', {
      exerciseId,
      submissionText,
      timeSpentMins
    })

    output.style.color = '#86efac'
    output.textContent = '✓ Submission received! Your tutor will review and grade it.'

    // Request AI feedback automatically
    // POST /api/ai/feedback
    try {
      const feedbackResult = await apiCall('/ai/feedback', 'POST', {
        submissionId: submission.id
      })
      output.innerHTML = `
        <div style="color:#86efac;margin-bottom:8px;">✓ Submission received!</div>
        <div style="color:#fde68a;font-size:12px;margin-top:8px;">
          <strong>AI Feedback:</strong> ${feedbackResult.feedback}
        </div>`
    } catch (feedbackErr) {
      // Feedback generation failed but submission succeeded — that's ok
      console.warn('AI feedback failed:', feedbackErr.message)
    }
  } catch (err) {
    output.style.color = '#f87171'
    output.textContent = '✗ Failed to submit: ' + err.message
  }
}

async function submitMCQAnswers(exerciseId) {
  try {
    // GET /api/mcq/questions/:exerciseId to get question IDs
    const questions = await apiCall(`/mcq/questions/${exerciseId}`)
    const answers = questions.map(q => {
      const selected = document.querySelector(`input[name="q-${q.id}"]:checked`)
      return selected ? { questionId: q.id, optionId: parseInt(selected.value) } : null
    }).filter(Boolean)

    if (answers.length < questions.length) {
      alert('Please answer all questions before submitting.')
      return
    }

    // POST /api/mcq/submit
    const result = await apiCall('/mcq/submit', 'POST', { exerciseId, answers })
    const resultDiv = document.getElementById(`mcq-result-${exerciseId}`)
    resultDiv.classList.remove('hidden')
    resultDiv.innerHTML = `
      <div class="alert ${result.score >= 70 ? 'alert-green' : 'alert-amber'}">
        <div style="font-size:14px;font-weight:700;">Score: ${result.score}%</div>
        <div style="font-size:13px;margin-top:4px;">
          ${result.correctCount} of ${result.totalQuestions} correct
        </div>
      </div>`
  } catch (err) {
    alert('Failed to submit: ' + err.message)
  }
}

// ============================================================ HINTS ============================================================
async function getHint(exerciseId) {
  try {
    // POST /api/hints
    const hint = await apiCall('/hints', 'POST', { exerciseId })

    document.getElementById('hint-badge').textContent =
      `${hint.hintNumber} hint${hint.hintNumber !== 1 ? 's' : ''} used`
    document.getElementById('hint-box').innerHTML =
      `<strong>Hint ${hint.hintNumber}:</strong> ${hint.hintText}`

    if (hint.hintsRemaining === 0) {
      const hintBtn = document.querySelector(`button[onclick="getHint(${exerciseId})"]`)
      if (hintBtn) {
        hintBtn.disabled = true
        hintBtn.textContent = 'No hints remaining'
      }
    }
  } catch (err) {
    // Backend returns 400 with specific message when max hints reached
    alert(err.message)
  }
}

function requestHint() {
  if (currentExerciseId) getHint(currentExerciseId)
}

// ============================================================ HELP REQUEST ============================================================
async function requestHelp() {
  if (!currentCourseId) return
  try {
    // PATCH /api/progress/help
    await apiCall('/progress/help', 'PATCH', { courseId: currentCourseId })
    alert('✓ Help request sent to your lecturer. They have been notified.')
  } catch (err) {
    alert('Failed to send help request: ' + err.message)
  }
}

// ============================================================ AI FEEDBACK VIEWER ============================================================
async function viewFeedback(exerciseId) {
  try {
    // GET /api/submissions/my to find the submission for this exercise
    const submissions = await apiCall('/submissions/my')
    const submission  = submissions.find(s => s.exerciseId === exerciseId)

    if (!submission) { alert('No submission found for this exercise.'); return }

    if (submission.feedback) {
      alert(`Feedback:\n\n${submission.feedback}`)
      return
    }

    // Generate feedback if not yet available
    // POST /api/ai/feedback
    const result = await apiCall('/ai/feedback', 'POST', {
      submissionId: submission.id
    })
    alert(`AI Feedback:\n\n${result.feedback}`)
  } catch (err) {
    alert('Failed to load feedback: ' + err.message)
  }
}

// ============================================================ STUDENT PERFORMANCE ============================================================
async function loadStudentPerformance() {
  try {
    // GET /api/analytics/my
    const data = await apiCall('/analytics/my')

    // Topic mastery from exerciseBreakdown
    const masteryContainer = document.querySelector('#sv-feedback .card:first-child .card-title')
      ?.nextElementSibling
    if (masteryContainer) {
      try {
        const { sessions } = await apiCall('/analytics/my/sessions')
        masteryContainer.innerHTML = sessions.length > 0
          ? sessions.map(s => {
              const score = s.avgScore
              const color = score === null ? 'var(--slate)' :
                score >= 80 ? 'var(--green)' :
                score >= 60 ? 'var(--teal)'  :
                score >= 40 ? 'var(--amber)' : 'var(--red)'
              return `
                <div>
                  <div style="display:flex;justify-content:space-between;font-size:13px;margin-bottom:5px;">
                    <span>Session ${s.sessionNumber} — ${s.courseName}</span>
                    <span style="font-weight:600;color:${color};">${score !== null ? score + '%' : 'Not graded'}</span>
                  </div>
                  <div class="progress-wrap">
                    <div class="progress-bar" style="width:${score || 0}%;background:${color};"></div>
                  </div>
                </div>`
            }).join('')
          : '<p style="color:var(--slate);font-size:13px;">No submissions yet.</p>'
      } catch (err) {
        console.error('Failed to load session mastery:', err)
        masteryContainer.innerHTML = '<p style="color:var(--red);font-size:13px;">Failed to load.</p>'
      }
    }

    // AI suggestions from feedback synthesis
    const suggestionsContainer = document.querySelector('#sv-feedback .card:last-child .card-title')
      ?.nextElementSibling
    if (suggestionsContainer) {
      try {
        const { alerts } = await apiCall('/ai/my-feedback-summary')
        suggestionsContainer.innerHTML = alerts.length > 0
          ? alerts.map(a => {
              const cls = a.severity === 'weakness' ? 'alert-red' : a.severity === 'strength' ? 'alert-green' : 'alert-blue'
              const label = a.severity === 'weakness' ? 'var(--red)' : a.severity === 'strength' ? '#166534' : '#1d4ed8'
              const text = a.severity === 'weakness' ? '#991b1b' : a.severity === 'strength' ? '#15803d' : '#1e40af'
              const tag = a.severity === 'weakness' ? 'HIGH PRIORITY' : a.severity === 'strength' ? 'STRENGTH' : 'TIP'
              return `
                <div class="alert ${cls}">
                  <div style="font-size:12px;font-weight:700;color:${label};margin-bottom:4px;">${tag}</div>
                  <div style="font-size:13px;color:${text};">${a.message}</div>
                </div>`
            }).join('')
          : '<p style="color:var(--slate);font-size:13px;">Complete some exercises to see AI suggestions.</p>'
      } catch (err) {
        console.error('Failed to load AI suggestions:', err)
        suggestionsContainer.innerHTML = '<p style="color:var(--red);font-size:13px;">Failed to load suggestions.</p>'
      }
    }
  } catch (err) {                          // ← ADD THIS
    console.error('Failed to load performance:', err)
  }
}

// ============================================================ TAB / CODE HELPERS ============================================================
function switchTab(tabId, btn) {
  document.querySelectorAll('#sv-lab [id^="ex-"]').forEach(el => el.classList.add('hidden'))
  document.querySelectorAll('#sv-lab .tab').forEach(t => t.classList.remove('active'))
  const target = document.getElementById(tabId)
  if (target) target.classList.remove('hidden')
  if (btn) btn.classList.add('active')
}

function runCode() {
  const output = document.getElementById('run-output')
  if (output) output.classList.remove('hidden')
}

async function leaveSession() {
  stopPolling('studentActivity')   
  stopPolling('labExercises')
  stopPolling('labSessionStatus')
  if (!currentCourseId) return
  try {
    await apiCall('/progress/logout', 'PATCH', { courseId: currentCourseId })
  } catch (err) {
    console.warn('Logout ping failed:', err.message)
  }
}

window.addEventListener('beforeunload', () => {
  if (!currentCourseId) return
  const token = localStorage.getItem('token') // adjust to however you store the JWT
  navigator.sendBeacon(
    '/api/progress/logout',
    new Blob([JSON.stringify({ courseId: currentCourseId })], { type: 'application/json' })
  )
})