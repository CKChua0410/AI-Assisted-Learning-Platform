// ============================================================ TUTOR NAV ============================================================
function showTutorView(view, btn) {
  console.log('showTutorView called:', view)

  stopAllPolling()

  document.querySelectorAll('#page-tutor .nav-item').forEach(b => b.classList.remove('active'))
  if (btn) btn.classList.add('active')

  const views = [
    'tv-dashboard', 'tv-sessions', 'tv-session5-exercises',
    'tv-exercise-detail', 'tv-live',
    'tv-students', 'tv-teachingplan'
  ]
  views.forEach(id => {
    const el = document.getElementById(id)
    if (el) el.classList.add('hidden')
    else console.warn('Missing element:', id)
  })

  const map = {
    dashboard:            'tv-dashboard',
    sessions:             'tv-sessions',
    'session5-exercises': 'tv-session5-exercises',
    'exercise-detail':    'tv-exercise-detail',
    live:                 'tv-live',
    students:             'tv-students',
    teachingplan:         'tv-teachingplan'
  }

  const target = document.getElementById(map[view])
  if (target) target.classList.remove('hidden')
  else { console.error('Target view not found:', map[view]); return }

  const navItems = document.querySelectorAll('#page-tutor .nav-item')
  if (['sessions','session5-exercises','exercise-detail','live'].includes(view)) {
    navItems[1]?.classList.add('active')
  }

  if (view === 'dashboard')   loadTutorDashboard()
  if (view === 'sessions')    {renderSessionList('t-session-list', 'tutor') 
                              loadTutorSessionStats()}
  if (view === 'live')        startPolling('liveMonitor', loadLiveMonitor, 30000)
  if (view === 'students')    loadStudentAnalytics()
  if (view === 'teachingplan') loadTeachingPlanContext()
}

// ============================================================ TUTOR DASHBOARD ============================================================
async function loadTutorDashboard() {
  try {
    const dateEl = document.getElementById('t-currentTime')
    if (dateEl) {
      dateEl.textContent = new Date().toLocaleDateString('en-US', {
        weekday: 'long', year: 'numeric', month: 'long', day: 'numeric'
      })
    }

    await loadLabSessionCompletionOverview()

    const courses = await apiCall('/courses')
    const liveCourse = courses.find(c => c.status === 'LIVE') || courses.find(c => c.status === 'DONE')
    if (!liveCourse) {
      console.warn('No live course found')
      document.querySelector('#tv-dashboard .scroll-list').innerHTML =
        '<div style="padding:12px 0;text-align:center;color:var(--slate);font-size:13px;">No live session right now.</div>'
      document.getElementById('lab-session-completion-overview').innerHTML =
        '<div style="text-align:center;color:var(--slate);font-size:13px;padding:12px 0;">No live session right now.</div>'
      return
    }
    currentCourseId = liveCourse.id

    const monitor = await apiCall(`/progress/course/${liveCourse.id}`)

    const statCards = document.querySelectorAll('#tv-dashboard .stat-grid .stat-card')
    statCards[0].querySelector('.stat-value').textContent = monitor.summary.present
    statCards[0].querySelector('.stat-change').textContent = `of ${monitor.summary.total} enrolled`
    statCards[1].querySelector('.stat-value').textContent = `${monitor.summary.avgScore}%`
    statCards[2].querySelector('.stat-value').textContent = monitor.summary.struggling
    statCards[3].querySelector('.stat-value').textContent = monitor.summary.helpRequested

    const activityContainer = document.querySelector('#tv-dashboard .scroll-list')
    if (activityContainer && monitor.students.length > 0) {
      activityContainer.innerHTML = monitor.students.slice(0, 4).map(s => {
        const isOffline = s.status === 'OFFLINE'
        const isStruggling = s.status === 'STRUGGLING'
        const statusText = isOffline
          ? 'Offline'
          : isStruggling
            ? (s.idleMins !== null && s.idleMins >= 5
                ? `Struggling · ${s.idleMins} min idle`
                : `Struggling · Score: ${s.overallScore || 0}%`)
            : `On track · Score: ${s.overallScore || 0}%`
        const badgeText = isOffline ? 'OFFLINE' : isStruggling ? 'STRUGGLING' : 'ON TRACK'
        const badgeColor = isOffline ? 'slate' : isStruggling ? 'red' : 'teal'
        return `
          <div style="display:flex;align-items:center;justify-content:space-between;
            padding:10px 0;border-bottom:1px solid var(--border);">
            <div>
              <div style="font-size:13px;font-weight:500;">${s.name}</div>
              <div style="font-size:12px;color:${isStruggling ? 'var(--red)' : 'var(--slate)'};">
                ${statusText}
              </div>
            </div>
            <span class="badge badge-${badgeColor}">${badgeText}</span>
          </div>`
      }).join('')
    } else if (activityContainer) {
      activityContainer.innerHTML =
        '<div style="padding:12px 0;text-align:center;color:var(--slate);font-size:13px;">No student activity yet.</div>'
    }

    const helpRequestsContainer = document.querySelector('#tv-dashboard .help-requests-list')
    const helpStudents = monitor.students.filter(s => s.helpRequested)
    if (helpRequestsContainer) {
      helpRequestsContainer.innerHTML = helpStudents.length > 0
        ? helpStudents.map(s => `
            <div style="display:flex;align-items:center;justify-content:space-between;
              padding:10px 0;border-bottom:1px solid var(--border);">
              <div>
                <div style="font-size:13px;font-weight:500;">${s.name}</div>
                <div style="font-size:12px;color:var(--slate);">${s.studentNumber} · Seat ${s.seatNumber || 'N/A'}</div>
              </div>
              <button class="btn btn-primary btn-sm" onclick="goToLiveMonitor()">View</button>
            </div>`).join('')
        : '<div style="font-size:13px;color:var(--slate);padding:8px 0;">No pending help requests.</div>'
    }

    await loadAiAlerts(liveCourse.id)

  } catch (err) {
    console.error('Failed to load tutor dashboard:', err)
  }
}

async function loadLabSessionCompletionOverview() {
  const container = document.getElementById('lab-session-completion-overview')
  if (!container) return

  try {
    const { sessions } = await apiCall('/analytics/sessions-overview')

    container.innerHTML = sessions.length > 0
      ? sessions.map(s => {
          const pct = s.completionPct
          const color = pct >= 75 ? 'var(--green)' : pct >= 40 ? 'var(--amber)' : 'var(--slate)'
          const statusBadge = s.status === 'LIVE'
            ? '<span class="badge badge-teal" style="margin-left:8px;">LIVE</span>'
            : s.status === 'DONE'
              ? '<span class="badge badge-green" style="margin-left:8px;">DONE</span>'
              : '<span class="badge badge-slate" style="margin-left:8px;">UPCOMING</span>'
          return `
            <div>
              <div style="display:flex;justify-content:space-between;font-size:13px;margin-bottom:6px;">
                <span style="font-weight:500;">Session ${s.sessionNumber} — ${s.courseName}${statusBadge}</span>
                <span style="color:${color};font-weight:600;">${s.completedCount} / ${s.totalPossible} completed</span>
              </div>
              <div class="progress-wrap">
                <div class="progress-bar" style="width:${pct}%;background:${color};"></div>
              </div>
            </div>`
        }).join('')
      : '<div style="text-align:center;color:var(--slate);font-size:13px;padding:12px 0;">No sessions yet.</div>'
  } catch (err) {
    console.error('Failed to load lab session completion overview:', err)
    container.innerHTML = '<div style="text-align:center;color:var(--red);font-size:13px;">Failed to load data.</div>'
  }
}

