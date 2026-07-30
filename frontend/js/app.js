// ============================================================ STATE ============================================================
let currentUser      = null
let selectedPlanType = 'immediate'
let currentCourseId  = null

// ============================================================ SHARED HELPERS ============================================================
function sessionStatusBadge(s) {
  if (s === 'DONE')
    return `<span class="badge badge-green">Completed</span>`
  if (s === 'LIVE')
    return `<span class="badge" style="background:#dcfce7;color:#15803d;gap:4px;">
      <span class="pulse-dot" style="background:#16a34a;width:6px;height:6px;"></span>Live now
    </span>`
  return `<span class="badge badge-gray">Upcoming</span>`
}

function exStatusBadge(s) {
  if (s === 'COMPLETE') return `<span class="badge badge-green">Complete</span>`
  if (s === 'ACTIVE')   return `<span class="badge badge-teal">Active</span>`
  return `<span class="badge badge-gray" style="opacity:0.7;">Locked 🔒</span>`
}

function escHtml(str) {
  if (!str) return ''
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
}

function togglePassword() {
  const input    = document.getElementById('login-pw')
  const showIcon = document.getElementById('pw-eye-show')
  const hideIcon = document.getElementById('pw-eye-hide')
  if (input.type === 'password') {
    input.type = 'text'
    showIcon.classList.add('hidden')
    hideIcon.classList.remove('hidden')
  } else {
    input.type = 'password'
    showIcon.classList.remove('hidden')
    hideIcon.classList.add('hidden')
  }
}

function formatPlanText(text) {
  return text
    .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
    .replace(/^### (.+)$/gm, '<h3 style="font-size:14px;font-weight:700;margin:16px 0 8px;">$1</h3>')
    .replace(/^## (.+)$/gm,  '<h3 style="font-size:15px;font-weight:700;margin:16px 0 8px;">$1</h3>')
    .replace(/^# (.+)$/gm,   '<h3 style="font-size:16px;font-weight:700;margin:16px 0 8px;">$1</h3>')
    .replace(/^- (.+)$/gm,   '<div style="padding:3px 0;">• $1</div>')
    .replace(/\n{2,}/g, '<br>')
}

document.addEventListener('keydown', (e) => {
  if (e.target.classList?.contains('code-editor') && e.key === 'Tab') {
    e.preventDefault()
    document.execCommand('insertText', false, '  ')
  }
})

// ============================================================ HASH ROUTING ============================================================
let _isRouting = false  // guard flag

function pushRoute(view, role) {
  _isRouting = true
  window.location.hash = `${role}/${view}`
  setTimeout(() => { _isRouting = false }, 50)
}

window.addEventListener('hashchange', () => {
  if (_isRouting) return  // ignore hash changes we triggered ourselves
  
  const hash = window.location.hash.replace('#', '')
  const [role, ...viewParts] = hash.split('/')
  const view = viewParts.join('/')
  if (!currentUser || !view) return

  if (role === 'student') {
    const navMap = { dashboard: 0, 'lab-sessions': 1, lab: 1, feedback: 2 }
    const btn = document.querySelectorAll('#page-student .nav-item')[navMap[view]]
    showStudentView(view, btn || null)
  } else if (role === 'tutor') {
    const navMap = {
      dashboard: 0, sessions: 1, 'session5-exercises': 1,
      'exercise-detail': 1, live: 1,  students: 2, teachingplan: 3
    }
    const btn = document.querySelectorAll('#page-tutor .nav-item')[navMap[view]]
    showTutorView(view, btn || null)
  }
})

// ============================================================ KEYBOARD EVENTS ============================================================
document.addEventListener('DOMContentLoaded', () => {
  document.getElementById('login-uid').addEventListener('keydown', e => {
    if (e.key === 'Enter') document.getElementById('login-pw').focus()
  })
  document.getElementById('login-pw').addEventListener('keydown', e => {
    if (e.key === 'Enter') handleLogin()
  })
})

// ============================================================ POLLING UTILITY ============================================================
const activePolls = {}   // { key: intervalId }

function startPolling(key, fn, intervalMs) {
  stopPolling(key)   // clear any existing poll with this key first
  fn()                // run immediately, don't wait for the first interval
  console.log(`[poll] started: ${key} (every ${intervalMs}ms)`)
  activePolls[key] = setInterval(() => {
    if (document.hidden) return   // skip polling while the tab isn't visible
    fn()
  }, intervalMs)
}

function stopPolling(key) {
  if (activePolls[key]) {
    clearInterval(activePolls[key])
    delete activePolls[key]
    console.log(`[poll] stopped: ${key}`)
  }
}

function stopAllPolling() {
  Object.keys(activePolls).forEach(stopPolling)
}

// ============================================================ NOTIFICATIONS ============================================================
function showToast(message, type = 'info') {
  const colors = {
    info:    { bg: '#1e293b', text: 'white' },
    success: { bg: 'var(--green)', text: 'white' },
    warning: { bg: 'var(--amber)', text: 'white' }
  }
  const style = colors[type] || colors.info

  const toast = document.createElement('div')
  toast.textContent = message
  toast.style.cssText = `
    position:fixed; top:20px; right:20px; z-index:9999;
    background:${style.bg}; color:${style.text};
    padding:14px 20px; border-radius:10px;
    font-size:13px; font-weight:500;
    box-shadow:0 8px 24px rgba(0,0,0,0.2);
    max-width:340px;
    animation: toastIn 0.25s ease-out;
  `
  document.body.appendChild(toast)

  setTimeout(() => {
    toast.style.transition = 'opacity 0.3s ease'
    toast.style.opacity = '0'
    setTimeout(() => toast.remove(), 300)
  }, 5000)
}

// ============================================================ GLOBAL EXPORTS ============================================================
window.loadStudentLab         = loadStudentLab
window.goToSession5Exercises  = goToSession5Exercises
window.showExerciseDetail     = showExerciseDetail
window.viewStudentDetail      = viewStudentDetail
window.loadExercise           = loadExercise
window.submitCodingAnswer     = submitCodingAnswer
window.submitMCQAnswers       = submitMCQAnswers
window.getHint                = getHint
window.requestHelp            = requestHelp
window.requestHint            = requestHint
window.goToLiveMonitor        = goToLiveMonitor
window.selectStudentDetail    = selectStudentDetail
window.dismissHelp            = dismissHelp
window.updateExerciseStatus   = updateExerciseStatus
window.showNewExercise        = showNewExercise
window.saveExercise           = saveExercise
window.selectPlanType         = selectPlanType
window.generateTeachingPlan   = generateTeachingPlan
window.showStudentView        = showStudentView
window.showTutorView          = showTutorView
window.logout                 = logout
window.togglePassword         = togglePassword
window.handleLogin            = handleLogin
window.demoLogin              = demoLogin
window.switchTab              = switchTab
window.runCode                = runCode
window.viewFeedback           = viewFeedback
window.gradeSubmission        = gradeSubmission
window.pushRoute              = pushRoute
window.showNewSession           = showNewSession
window.saveSession              = saveSession
window.suggestNextSessionNumber = suggestNextSessionNumber
window.toggleExerciseTypeFields = toggleExerciseTypeFields
window.addMcqOption             = addMcqOption
window.toggleExerciseTypeFields = toggleExerciseTypeFields
window.addMcqOption             = addMcqOption