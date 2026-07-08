require('dotenv').config()
const express = require('express')
const cors = require('cors')
const path = require('path')

const app = express()
app.use(cors())
app.use(express.json())

app.use(express.static(path.join(__dirname, '../../frontend')))

app.use('/api/auth', require('./routes/auth'))
app.use('/api/courses', require('./routes/courses'))
app.use('/api/exercises', require('./routes/exercises'))
app.use('/api/submissions', require('./routes/submissions'))
app.use('/api/hints', require('./routes/hints'))
app.use('/api/progress', require('./routes/progress'))
app.use('/api/analytics', require('./routes/analytics'))
app.use('/api/ai', require('./routes/ai'))
app.use('/api/mcq', require('./routes/mcq'))

app.get('/', (req, res) => res.json({ message: 'API is running' }))

const PORT = process.env.PORT || 5000
app.listen(PORT, () => console.log(`Server running on port ${PORT}`))