async function loadAiAlerts(courseId, containerId = 'ai-alerts-list') {
  const container = document.getElementById(containerId) 
  if (!container) return
  try {
    const { alerts } = await apiCall(`/ai/alerts/${courseId}`)
    container.innerHTML = alerts.length > 0
      ? alerts.map(a => {
          const cls = a.severity === 'urgent' ? 'alert-red' : a.severity === 'warning' ? 'alert-amber' : 'alert-green'
          const label = a.severity === 'urgent' ? 'var(--red)' : a.severity === 'warning' ? '#92400e' : '#166534'
          const text = a.severity === 'urgent' ? '#991b1b' : a.severity === 'warning' ? '#78350f' : '#15803d'
          const btn = a.severity !== 'info'
            ? `<button class="btn ${a.severity === 'urgent' ? 'btn-danger' : ''} btn-sm"
                style="flex-shrink:0;margin-left:12px;${a.severity === 'warning' ? 'background:var(--amber-pale);color:#92400e;' : ''}"
                data-student-id="${a.studentIds?.[0]?.studentId ?? a.studentIds?.[0] ?? ''}">
                ${a.severity === 'urgent' ? 'Assist' : 'Review'}</button>` : ''
          return `<div class="alert ${cls}" style="margin-bottom:10px;">
            <div style="display:flex;justify-content:space-between;align-items:start;">
              <div>
                <div style="font-size:12px;font-weight:700;color:${label};">${a.severity.toUpperCase()}</div>
                <div style="font-size:13px;color:${text};margin-top:3px;">${a.message}</div>
              </div>${btn}
            </div></div>`
        }).join('')
      : '<div style="text-align:center;color:var(--slate);font-size:13px;padding:12px 0;">No alerts right now — class looks good.</div>'
    container.querySelectorAll('button[data-student-id]').forEach(btn => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.studentId
        if (id) goToLiveMonitorAndSelect(parseInt(id))
      })
    })
  } catch (err) {
    console.error('Failed to load AI alerts:', err)
    container.innerHTML = '<div style="text-align:center;color:var(--red);font-size:13px;">Failed to load alerts.</div>'
  }
}

// ============================================================ LIVE MONITOR ============================================================
async function goToLiveMonitor() {
  currentCourseId = null
  showTutorView('live', document.querySelectorAll('#page-tutor .nav-item')[1])
}

async function loadTutorSessionStats() {
  try {
    const courses = await apiCall('/courses')
    if (!courses.length) return

    // Assumes all sessions share one courseCode (e.g. all "CS101")
    const courseCode = courses[0].courseCode

    const stats = await apiCall(`/courses/code/${courseCode}/summary`)

    document.getElementById('t-sessions-completed').textContent = `${stats.completed}/${stats.total}`
    document.getElementById('t-sessions-enrolled').textContent = stats.enrolledCount
    document.getElementById('t-sessions-avgscore').textContent = `${stats.avgScore}%`

    const titleEl = document.getElementById('t-sessions-title')
    if (titleEl) titleEl.textContent = `${courseCode} — Lab Sessions`

    const subtitleEl = document.getElementById('t-sessions-subtitle')
    if (subtitleEl) {
      subtitleEl.textContent = `Semester ${courses[0].semester}, ${courses[0].year} · ${stats.total} sessions total`
    }

    const liveCourse = courses.find(c => c.status === 'LIVE')
    const liveBtn = document.getElementById('t-sessions-livebtn')
    const liveLabel = document.getElementById('t-sessions-livebtn-label')
    if (liveBtn) {
      if (liveCourse) {
        liveBtn.style.display = ''
        liveLabel.textContent = `Live Session ${liveCourse.sessionNumber}`
      } else {
        liveBtn.style.display = 'none'
      }
    }
  } catch (err) {
    console.error('Failed to load session stats:', err)
  }
}

async function loadLiveMonitor() {
  try {
    const courses = await apiCall('/courses')
    if (!currentCourseId) {
      // GET /api/courses to find live course
      const liveCourse = courses.find(c => c.status === 'LIVE')
      if (!liveCourse) {
        document.querySelector('#tv-live .scroll-list').innerHTML =
          '<div style="padding:20px;text-align:center;color:var(--slate);">No live session found.</div>'
        return
      }
      currentCourseId = liveCourse.id
    }

    const course = courses.find(c => c.id === currentCourseId)

    // GET /api/progress/course/:courseId
    const monitor = await apiCall(`/progress/course/${currentCourseId}`)
    const container = document.querySelector('#tv-live .scroll-list')

     if (course) {
      const titleEl = document.getElementById('tv-live-title')
      if (titleEl) titleEl.textContent = `${course.courseName} — Session ${course.sessionNumber} Real-Time Monitor`

      const elapsedMins = course.status === 'LIVE' && course.liveStartedAt
        ? Math.max(0, Math.round((Date.now() - new Date(course.liveStartedAt).getTime()) / 60000))
        : 0

      document.getElementById('tv-live-subtitle').textContent =
        `${monitor.summary.present} students active · Session: ${elapsedMins}/${course.durationMins} min`

      const badgeEl = document.getElementById('tv-live-status-badge')
        if (badgeEl) {
          if (course.status === 'LIVE') {
            badgeEl.innerHTML = `<span class="pulse-dot" style="background:white;width:6px;height:6px;"></span>LIVE`
            badgeEl.style.background = ''
          } else if (course.status === 'DONE') {
            badgeEl.innerHTML = 'COMPLETED'
            badgeEl.style.background = 'var(--green)'
          } else {
            badgeEl.innerHTML = 'UPCOMING'
            badgeEl.style.background = 'var(--slate)'
          }
        }
    }

    document.getElementById('tv-live-struggling').textContent =
      monitor.students.filter(s => s.status === 'STRUGGLING').length
    document.getElementById('tv-live-ontrack').textContent =
      monitor.students.filter(s => s.status === 'ON_TRACK').length
    document.getElementById('tv-live-ahead').textContent =
      monitor.students.filter(s => s.status === 'AHEAD').length

    await loadAiAlerts(currentCourseId, 'ai-alerts-list-live')

    container.innerHTML = monitor.students.length > 0
      ? monitor.students.map(s => `
          <div class="student-row ${s.status === 'STRUGGLING' ? 'struggling' : s.status === 'AHEAD' ? 'ahead' : ''}"
            onclick="selectStudentDetail(this, ${JSON.stringify(s).replace(/"/g, '&quot;')})">
            <div style="display:flex;align-items:center;justify-content:space-between;">
              <div>
                <div style="font-size:13px;font-weight:600;">${s.name}
                  <span style="font-size:11px;color:var(--slate);margin-left:6px;">
                    ${s.seatNumber || ''} · ${s.studentNumber}
                  </span>
                </div>
                <div style="font-size:12px;color:${s.status === 'STRUGGLING' ? 'var(--red)' : 'var(--slate)'};">
                  ${s.status === 'STRUGGLING'
                    ? (s.idleMins !== null && s.idleMins >= 5
                        ? `Struggling · ${s.idleMins} min idle`
                        : `Struggling · Score: ${s.overallScore}%`)
                    : `Active · Score: ${s.overallScore}%`}
                </div>
              </div>
              <div style="text-align:right;">
                <div style="font-size:18px;font-weight:700;color:${
                  s.status === 'STRUGGLING' ? 'var(--red)' : 'var(--teal)'
                };">${s.overallScore}%</div>
                <span class="badge badge-${
                  s.status === 'STRUGGLING' ? 'red' :
                  s.status === 'AHEAD'      ? 'green' : 'teal'
                }">${s.status}</span>
              </div>
            </div>
            <div class="progress-wrap" style="margin-top:8px;">
              <div class="progress-bar" style="width:${s.overallScore}%;background:${
                s.status === 'STRUGGLING' ? 'var(--red)' : 'var(--teal)'
              };"></div>
            </div>
          </div>`).join('')
      : '<div style="padding:20px;text-align:center;color:var(--slate);">No students in session yet.</div>'

  } catch (err) {
    console.error('Failed to load monitor:', err)
  }
}

