import express from 'express'
import cors from 'cors'
import dotenv from 'dotenv'
import { initServerSentry, Sentry } from './lib/sentry'
import { api } from './api'

dotenv.config()
initServerSentry()

const app = express()
const PORT = process.env.SERVER_PORT || 3001

app.use(cors({ origin: /^http:\/\/localhost:\d+$/ }))
app.use(express.json())

app.use('/api', api)

Sentry.setupExpressErrorHandler(app)

// eslint-disable-next-line @typescript-eslint/no-unused-vars
app.use((err: Error, _req: import('express').Request, res: import('express').Response, _next: import('express').NextFunction) => {
  console.error('Unhandled error:', err.message)
  res.status(500).json({ error: err.message || 'Internal server error' })
})

app.listen(PORT, async () => {
  console.log(`Grimoire server running on port ${PORT}`)

  const { supabaseAdmin } = await import('./lib/supabase-admin')
  await supabaseAdmin.storage.updateBucket('pdfs', { fileSizeLimit: 524288000 })
    .then(() => console.log('PDF bucket size limit set to 500MB'))
    .catch((err: unknown) => console.warn('Could not update PDF bucket limit:', err))
})
