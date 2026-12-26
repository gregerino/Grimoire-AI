import express from 'express'
import cors from 'cors'
import { initServerSentry, Sentry } from '../server/lib/sentry'
import { api } from '../server/api'

initServerSentry()

const app = express()

const allowedOrigins = [
  'http://localhost:5173',
  'http://localhost:5174',
  'http://localhost:3000',
  process.env.VITE_APP_URL,
].filter(Boolean) as string[]

app.use(cors({
  origin: (origin, cb) => {
    if (!origin || allowedOrigins.some(o => origin.startsWith(o)) || origin.endsWith('.vercel.app') || origin.endsWith('grimoireai.app')) {
      cb(null, true)
    } else {
      cb(new Error(`CORS blocked: ${origin}`))
    }
  },
}))
app.use(express.json())

app.use('/api', api)

Sentry.setupExpressErrorHandler(app)

// eslint-disable-next-line @typescript-eslint/no-unused-vars
app.use((err: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error('Unhandled error:', err.message)
  res.status(500).json({ error: err.message || 'Internal server error' })
})

export default app