async function goToLiveMonitorAndSelect(studentId) {
  stopAllPolling()
  const views = ['tv-dashboard','tv-sessions','tv-session5-exercises','tv-exercise-detail','tv-live','tv-students','tv-teachingplan']
  views.forEach(id => document.getElementById(id)?.classList.add('hidden'))
  document.getElementById('tv-live')?.classList.remove('hidden')
  document.querySelectorAll('#page-tutor .nav-item').forEach(b => b.classList.remove('active'))
  document.querySelectorAll('#page-tutor .nav-item')[1]?.classList.add('active')

  await loadLiveMonitor()
  startPolling('liveMonitor', loadLiveMonitor, 30000)  // now starts AFTER, doesn't double-fire
  
  // Wait briefly for loadLiveMonitor's DOM render to finish
  const row = document.querySelector(`.student-row[onclick*="studentId&quot;:${studentId}"]`)
  if (row) row.click()
}

function selectStudentDetail(row, student) {
  document.querySelectorAll('.student-row').forEach(r => r.classList.remove('selected'))
  row.classList.add('selected')
  document.getElementById('student-detail').innerHTML = `
    <div style="font-size:14px;font-weight:600;margin-bottom:14px;">${student.name}</div>
    <div style="display:flex;flex-direction:column;gap:10px;font-size:13px;">
      <div style="display:flex;justify-content:space-between;">
        <span style="color:var(--slate);">Student No.</span>
        <span>${student.studentNumber}</span>
      </div>
      <div style="display:flex;justify-content:space-between;">
        <span style="color:var(--slate);">Overall score</span>
        <span style="font-weight:600;">${student.overallScore}%</span>
      </div>
      <div style="display:flex;justify-content:space-between;">
        <span style="color:var(--slate);">Seat</span>
        <span>${student.seatNumber || 'N/A'}</span>
      </div>
      <div style="display:flex;justify-content:space-between;">
        <span style="color:var(--slate);">Idle time</span>
        <span>${student.status === 'OFFLINE' ? 'Offline' : (student.idleMins !== null ? student.idleMins + ' min' : 'Active now')}</span>
      </div>
      <div style="display:flex;justify-content:space-between;">
        <span style="color:var(--slate);">Hints used</span>
        <span>${student.hintsUsed}</span>
      </div>
      <div style="display:flex;justify-content:space-between;">
        <span style="color:var(--slate);">Help requested</span>
        <span style="color:${student.helpRequested ? 'var(--red)' : 'var(--green)'};">
          ${student.helpRequested ? 'Yes ⚠' : 'No'}
        </span>
      </div>
    </div>
    ${student.helpRequested ? `
      <button class="btn btn-primary btn-sm"
        style="margin-top:12px;width:100%;justify-content:center;"
        onclick="dismissHelp(${student.studentId})">
        Dismiss Help Request
      </button>` : ''}
    <div style="margin-top:14px;font-size:12px;font-weight:600;color:var(--slate);margin-bottom:8px;">
      Submissions
    </div>
    ${student.submissions.length > 0
      ? student.submissions.map(s => `
          <div style="display:flex;justify-content:space-between;padding:8px 0;
            border-bottom:1px solid var(--border);font-size:12px;">
            <span>${s.exerciseTitle}</span>
            <span style="font-weight:600;color:${s.score >= 70 ? 'var(--green)' : 'var(--amber)'};">
              ${s.score !== null ? s.score + '%' : '—'}
            </span>
          </div>`).join('')
      : '<div style="font-size:12px;color:var(--slate);">No submissions yet.</div>'}`
}

async function dismissHelp(studentId) {
  try {
    // PATCH /api/progress/help/:studentId/dismiss
    await apiCall(`/progress/help/${studentId}/dismiss`, 'PATCH', { courseId: currentCourseId })
    await loadLiveMonitor()
    document.getElementById('student-detail').innerHTML =
      '<div style="text-align:center;color:var(--slate);font-size:13px;padding:20px 0;">Help request dismissed.</div>'
  } catch (err) {
    alert('Failed to dismiss: ' + err.message)
  }
}

// ============================================================ SESSION EXERCISES ============================================================
let trackedSessionStatus = null

async function goToSession5Exercises(courseId) {
  currentCourseId = courseId

  const courses = await apiCall('/courses')
  const course = courses.find(c => c.id === courseId)
  if (course)  {
    updateSessionStatusUI(course)
    trackedSessionStatus = course.status   
  }

  await loadTutorExercises(courseId)
  showTutorView('session5-exercises', document.querySelectorAll('#page-tutor .nav-item')[1])

  startPolling('sessionSummary', async () => {
    const freshCourses = await apiCall('/courses')
    const freshCourse = freshCourses.find(c => c.id === courseId)
    if (freshCourse) {
      if (trackedSessionStatus === 'LIVE' && freshCourse.status === 'DONE') {
        showToast(`✓ "${freshCourse.courseName}" session has ended — duration reached.`, 'success')
      }
      trackedSessionStatus = freshCourse.status

      updateSessionStatusUI(freshCourse)
      await loadSessionExerciseSummary(freshCourse)
    }
    await loadTutorExercises(courseId)
  }, 20000)
}

async function loadSessionExerciseSummary(course) {
  try {
    const [exercises, monitor, analyticsData] = await Promise.all([
      apiCall(`/exercises/course/${course.id}`),
      apiCall(`/progress/course/${course.id}`),
      apiCall(`/analytics/course/${course.id}`)
    ])

    const titleEl = document.getElementById('tv-session-title')
    if (titleEl) titleEl.textContent = `${course.courseName} — Session ${course.sessionNumber} Exercises`

    const elapsedMins = course.status === 'LIVE' && course.liveStartedAt
      ? Math.max(0, Math.round((Date.now() - new Date(course.liveStartedAt).getTime()) / 60000))
      : 0
    const subtitleEl = document.getElementById('tv-session-subtitle')
    if (subtitleEl) {
      subtitleEl.textContent =
        `${exercises.length} exercise${exercises.length !== 1 ? 's' : ''} · ` +
        `${monitor.summary.total} students · ` +
        `${elapsedMins} / ${course.durationMins} min elapsed`
    }

    const exerciseStats = analyticsData.exerciseStats || []
    const totalStudents = monitor.summary.total || 1

    const avgCompletion = exerciseStats.length > 0
      ? Math.round(
          exerciseStats.reduce((sum, ex) => sum + ((ex.completedCount || 0) / totalStudents), 0)
          / exerciseStats.length * 100
        )
      : 0
    const avgEl = document.getElementById('tv-session-avgcompletion')
    if (avgEl) avgEl.textContent = `${avgCompletion}%`

    const activeExercise = exercises.find(ex => ex.status === 'ACTIVE')
    const activeStats = activeExercise
      ? exerciseStats.find(e => e.exerciseId === activeExercise.id)
      : null
    const currentExEl = document.getElementById('tv-session-currentex')
    if (currentExEl) currentExEl.textContent = activeStats ? `${activeStats.completedCount || 0}` : '--'

    const totalHints = exerciseStats.reduce((sum, ex) => sum + (ex.totalHintsUsed || 0), 0)
    const hintsEl = document.getElementById('tv-session-hintsused')
    if (hintsEl) hintsEl.textContent = `${totalHints}`

  } catch (err) {
    console.error('Failed to load session exercise summary:', err)
  }
}

