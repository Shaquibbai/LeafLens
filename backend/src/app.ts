
import 'dotenv/config'

import express from 'express'
import cors from 'cors'
import helmet from 'helmet'
import morgan from 'morgan'

const app = express()

// Security middleware
app.use(helmet())

// Frontend communication
app.use(
    cors({
      origin: process.env.FRONTEND_URL || 'http://localhost:5173',
    }),
)

// Request logging
app.use(morgan('dev'))

// Parse JSON request bodies
app.use(express.json({ limit: '1mb' }))

// Health check
app.get('/api/health', (_req, res) => {
  res.status(200).json({
    status: 'ok',
    message: 'LeafLens API is running',
  })
})

export default app
