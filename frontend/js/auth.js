async function handleLogin() {
  const uid = document.getElementById('login-uid').value
  const pw = document.getElementById('login-pw').value
  const err = document.getElementById('login-error')
  err.classList.add('hidden')

  if (uid.length !== 4) {
    err.textContent = 'UID must be 4 digits'
    err.classList.remove('hidden')
    return
  }
  if (!pw) {
    err.textContent = 'Please enter your password'
    err.classList.remove('hidden')
    return
  }

  try {
    const data = await apiCall('/auth/login', 'POST', {
      uid,
      password: pw
    })
    saveToken(data.token)
    localStorage.setItem('currentUser', JSON.stringify(data.user))
    if (data.user.role === 'STUDENT') {
      loginAs('student', uid, data.user.name)
    } else if (data.user.role === 'LECTURER') {
      loginAs('tutor', uid, data.user.name)
    }
  } catch (e) {
    err.textContent = e.message || 'Login failed. Please try again.'
    err.classList.remove('hidden')
  }
}

async function demoLogin(role) {
  const err = document.getElementById('login-error')
  err.classList.add('hidden')
  try {
    const uid = role === 'student' ? 'S001' : 'L001'
    const data = await apiCall('/auth/login', 'POST', {
      uid,
      password: 'demo1234'
    })
    saveToken(data.token)
    localStorage.setItem('currentUser', JSON.stringify(data.user))
    if (data.user.role === 'STUDENT') {
      loginAs('student', uid, data.user.name)
    } else {
      loginAs('tutor', uid, data.user.name)
    }
  } catch (e) {
    err.textContent = e.message || 'Demo login failed'
    err.classList.remove('hidden')
  }
}

function loginAs(role, uid, name) {
  currentUser = { role, uid, name }
  document.getElementById('page-login').classList.remove('active')

  if (role === 'student') {
    document.getElementById('student-name').textContent = name
    document.getElementById('student-uid').textContent = uid
    document.getElementById('s-greeting-name').textContent = name.split(' ')[0]
    document.getElementById('page-student').classList.add('active')

    // This handles nav state, hides all views, shows dashboard, and loads data
    showStudentView('dashboard', document.querySelector('#page-student .nav-item'))

  } else {
    document.getElementById('tutor-name').textContent = name
    document.getElementById('tutor-uid').textContent = uid
    document.getElementById('t-greeting-name').textContent = name.split(' ').pop()
    document.getElementById('page-tutor').classList.add('active')

    // This handles nav state, hides all views, shows dashboard, and loads data
    showTutorView('dashboard', document.querySelector('#page-tutor .nav-item'))
  }
}

async function logout() {
    if (currentUser?.role === 'student' && typeof currentCourseId !== 'undefined' && currentCourseId) {
    try {
      await apiCall('/progress/logout', 'PATCH', { courseId: currentCourseId })
    } catch (err) {
      console.warn('Failed to freeze session progress:', err.message)
    }
  }

  try {
    await apiCall('/auth/logout', 'POST')
  } catch (err) {
    console.warn('Server logout call failed, clearing session anyway:', err.message)
  }

  clearToken()
  document.querySelectorAll('.page').forEach(p => p.classList.remove('active'))
  document.getElementById('page-login').classList.add('active')
  document.getElementById('login-uid').value = ''
  document.getElementById('login-pw').value = ''
  document.getElementById('login-pw').type = 'password'
  document.getElementById('pw-eye-show').classList.remove('hidden')
  document.getElementById('pw-eye-hide').classList.add('hidden')
  currentUser = null
}