async function loadTutorExercises(courseId) {
  try {
    // GET /api/exercises/course/:courseId
    const exercises = await apiCall(`/exercises/course/${courseId}`)
    const container  = document.getElementById('t-exercise-list')

    container.innerHTML = exercises.length > 0
      ? exercises.map(ex => `
          <div class="ex-list-row" onclick="showExerciseDetail(${ex.id})">
            <div style="display:flex;align-items:center;gap:14px;flex:1;min-width:0;">
              <div style="width:32px;height:32px;border-radius:8px;background:var(--surface);
                display:flex;align-items:center;justify-content:center;
                font-size:13px;font-weight:600;color:var(--slate);flex-shrink:0;">
                ${ex.orderIndex + 1}
              </div>
              <div style="flex:1;min-width:0;">
                <div style="display:flex;align-items:center;gap:8px;margin-bottom:3px;">
                  <span style="font-size:13px;font-weight:600;">${ex.title}</span>
                  ${exStatusBadge(ex.status)}
                </div>
                <div style="font-size:12px;color:var(--slate);">${ex.description}</div>
              </div>
            </div>
            <div style="display:flex;align-items:center;gap:6px;flex-shrink:0;">
          <button class="btn btn-secondary btn-sm" style="color:var(--red);"
            onclick="deleteExercise(${ex.id}, event)">Delete</button>
          <svg width="14" height="14" fill="none" stroke="var(--slate)" stroke-width="2"
            viewBox="0 0 24 24"><polyline points="9 18 15 12 9 6"/></svg>
        </div>
      </div>`).join('')
  : '<div style="padding:20px;text-align:center;color:var(--slate);">No exercises found.</div>'
  } catch (err) {
    console.error('Failed to load exercises:', err)
  }
}

async function showExerciseDetail(exerciseId) {
  try {
    // GET /api/exercises/:id
    const ex = await apiCall(`/exercises/${exerciseId}`)
    // GET /api/analytics/course/:courseId
    const analyticsData = await apiCall(`/analytics/course/${currentCourseId}`)
    const exStats = analyticsData.exerciseStats.find(e => e.exerciseId === exerciseId) || {}
    // GET /api/submissions/exercise/:exerciseId
    const submissions = await apiCall(`/submissions/exercise/${exerciseId}`)

    document.getElementById('tv-exercise-detail-content').innerHTML = `
      <div class="card">
        <div style="display:flex;align-items:flex-start;justify-content:space-between;
          margin-bottom:16px;gap:12px;">
          <div>
            <div style="display:flex;align-items:center;gap:8px;margin-bottom:6px;">
              <span style="font-size:12px;color:var(--slate);">Exercise ${ex.orderIndex + 1}</span>
              ${exStatusBadge(ex.status)}
            </div>
            <div style="font-size:18px;font-weight:700;margin-bottom:4px;">${ex.title}</div>
            <div style="font-size:13px;color:var(--slate);">${ex.description}</div>
          </div>
          <div style="text-align:right;flex-shrink:0;">
            <div style="font-size:28px;font-weight:700;color:var(--navy);">
              ${exStats.avgScore || 0}%
            </div>
            <div style="font-size:11px;color:var(--slate);">avg score</div>
          </div>
        </div>
        <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:10px;margin-bottom:20px;">
          <div style="background:var(--surface);border-radius:8px;padding:12px;text-align:center;">
            <div style="font-size:11px;color:var(--slate);margin-bottom:4px;">Completed</div>
            <div style="font-size:20px;font-weight:700;">${exStats.completedCount || 0}</div>
          </div>
          <div style="background:var(--surface);border-radius:8px;padding:12px;text-align:center;">
            <div style="font-size:11px;color:var(--slate);margin-bottom:4px;">Hints Used</div>
            <div style="font-size:20px;font-weight:700;">${exStats.totalHintsUsed || 0}</div>
          </div>
          <div style="background:var(--surface);border-radius:8px;padding:12px;text-align:center;">
            <div style="font-size:11px;color:var(--slate);margin-bottom:4px;">Submissions</div>
            <div style="font-size:20px;font-weight:700;">${exStats.totalSubmissions || 0}</div>
          </div>
        </div>
        ${ex.starterCode ? `
        <div style="border-top:1px solid var(--border);padding-top:16px;margin-bottom:16px;">
          <div style="font-size:13px;font-weight:600;margin-bottom:12px;">Starter Code</div>
          <div class="code-block">${escHtml(ex.starterCode)}</div>
        </div>` : ''}
        ${ex.exerciseType === 'MCQ' && ex.questions?.length ? `
        <div style="border-top:1px solid var(--border);padding-top:16px;margin-bottom:16px;">
          <div style="font-size:13px;font-weight:600;margin-bottom:12px;">MCQ Questions</div>
          ${ex.questions.map((q, i) => `
            <div style="margin-bottom:14px;">
              <div style="font-size:13px;font-weight:500;margin-bottom:6px;">${i + 1}. ${escHtml(q.questionText)}</div>
              ${q.options.map(o => `
                <div style="font-size:12px;padding:4px 8px;border-radius:6px;margin-bottom:4px;
                  background:${o.isCorrect ? '#e6f7ee' : 'var(--surface)'};
                  color:${o.isCorrect ? 'var(--green)' : 'inherit'};">
                  ${o.isCorrect ? '✓ ' : ''}${escHtml(o.optionText)}
                </div>`).join('')}
            </div>`).join('')}
        </div>` : ''}
        ${submissions.length > 0 ? `
        <div style="border-top:1px solid var(--border);padding-top:16px;margin-bottom:16px;">
          <div style="font-size:13px;font-weight:600;margin-bottom:12px;">
            Student Submissions (${submissions.length})
          </div>
          ${submissions.map(s => `
            <div style="display:flex;justify-content:space-between;align-items:center;
              padding:10px 0;border-bottom:1px solid var(--border);">
              <div>
                <div style="font-size:13px;font-weight:500;">${s.student.user.name}</div>
                <div style="font-size:11px;color:var(--slate);">
                  ${s.student.studentNumber} · Attempts: ${s.attemptCount}
                </div>
              </div>
              <div style="display:flex;align-items:center;gap:8px;">
                <span style="font-weight:600;color:${
                  s.score === null ? 'var(--slate)' :
                  s.score >= 70 ? 'var(--green)' : 'var(--amber)'
                };">${s.score !== null ? s.score + '%' : 'Ungraded'}</span>
                ${s.score === null ? `
                  <button class="btn btn-primary btn-sm"
                    onclick="gradeSubmission(${s.id})">Grade</button>` : ''}
              </div>
            </div>`).join('')}
        </div>` : ''}
        <div style="display:flex;gap:8px;">
          ${ex.status === 'ACTIVE'
            ? `<button class="btn btn-secondary btn-sm"
                onclick="updateExerciseStatus(${ex.id}, 'LOCKED')">Lock</button>`
            : `<button class="btn btn-primary btn-sm"
                onclick="updateExerciseStatus(${ex.id}, 'ACTIVE')">Activate</button>`
          }
          <button class="btn btn-secondary btn-sm"
            onclick="updateExerciseStatus(${ex.id}, 'COMPLETE')">Mark Complete</button>
          <button class="btn btn-secondary btn-sm" style="color:var(--red);border-color:var(--red);"
            onclick="deleteExercise(${ex.id}, null, true)">Delete Exercise</button>
        </div>
      </div>`

    showTutorView('exercise-detail', null)
  } catch (err) {
    console.error('Failed to load exercise detail:', err)
  }
}

async function gradeSubmission(submissionId) {
  try {
    // Fetch the full submission
    const submission = await apiCall(`/submissions/${submissionId}`)

    if (!submission) {
      alert("Submission not found");
      return;
    }

    // Use submissionText as the source of the student's code
    const studentCode = submission.submissionText || 
                       submission.code || 
                       submission.answer || 
                       "No code submitted";

    const studentName = submission.student?.user?.name || 'Unknown Student';

    // Show the code in prompt (you can improve this to a modal later)
    const scoreInput = prompt(`
Student: ${studentName}
Exercise: ${submission.exercise?.title || 'Unknown'}

=== STUDENT SUBMITTED CODE ===
${studentCode}
===============================

Enter score (0-100):`, submission.score || '');

    if (scoreInput === null) return; // Cancelled

    const score = parseInt(scoreInput);
    if (isNaN(score) || score < 0 || score > 100) {
      alert("Score must be between 0 and 100");
      return;
    }

    const feedback = prompt("Enter feedback for the student (optional):", submission.feedback || '');

    // Send grade to backend
    await apiCall(`/submissions/${submissionId}/grade`, 'PATCH', {
      score: score,
      feedback: feedback || ''
    });

    alert('Submission graded successfully!');

    // Refresh current view
    const refreshBtn = document.querySelector('#tv-exercise-detail button[onclick*="showExerciseDetail"]');
    if (refreshBtn) refreshBtn.click();

  } catch (err) {
    console.error(err);
    alert('Failed to load submission: ' + (err.message || err));
  }
}

