# AI-Assisted Programming Learning Platform

Capstone Project 2 — a platform for lab session management, exercise 
delivery, and AI-assisted tutoring for programming students.

## Features
- Live lab session management (tutor + student views)
- Coding and MCQ exercise management
- AI-generated hints, feedback, and teaching plans (via Groq API)
- Struggling-student detection and real-time class monitoring
- Student performance analytics

## Tech Stack
- Frontend: HTML, CSS, JavaScript
- Backend: Node.js, Express.js
- Database: PostgreSQL with Prisma ORM
- AI: Groq API (GPT-OSS-120B)

## Setup
1. Clone the repo
2. Run `npm install` in `/backend`
3. Set up `.env` with `DATABASE_URL`, `JWT_SECRET`, `GROQ_API_KEY`
4. Run `npx prisma migrate deploy`
5. Run `npx prisma db seed` (optional, for demo accounts)
6. Start the server: `node src/index.js`
7. Open `frontend/index.html` (or serve it) in a browser

## Project Structure
- `/frontend` — HTML/CSS/JS client
- `/backend/src/routes` — API endpoints by feature area
- `/backend/src/lib` — Groq and Prisma service modules
- `/backend/prisma` — database schema and migrations
