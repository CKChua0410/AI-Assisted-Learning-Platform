const express = require('express')
const bcrypt = require('bcryptjs')
const jwt = require('jsonwebtoken')
const prisma = require('../lib/prisma')

const router = express.Router()
const ALLOWED_ROLES = ['STUDENT', 'LECTURER']

router.post('/register', async (req, res) => {
  const { name, email, password, role, ...profileData } = req.body

  if (!name || !email || !password || !role) {
    return res.status(400).json({ error: 'All fields are required' })
  }

  if (!ALLOWED_ROLES.includes(role)) {
    return res.status(400).json({ error: 'Invalid role' })
  }

  try {
    const passwordHash = await bcrypt.hash(password, 10)
    const user = await prisma.user.create({
      data: {
        name,
        email,
        passwordHash,
        role,
        ...(role === 'STUDENT' && { student: { create: profileData } }),
        ...(role === 'LECTURER' && { lecturer: { create: profileData } }),
      },
      include: { student: true, lecturer: true },
    })

    
    res.status(201).json({
      message: 'User registered successfully',
      userId: user.id,
      uid: role === 'STUDENT' ? profileData.studentNumber : profileData.staffNumber
    })
  } catch (err) {
    res.status(400).json({ error: err.message })
  }
})

router.post('/login', async (req, res) => {
  const { uid, password } = req.body

  if (!uid || !password) {
    return res.status(400).json({ error: 'UID and password are required' })
  }

  try {
    let user = null

    const student = await prisma.student.findUnique({
      where: { studentNumber: uid },
      include: { user: true }
    })

    if (student) {
      user = student.user
    } else {
      const lecturer = await prisma.lecturer.findUnique({
        where: { staffNumber: uid },
        include: { user: true }
      })
      if (lecturer) user = lecturer.user
    }

    if (!user) {
      return res.status(404).json({ error: 'User not found. Check your UID.' })
    }

    const valid = await bcrypt.compare(password, user.passwordHash)
    if (!valid) {
      return res.status(401).json({ error: 'Invalid password' })
    }

    const token = jwt.sign(
      { userId: user.id, role: user.role },
      process.env.JWT_SECRET,
      { expiresIn: '7d' }
    )

    res.json({
      token,
      user: { id: user.id, name: user.name, role: user.role }
    })
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

const authMiddleware = require('../middleware/auth')

router.post('/logout', authMiddleware(), async (req, res) => {
  res.json({ message: 'Logged out successfully' })
})

module.exports = router