async function updateExerciseStatus(exerciseId, status) {
  try {
    // PATCH /api/exercises/:id/status
    await apiCall(`/exercises/${exerciseId}/status`, 'PATCH', { status })
    alert(`Exercise status updated to ${status}`)
    await goToSession5Exercises(currentCourseId)
  } catch (err) {
    alert('Failed to update: ' + err.message)
  }
}

async function updateSessionStatus(courseId, status) {
  const labels = { LIVE: 'go live', DONE: 'mark as done', UPCOMING: 'set as upcoming' }
  if (!confirm(`Are you sure you want to ${labels[status] || 'update this session'}?`)) return

  try {
    await apiCall(`/courses/${courseId}/status`, 'PATCH', { status })
    alert(`Session status updated to ${status}`)
    await goToSession5Exercises(courseId) // refresh the page with new status
  } catch (err) {
    alert('Failed to update session status: ' + err.message)
  }
}

function updateGoLiveButton(course) {
  const btn = document.getElementById('tv-session-golive-btn')
  if (!btn) return

  if (course.status === 'UPCOMING') {
    btn.textContent = 'Go Live'
    btn.classList.remove('hidden')
    btn.onclick = () => updateSessionStatus(course.id, 'LIVE')
  } else if (course.status === 'LIVE') {
    btn.textContent = 'Mark Complete'
    btn.classList.remove('hidden')
    btn.onclick = () => updateSessionStatus(course.id, 'DONE')
  } else {
    // DONE or any other terminal state — nothing left to do
    btn.classList.add('hidden')
  }
}

function updateSessionStatusUI(course) {
  const btn = document.getElementById('tv-session-golive-btn')
  const badge = document.getElementById('tv-session-status-badge')

  // --- Button ---
  if (btn) {
    if (course.status === 'UPCOMING') {
      btn.textContent = 'Go Live'
      btn.classList.remove('hidden')
      btn.onclick = () => updateSessionStatus(course.id, 'LIVE')
    } else if (course.status === 'LIVE') {
      btn.textContent = 'Mark Complete'
      btn.classList.remove('hidden')
      btn.onclick = () => updateSessionStatus(course.id, 'DONE')
    } else {
      btn.classList.add('hidden')
    }
  }

  // --- Badge ---
  if (badge) {
    if (course.status === 'LIVE') {
      badge.innerHTML = `<span class="pulse-dot" style="background:white;width:6px;height:6px;"></span>LIVE`
      badge.style.background = '' // fall back to your default .live-badge (red/teal) styling
      badge.classList.remove('hidden')
    } else if (course.status === 'UPCOMING') {
      badge.innerHTML = `UPCOMING`
      badge.style.background = 'var(--slate)'
      badge.classList.remove('hidden')
    } else if (course.status === 'DONE') {
      badge.innerHTML = `COMPLETED`
      badge.style.background = 'var(--green)'
      badge.classList.remove('hidden')
    }
  }

  const monitorBtn = document.getElementById('tv-session-monitor-btn')
  if (monitorBtn) monitorBtn.style.display = course.status === 'LIVE' ? '' : 'none'

}

async function showEnrollModal() {
  if (!currentCourseId) { alert('No session selected'); return }
  document.getElementById('enroll-modal').classList.remove('hidden')
  document.getElementById('enroll-search').value = ''
  document.getElementById('enroll-candidates-list').innerHTML =
    '<div style="font-size:12px;color:var(--slate);text-align:center;padding:10px 0;">Type a name to search.</div>'
  await loadCurrentEnrollments()
}

async function loadCurrentEnrollments() {
  const container = document.getElementById('enroll-current-list')
  try {
    const students = await apiCall(`/courses/${currentCourseId}/enrollments`)
    container.innerHTML = students.length > 0
      ? students.map(s => `
          <div style="display:flex;justify-content:space-between;align-items:center;padding:8px 10px;border:1px solid var(--border);border-radius:8px;">
            <div>
              <div style="font-size:13px;font-weight:500;">${s.name}</div>
              <div style="font-size:11px;color:var(--slate);">${s.studentNumber} · ${s.program} Y${s.year}</div>
            </div>
            <button class="btn btn-secondary btn-sm" style="color:var(--red);"
              onclick="removeEnrollment(${s.studentId})">Remove</button>
          </div>`).join('')
      : '<div style="font-size:12px;color:var(--slate);text-align:center;padding:10px 0;">No students enrolled yet.</div>'
  } catch (err) {
    container.innerHTML = `<div style="color:var(--red);font-size:12px;">Failed to load: ${err.message}</div>`
  }
}

let enrollSearchTimeout = null
function searchEnrollCandidates() {
  clearTimeout(enrollSearchTimeout)
  enrollSearchTimeout = setTimeout(async () => {
    const search = document.getElementById('enroll-search').value.trim()
    const container = document.getElementById('enroll-candidates-list')
    if (!search) {
      container.innerHTML = '<div style="font-size:12px;color:var(--slate);text-align:center;padding:10px 0;">Type a name to search.</div>'
      return
    }
    try {
      const candidates = await apiCall(`/courses/${currentCourseId}/enrollment-candidates?search=${encodeURIComponent(search)}`)
      container.innerHTML = candidates.length > 0
        ? candidates.map(s => `
            <div style="display:flex;justify-content:space-between;align-items:center;padding:8px 10px;border:1px solid var(--border);border-radius:8px;">
              <div>
                <div style="font-size:13px;font-weight:500;">${s.name}</div>
                <div style="font-size:11px;color:var(--slate);">${s.studentNumber} · ${s.program} Y${s.year}</div>
              </div>
              <button class="btn btn-primary btn-sm" onclick="addEnrollment(${s.studentId})">Add</button>
            </div>`).join('')
        : '<div style="font-size:12px;color:var(--slate);text-align:center;padding:10px 0;">No matches.</div>'
    } catch (err) {
      container.innerHTML = `<div style="color:var(--red);font-size:12px;">${err.message}</div>`
    }
  }, 300)
}

async function addEnrollment(studentId) {
  try {
    await apiCall(`/courses/${currentCourseId}/enroll`, 'POST', { studentIds: [studentId] })
    document.getElementById('enroll-search').value = ''
    document.getElementById('enroll-candidates-list').innerHTML =
      '<div style="font-size:12px;color:var(--slate);text-align:center;padding:10px 0;">Type a name to search.</div>'
    await loadCurrentEnrollments()
  } catch (err) {
    alert('Failed to enroll: ' + err.message)
  }
}

async function removeEnrollment(studentId) {
  if (!confirm('Remove this student from the session?')) return
  try {
    await apiCall(`/courses/${currentCourseId}/enroll/${studentId}`, 'DELETE')
    await loadCurrentEnrollments()
  } catch (err) {
    alert('Failed to remove: ' + err.message)
  }
}

// ============================================================ EXERCISE MANAGEMENT ============================================================
function toggleExerciseTypeFields() {
  const type = document.getElementById('ef-type').value
  document.getElementById('ef-coding-fields').classList.toggle('hidden', type !== 'Live Coding')
  document.getElementById('ef-mcq-fields').classList.toggle('hidden', type !== 'MCQ')
  if (type === 'MCQ' && !document.getElementById('ef-questions-list').children.length) {
    addMcqQuestion()
  }
}

