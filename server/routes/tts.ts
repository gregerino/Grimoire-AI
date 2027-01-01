import { Router, Request, Response } from 'express'
import { withRetry } from '../lib/retry'

const INWORLD_BASE = 'https://api.inworld.ai'

export const ttsRoutes = Router()

const DEFAULT_VOICE_ID = 'lime-fern-6875__amelia_tyler_bg3'
const DEFAULT_MODEL_ID = 'inworld-tts-2'

function resolveVoiceId(speaker: string, overrideVoiceId?: string): string {
  if (overrideVoiceId) return overrideVoiceId
  return DEFAULT_VOICE_ID
}

// ── One calm reading voice ──────────────────────────────────

/**
 * What is sent to Inworld. TTS-2 acts out everything in square brackets, so
 * none may reach it: the text is read as written, never performed. STABLE is
 * its most even delivery. (TTS-2 ignores `temperature`.)
 */
export function speechRequest(text: string, voiceId: string) {
  return {
    text: text.replace(/\[[^\]]*\]/g, ' ').replace(/[[\]]/g, ' ').replace(/[ \t]+/g, ' ').trim(),
    voiceId,
    modelId: DEFAULT_MODEL_ID,
    deliveryMode: 'STABLE',
    audioConfig: { audioEncoding: 'MP3', sampleRateHertz: 24000 },
  }
}

async function inworldStream(text: string, voiceId: string, res: Response) {
  const response = await fetch(`${INWORLD_BASE}/tts/v1/voice:stream`, {
    method: 'POST',
    headers: {
      'Authorization': `Basic ${process.env.INWORLD_API_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(speechRequest(text, voiceId)),
  })

  if (!response.ok || !response.body) {
    const err = await response.json().catch(() => ({ message: response.statusText }))
    throw new Error(err.message || err.detail || 'Inworld TTS stream failed')
  }

  res.setHeader('Content-Type', 'audio/mpeg')
  res.setHeader('Transfer-Encoding', 'chunked')

  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''

  while (true) {
    const { done, value } = await reader.read()
    if (done) break

    buffer += decoder.decode(value, { stream: true })
    const lines = buffer.split('\n')
    buffer = lines.pop() || ''

    for (const line of lines) {
      if (!line.trim()) continue
      try {
        const data = JSON.parse(line)
        if (data.result?.audioContent) {
          const chunk = Buffer.from(data.result.audioContent, 'base64')
          res.write(chunk)
        }
      } catch {
        // skip malformed NDJSON lines
      }
    }
  }

  if (buffer.trim()) {
    try {
      const data = JSON.parse(buffer)
      if (data.result?.audioContent) {
        res.write(Buffer.from(data.result.audioContent, 'base64'))
      }
    } catch {
      // skip
    }
  }

  res.end()
}

async function inworldSynth(text: string, voiceId: string, res: Response) {
  const response = await withRetry(
    () => fetch(`${INWORLD_BASE}/tts/v1/voice`, {
      method: 'POST',
      headers: {
        'Authorization': `Basic ${process.env.INWORLD_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(speechRequest(text, voiceId)),
    }),
    { maxRetries: 2, timeoutMs: 30_000 },
  )

  if (!response.ok) {
    const err = await response.json().catch(() => ({ message: response.statusText }))
    throw new Error(err.message || err.detail || 'Inworld TTS failed')
  }

  const data = await response.json() as { audioContent: string }
  const audioBuffer = Buffer.from(data.audioContent, 'base64')

  res.setHeader('Content-Type', 'audio/mpeg')
  res.setHeader('Content-Length', audioBuffer.length)
  res.send(audioBuffer)
}

async function inworldVoices(res: Response) {
  const response = await fetch(`${INWORLD_BASE}/voices/v1/voices`, {
    headers: {
      'Authorization': `Basic ${process.env.INWORLD_API_KEY}`,
    },
  })

  if (!response.ok) throw new Error('Failed to fetch Inworld voices')

  const data = await response.json() as { voices: Array<{ voiceId: string; displayName: string; gender?: string; accent?: string }> }
  const voices = (data.voices || []).map((v) => ({
    id: v.voiceId,
    name: v.displayName || v.voiceId,
    description: [v.gender, v.accent].filter(Boolean).join(' · '),
  }))

  res.json({ voices })
}

// ── Routes ───────────────────────────────────────────────────

ttsRoutes.get('/voices', async (_req: Request, res: Response) => {
  try {
    if (!process.env.INWORLD_API_KEY) {
      res.status(500).json({ error: 'No INWORLD_API_KEY configured' })
      return
    }
    await inworldVoices(res)
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to fetch voices'
    res.status(500).json({ error: message })
  }
})

ttsRoutes.post('/stream', async (req: Request, res: Response) => {
  try {
    const { text, speaker, voiceId: overrideVoiceId } = req.body
    if (!text || typeof text !== 'string') {
      res.status(400).json({ error: 'Missing text' })
      return
    }
    if (!process.env.INWORLD_API_KEY) {
      res.status(500).json({ error: 'No INWORLD_API_KEY configured' })
      return
    }

    const voiceId = resolveVoiceId(speaker, overrideVoiceId)
    await inworldStream(text, voiceId, res)
  } catch (err) {
    const message = err instanceof Error ? err.message : 'TTS stream failed'
    console.error('TTS stream error:', message)
    if (!res.headersSent) {
      res.status(500).json({ error: message })
    }
  }
})

ttsRoutes.post('/', async (req: Request, res: Response) => {
  try {
    const { text, speaker, voiceId: overrideVoiceId } = req.body
    if (!text || typeof text !== 'string') {
      res.status(400).json({ error: 'Missing text' })
      return
    }
    if (!process.env.INWORLD_API_KEY) {
      res.status(500).json({ error: 'No INWORLD_API_KEY configured' })
      return
    }

    const voiceId = resolveVoiceId(speaker, overrideVoiceId)
    await inworldSynth(text, voiceId, res)
  } catch (err) {
    const message = err instanceof Error ? err.message : 'TTS failed'
    console.error('TTS error:', message)
    if (!res.headersSent) {
      res.status(500).json({ error: message })
    }
  }
})
