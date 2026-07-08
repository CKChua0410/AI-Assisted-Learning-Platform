const API_URL = 'http://localhost:5000/api'

function getToken() {
  return localStorage.getItem('token')
}

function saveToken(token) {
  localStorage.setItem('token', token)
}

function clearToken() {
  localStorage.removeItem('token')
  localStorage.removeItem('currentUser')
}

async function apiCall(endpoint, method = 'GET', body = null) {
  const headers = {
    'Content-Type': 'application/json',
    ...(getToken() && { 'Authorization': `Bearer ${getToken()}` })
  }
  const options = { method, headers }
  if (body) options.body = JSON.stringify(body)

  const response = await fetch(`${API_URL}${endpoint}`, options)
  const data = await response.json()

  if (!response.ok) throw new Error(data.error || 'Something went wrong')
  return data
}