async function aiGenerateExercise() {
  if (!currentCourseId) { alert('No session selected'); return }
  const type = document.getElementById('ef-type').value // 'Live Coding' | 'MCQ'
  const exerciseType = type === 'MCQ' ? 'MCQ' : 'CODING'
  const difficulty = document.getElementById('ef-difficulty').value

  const btn = document.getElementById('ai-generate-btn')
  btn.disabled = true
  btn.textContent = 'Generating...'

  try {
    const draft = await apiCall('/ai/generate-exercise', 'POST', { courseId: currentCourseId, exerciseType, difficulty })

    document.getElementById('ef-title').value = draft.title || ''
    document.getElementById('ef-description').value = draft.description || ''
    // ef-difficulty already reflects the tutor's choice — don't overwrite it

    if (exerciseType === 'MCQ') {
      document.getElementById('ef-questions-list').innerHTML = '' // clear existing blocks
      draft.questions.forEach(q => {
        addMcqQuestion() // creates a block with 2 default option rows
        const block = document.querySelector('#ef-questions-list .mcq-question-block:last-child')
        block.querySelector('.ef-question-text').value = q.questionText

        const optionsList = block.querySelector('.ef-options-list')
        optionsList.innerHTML = '' // clear the 2 defaults, rebuild from AI options
        q.options.forEach((opt, i) => {
          addMcqOption(block.querySelector('button[onclick^="addMcqOption"]'))
          const row = optionsList.children[optionsList.children.length - 1]
          row.querySelector('.ef-option-text').value = opt.optionText
          if (opt.isCorrect) row.querySelector('input[type="radio"]').checked = true
        })
      })
    } else {
      document.getElementById('ef-starterCode').value = draft.starterCode || ''
      document.getElementById('ef-expectedOutput').value = draft.expectedOutput || ''
    }
  } catch (err) {
    alert('Failed to generate exercise: ' + err.message)
  }

  btn.disabled = false
  btn.textContent = '✨ AI-Generate'
}

