
import express from 'express'
import cors from 'cors'
import helmet from 'helmet'
import morgan from 'morgan'
import { env } from './config/env'
import { errorHandler, notFoundHandler } from './middleware/errorHandler'
import { locationRouter } from './routes/locationRoutes'

const app = express()

// Security middleware
app.use(helmet())

// Frontend communication
app.use(
  cors({
    origin: env.FRONTEND_URL,
    credentials: true,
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

// Public location routes
app.use('/api/locations', locationRouter)

// 404 & centralized error handling
app.use(notFoundHandler)
app.use(errorHandler)

export default app