function addMcqQuestion() {
  const list = document.getElementById('ef-questions-list')
  const qIdx = list.children.length
  const block = document.createElement('div')
  block.className = 'mcq-question-block'
  block.dataset.qindex = qIdx
  block.style = 'border:1.5px solid var(--border);border-radius:8px;padding:14px;'
  block.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">
      <span style="font-size:13px;font-weight:600;">Question ${qIdx + 1}</span>
      <button type="button" class="btn btn-secondary btn-sm" onclick="removeMcqQuestion(this)">Remove Question</button>
    </div>
    <input type="text" placeholder="e.g., What does this loop print?" class="ef-question-text"
      style="width:100%;padding:9px 12px;border:1.5px solid var(--border);border-radius:8px;font-size:13px;font-family:inherit;outline:none;margin-bottom:12px;"/>
    <div style="font-size:12px;font-weight:600;color:var(--slate);margin-bottom:8px;">Options</div>
    <div class="ef-options-list" style="display:flex;flex-direction:column;gap:8px;margin-bottom:10px;"></div>
    <button type="button" class="btn btn-secondary btn-sm" onclick="addMcqOption(this)">+ Add Option</button>
  `
  list.appendChild(block)
  addMcqOption(null) // placeholder, replaced below
  addMcqOption(block.querySelector('button[onclick^="addMcqOption"]'))
  addMcqOption(block.querySelector('button[onclick^="addMcqOption"]'))
  renumberQuestions()
}

function removeMcqQuestion(btn) {
  btn.closest('.mcq-question-block').remove()
  renumberQuestions()
}

function renumberQuestions() {
  document.querySelectorAll('#ef-questions-list .mcq-question-block').forEach((block, i) => {
    block.dataset.qindex = i
    block.querySelector('span').textContent = `Question ${i + 1}`
  })
}

// options now scoped to the question block that owns the clicked button
function addMcqOption(btnOrNull) {
  const optionsList = btnOrNull
    ? btnOrNull.closest('.mcq-question-block').querySelector('.ef-options-list')
    : document.querySelector('#ef-questions-list .mcq-question-block:last-child .ef-options-list')
  if (!optionsList) return

  const idx = optionsList.children.length
  const qBlock = optionsList.closest('.mcq-question-block')
  const radioName = `ef-correct-option-${qBlock.dataset.qindex}`

  const row = document.createElement('div')
  row.style = 'display:flex;align-items:center;gap:8px;'
  row.innerHTML = `
    <label style="display:flex;align-items:center;gap:5px;font-size:11px;color:var(--slate);
      white-space:nowrap;cursor:pointer;">
      <input type="radio" name="${radioName}" ${idx === 0 ? 'checked' : ''} style="accent-color:var(--teal);"/>
      Correct
    </label>
    <input type="text" placeholder="Option ${idx + 1}" class="ef-option-text"
      style="flex:1;padding:8px 12px;border:1.5px solid var(--border);border-radius:8px;font-size:13px;font-family:inherit;outline:none;"/>
    <button type="button" class="btn btn-secondary btn-sm" onclick="this.parentElement.remove()">✕</button>`
  optionsList.appendChild(row)
}

function showNewExercise() {
  document.getElementById('exercise-form').classList.remove('hidden')
  document.getElementById('exercise-form').scrollIntoView({ behavior: 'smooth' })
  toggleExerciseTypeFields()
}

async function saveExercise() {
  const title       = document.getElementById('ef-title').value.trim()
  const type        = document.getElementById('ef-type').value
  const difficulty  = document.getElementById('ef-difficulty').value
  const description = document.getElementById('ef-description').value.trim()

  if (!title || !description) { alert('Title and description are required'); return }
  if (!currentCourseId) { alert('No session selected'); return }

  const exerciseType = type === 'Live Coding' ? 'CODING' : 'MCQ'

  let mcqPayload = null
  if (exerciseType === 'MCQ') {
    const questionBlocks = [...document.querySelectorAll('#ef-questions-list .mcq-question-block')]

    if (!questionBlocks.length) { alert('Add at least 1 question'); return }

    const questions = questionBlocks.map((block, i) => {
      const questionText = block.querySelector('.ef-question-text').value.trim()
      const optionRows = [...block.querySelectorAll('.ef-options-list > div')]
      const options = optionRows.map(row => ({
        optionText: row.querySelector('.ef-option-text').value.trim(),
        isCorrect: row.querySelector('input[type="radio"]').checked
      }))
      return { questionText, options, orderIndex: i }
    })

    for (const q of questions) {
      if (!q.questionText) { alert('Every question needs text'); return }
      if (q.options.length < 2) { alert('Every question needs at least 2 options'); return }
      if (q.options.some(o => !o.optionText)) { alert('All options need text'); return }
      if (!q.options.some(o => o.isCorrect)) { alert('Select the correct answer for each question'); return }
    }

    mcqPayload = { questions }
  }

  if (!currentCourseId) { alert('No session selected'); return }

  let nextOrderIndex = 0
  try {
    const existing = await apiCall(`/exercises/course/${currentCourseId}`)
    nextOrderIndex = existing.length
  } catch (err) {
    console.warn('Could not determine order index, defaulting to 0:', err.message)
  }

  const payload = {
    courseId: currentCourseId,
    title, description, difficulty, exerciseType,
    orderIndex: nextOrderIndex   
  }

  if (exerciseType === 'CODING') {
    payload.starterCode    = document.getElementById('ef-starterCode').value || null
    payload.expectedOutput = document.getElementById('ef-expectedOutput').value || null
    payload.sampleSolution = document.getElementById('ef-sampleSolution').value || null
  }

  try {
    const exercise = await apiCall('/exercises', 'POST', payload)

    if (exerciseType === 'MCQ') {
      await apiCall('/mcq/questions', 'POST', {
        exerciseId: exercise.id,
        questions: mcqPayload.questions
      })
    }

    document.getElementById('exercise-form').classList.add('hidden')
    await loadTutorExercises(currentCourseId)
    alert('Exercise created successfully!')
  } catch (err) {
    alert('Failed to create exercise: ' + err.message)
  }
}

async function deleteExercise(exerciseId, event, redirectToList = false) {
  if (event) event.stopPropagation() // don't trigger the row's showExerciseDetail click
  if (!confirm('Delete this exercise? This cannot be undone.')) return

  try {
    // DELETE /api/exercises/:id
    await apiCall(`/exercises/${exerciseId}`, 'DELETE')
    if (redirectToList) {
      await goToSession5Exercises(currentCourseId)   
    } else {
      await loadTutorExercises(currentCourseId)   
    }
  } catch (err) {
    alert('Failed to delete exercise: ' + err.message)
  }
}

// ============================================================ STUDENT ANALYTICS ============================================================
async function loadStudentAnalytics() {
  try {
    const courses = await apiCall('/courses')
    if (!courses.length) return

    const targetCourse = courses.find(c => c.status === 'LIVE') || courses[0]
    currentCourseId = targetCourse.id

    const monitor = await apiCall(`/progress/course/${targetCourse.id}`)
    const studentList = document.getElementById('student-list')

    studentList.innerHTML = monitor.students.length > 0
      ? monitor.students.map(s => {

          // Determine badge and color based on idle time
          let badgeClass = 'teal';
          let badgeText = 'ON TRACK';

          if (s.status === 'OFFLINE') {
            badgeClass = 'slate';
            badgeText = 'OFFLINE';
          } else if (s.status === 'STRUGGLING') {
            badgeClass = 'red';
            badgeText = 'STRUGGLING';
          } else if (s.status === 'AHEAD') {
            badgeClass = 'green';
            badgeText = 'AHEAD';
          }

          return `
            <button onclick="viewStudentDetail(${s.studentId})"
              style="display:flex;align-items:center;justify-content:space-between;
                padding:10px;border-radius:8px;border:1.5px solid var(--border);
                cursor:pointer;text-align:left;background:white;width:100%;
                margin-bottom:4px;"
              onmouseover="this.style.borderColor='var(--teal)'"
              onmouseout="this.style.borderColor='var(--border)'">
              <div>
                <div style="font-size:13px;font-weight:500;">${s.name}</div>
                <div style="font-size:11px;color:var(--slate);">${s.studentNumber}</div>
              </div>
              <span class="badge badge-${badgeClass}">${badgeText}</span>
            </button>`;
        }).join('')
      : '<p style="font-size:13px;color:var(--slate);">No students enrolled yet.</p>'
  } catch (err) {
    console.error('Failed to load analytics:', err)
  }
}

async function viewStudentDetail(studentId) {
  try {
    // GET /api/analytics/student/:studentId
    const data = await apiCall(`/analytics/student/${studentId}`)
    document.getElementById('student-analytics-detail').innerHTML = `
      <div class="card">
        <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:16px;">
          <div>
            <div style="font-size:18px;font-weight:700;">${data.student.name}</div>
            <div style="font-size:13px;color:var(--slate);">
              ${data.student.studentNumber}
              ${data.student.seatNumber ? `· Seat ${data.student.seatNumber}` : ''}
            </div>
          </div>
          <div style="text-align:right;">
            <div style="font-size:24px;font-weight:700;color:var(--navy);">
              ${data.overview.avgScore}%
            </div>
            <div style="font-size:11px;color:var(--slate);">avg score</div>
          </div>
        </div>
        <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-bottom:16px;">
          <div style="background:var(--surface);border-radius:8px;padding:10px;text-align:center;">
            <div style="font-size:11px;color:var(--slate);">Submissions</div>
            <div style="font-size:18px;font-weight:700;">${data.overview.totalSubmissions}</div>
          </div>
          <div style="background:var(--surface);border-radius:8px;padding:10px;text-align:center;">
            <div style="font-size:11px;color:var(--slate);">Hints Used</div>
            <div style="font-size:18px;font-weight:700;">${data.overview.totalHintsUsed}</div>
          </div>
          <div style="background:var(--surface);border-radius:8px;padding:10px;text-align:center;">
            <div style="font-size:11px;color:var(--slate);">Completed</div>
            <div style="font-size:18px;font-weight:700;">${data.overview.completedExercises}</div>
          </div>
        </div>
        ${data.strugglingSignals.length > 0 ? `
        <div style="margin-bottom:16px;">
          <div style="font-size:12px;font-weight:600;color:var(--red);margin-bottom:8px;">
            Struggling Signals
          </div>
          ${data.strugglingSignals.map(s => `
            <div style="font-size:13px;padding:6px 0;border-bottom:1px solid var(--border);">
              ⚠ ${s}
            </div>`).join('')}
        </div>` : ''}
        <div>
          <div style="font-size:12px;font-weight:600;color:var(--slate);margin-bottom:8px;">
            Submissions
          </div>
          ${data.submissions.length > 0
            ? data.submissions.map(s => `
                <div style="display:flex;justify-content:space-between;padding:8px 0;
                  border-bottom:1px solid var(--border);font-size:13px;">
                  <span>${s.exerciseTitle}</span>
                  <div style="display:flex;align-items:center;gap:8px;">
                    <span style="font-weight:600;color:${
                      s.score === null ? 'var(--slate)' :
                      s.score >= 70 ? 'var(--green)' : 'var(--amber)'
                    };">${s.score !== null ? s.score + '%' : '—'}</span>
                    <span style="font-size:11px;color:var(--slate);">
                      ${s.attemptCount} attempt${s.attemptCount !== 1 ? 's' : ''}
                    </span>
                  </div>
                </div>`).join('')
            : '<div style="font-size:13px;color:var(--slate);">No submissions yet.</div>'}
        </div>
      </div>`
  } catch (err) {
    console.error('Failed to load student detail:', err)
  }
}

// ============================================================ TEACHING PLAN ============================================================
async function loadTeachingPlanContext() {
  try {
    // GET /api/courses
    const courses = await apiCall('/courses')
    const targetCourse = courses.find(c => c.status === 'LIVE') || courses[0]
    if (!targetCourse) return

    currentCourseId = targetCourse.id

    // GET /api/analytics/course/:courseId
    // GET /api/progress/course/:courseId
    const [data, monitor] = await Promise.all([
      apiCall(`/analytics/course/${targetCourse.id}`),
      apiCall(`/progress/course/${targetCourse.id}`)
    ])
    
    const topicStats = data.topicStats || []

    // Update context pills with live data
    const pills = document.querySelectorAll('#tv-teachingplan .context-pill')
    if (pills[0]) pills[0].innerHTML = `
      <svg width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
        <path d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2"/>
        <circle cx="9" cy="7" r="4"/>
      </svg>${monitor.summary.total} students`
    if (pills[1]) pills[1].innerHTML = `
      <svg width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
        <path d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10"/>
      </svg>${data.overview.classAvgScore}% avg progress`
    if (pills[2]) pills[2].innerHTML = `
      <svg width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
        <path d="M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z"/>
      </svg>${data.overview.strugglingCount} struggling`
    
    const support   = monitor.students.filter(s => s.status === 'STRUGGLING')
    const onTrack   = monitor.students.filter(s => s.status === 'ON_TRACK')
    const advanced  = monitor.students.filter(s => s.status === 'AHEAD')

    const segmentsEl = document.getElementById('tp-segments')
    if (segmentsEl) segmentsEl.innerHTML = `
      <div style="padding:14px;border:1.5px solid #fca5a5;border-radius:10px;background:var(--red-pale);">
        <div style="font-size:12px;font-weight:700;color:var(--red);margin-bottom:6px;">NEEDS SUPPORT · ${support.length} students</div>
        <div style="font-size:13px;color:#991b1b;margin-bottom:8px;">${support.slice(0,5).map(s=>s.name).join(', ')}${support.length>5?'…':''}</div>
        <div style="font-size:12px;font-weight:600;color:var(--red);">Suggested: Worked examples, pair programming</div>
      </div>
      <div style="padding:14px;border:1.5px solid #fcd34d;border-radius:10px;background:var(--amber-pale);">
        <div style="font-size:12px;font-weight:700;color:#92400e;margin-bottom:6px;">ON-TRACK · ${onTrack.length} students</div>
        <div style="font-size:13px;color:#78350f;margin-bottom:8px;">${onTrack.slice(0,5).map(s=>s.name).join(', ')}${onTrack.length>5?'…':''}</div>
        <div style="font-size:12px;font-weight:600;color:#92400e;">Suggested: Guided exercises, AI hints</div>
      </div>
      <div style="padding:14px;border:1.5px solid #86efac;border-radius:10px;background:var(--green-pale);">
        <div style="font-size:12px;font-weight:700;color:#166534;margin-bottom:6px;">AHEAD · ${advanced.length} students</div>
        <div style="font-size:13px;color:#15803d;margin-bottom:8px;">${advanced.slice(0,5).map(s=>s.name).join(', ')}${advanced.length>5?'…':''}</div>
        <div style="font-size:12px;font-weight:600;color:#166534;">Suggested: Extension tasks, peer tutoring</div>
      </div>`
    
    const gaps = topicStats.filter(t => t.avgScore < 70).sort((a,b) => a.avgScore - b.avgScore)
    const strengths = topicStats.filter(t => t.avgScore >= 70).sort((a,b) => b.avgScore - a.avgScore)

    const gapsEl = document.getElementById('tp-gaps')
    if (gapsEl) gapsEl.innerHTML = gaps.length ? gaps.map(t => `
          <div style="display:flex;align-items:center;justify-content:space-between;padding:8px 10px;background:var(--red-pale);border-radius:8px;border:1px solid #fca5a5;">
            <span style="font-size:13px;font-weight:500;">${t.topic}</span>
            <span style="font-size:13px;font-weight:700;color:var(--red);">${t.studentsBelow70} students</span>
          </div>`).join('')
      : topicStats.length
        ? '<div style="font-size:13px;color:var(--slate);">No topics currently below the mastery threshold — class is on track.</div>'
        : '<div style="font-size:13px;color:var(--slate);">No topic-tagged sessions with data yet.</div>'

    const strengthsEl = document.getElementById('tp-strengths')
    if (strengthsEl) strengthsEl.innerHTML = strengths.length ? strengths.map(t => `
          <div style="display:flex;align-items:center;justify-content:space-between;padding:8px 10px;background:var(--green-pale);border-radius:8px;border:1px solid #bbf7d0;">
            <span style="font-size:13px;font-weight:500;">${t.topic}</span>
            <span style="font-size:13px;font-weight:700;color:#16a34a;">${t.avgScore}% avg</span>
          </div>`).join('')
      : '<div style="font-size:13px;color:var(--slate);">No topic-tagged sessions with data yet.</div>'

  } catch (err) {
    console.error('Failed to load teaching plan context:', err)
  }
}

async function generateTeachingPlan() {
  const btn        = document.getElementById('gen-btn')
  const outputArea = document.getElementById('plan-output-area')

  const focusAreas = []
  if (document.getElementById('focus-loops').checked)      focusAreas.push('loop conditions and iteration')
  if (document.getElementById('focus-functions').checked)  focusAreas.push('function definitions and return values')
  if (document.getElementById('focus-types').checked)      focusAreas.push('data types and type conversion')
  if (document.getElementById('focus-motivation').checked) focusAreas.push('student engagement and motivation')
  if (document.getElementById('focus-advanced').checked)   focusAreas.push('differentiation for advanced students')

  if (!currentCourseId) {
    try {
      const courses = await apiCall('/courses')
      const target  = courses.find(c => c.status === 'LIVE') || courses[0]
      if (!target) { alert('No course found'); return }
      currentCourseId = target.id
    } catch (err) {
      alert('Failed to find course: ' + err.message)
      return
    }
  }

  btn.disabled = true
  btn.innerHTML = `<span class="dot-anim"><span></span><span></span><span></span></span> Generating...`
  outputArea.innerHTML = `
    <div class="card" style="margin-bottom:16px;border:1.5px solid var(--purple);">
      <div class="ai-thinking">
        Analysing class data...
        <span class="dot-anim"><span></span><span></span><span></span></span>
      </div>
    </div>`

  try {
    // POST /api/ai/teaching-plan
    const data = await apiCall('/ai/teaching-plan', 'POST', {
      courseId:   currentCourseId,
      planType:   selectedPlanType,
      focusAreas
    })

    outputArea.innerHTML = `
      <div class="card" style="margin-bottom:16px;border:1.5px solid var(--purple);">
        <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:16px;">
          <div style="font-size:14px;font-weight:700;color:var(--purple);">
            AI-Generated Teaching Plan
          </div>
          <div style="font-size:11px;color:var(--slate);">
            Generated ${new Date(data.generatedAt).toLocaleTimeString()}
          </div>
        </div>
        <div class="ai-output">${formatPlanText(data.plan)}</div>
      </div>`
  } catch (err) {
    outputArea.innerHTML = `
      <div class="card" style="border:1.5px solid var(--red);">
        <div class="alert alert-red" style="margin:0;">Failed: ${err.message}</div>
      </div>`
  }

  btn.disabled = false
  btn.innerHTML = `<svg width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
    <path d="M9.663 17h4.673M12 3v1m6.364 1.636l-.707.707M21 12h-1M4 12H3m3.343-5.657l-.707-.707m2.828 9.9a5 5 0 117.072 0l-.548.547A3.374 3.374 0 0014 18.469V19a2 2 0 11-4 0v-.531c0-.895-.356-1.754-.988-2.386l-.548-.547z"/>
  </svg> Regenerate Plan`
}

function selectPlanType(type) {
  selectedPlanType = type
  ;['immediate', 'next', 'weekly'].forEach(t => {
    const el = document.getElementById('plan-opt-' + t)
    el.style.borderColor = t === type ? 'var(--purple)' : 'var(--border)'
    el.style.background  = t === type ? 'var(--purple-pale)' : 'white'
  })
}

async function saveSession() {
  const courseCode      = document.getElementById('ns-courseCode').value.trim()
  const courseName      = document.getElementById('ns-courseName').value.trim()
  const sessionNumber   = parseInt(document.getElementById('ns-sessionNumber').value)
  const sessionDate     = document.getElementById('ns-sessionDate').value
  const durationMins    = parseInt(document.getElementById('ns-durationMins').value) || 120
  const semester        = document.getElementById('ns-semester').value.trim()
  const year            = parseInt(document.getElementById('ns-year').value)
  const topics          = document.getElementById('ns-topics').value.trim()
  const targetProgram   = document.getElementById('ns-targetProgram').value.trim()
  const targetYear      = document.getElementById('ns-targetYear').value

  if (!courseCode || !courseName || !semester || !year || !sessionNumber) {
    alert('Course code, name, semester, year, and session number are required')
    return
  }

  try {
    const result = await apiCall('/courses', 'POST', {
      courseCode,
      courseName,
      semester,
      year,
      sessionDate: sessionDate || null,
      durationMins,
      topics: topics || null,
      sessionNumber,
      status: 'UPCOMING',
      targetProgram: targetProgram || null,
      targetYear: targetYear || null
    })

    document.getElementById('session-form').classList.add('hidden')
    alert(`Session created! ${result.autoEnrolledCount || 0} student(s) auto-enrolled.`)

    await renderSessionList('t-session-list', 'tutor')
    await loadTutorSessionStats()
  } catch (err) {
    alert('Failed to create session: ' + err.message)
  }
}

async function showNewSession() {
  document.getElementById('session-form').classList.remove('hidden')
  document.getElementById('session-form').scrollIntoView({ behavior: 'smooth' })
  await suggestNextSessionNumber()
}

async function suggestNextSessionNumber() {
  const courseCode = document.getElementById('ns-courseCode').value.trim()
  if (!courseCode) return

  try {
    const courses = await apiCall('/courses')
    const matching = courses.filter(c => c.courseCode === courseCode)
    const maxSessionNumber = matching.reduce(
      (max, c) => Math.max(max, c.sessionNumber || 0), 0
    )
    document.getElementById('ns-sessionNumber').value = maxSessionNumber + 1
  } catch (err) {
    console.error('Failed to suggest session number:', err)
  }
}