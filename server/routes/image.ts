import { Router, type Request, type Response } from 'express'
import { supabaseAdmin } from '../lib/supabase-admin'
import { callerId, ownedRow } from '../lib/auth'
import { resolveProvider } from '../lib/ai'
import { gameModule } from '../games'
import { generatePicture, placePrompt } from '../services/auto-images'
import { answerJob, describeFrom, drawPortrait, latestJob, passagesAbout, type Asker } from '../services/portraits'
import type { Npc } from '../../src/types/database'

export const imageRoutes = Router()
imageRoutes.param('id', ownedRow('npcs'))

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i
const MISSING = new Set(['PGRST205', '42P01'])
const npcOf = (res: Response) => res.locals.row as Npc

// POST /api/image/generate: a picture of a place
imageRoutes.post('/generate', async (req: Request, res: Response) => {
  try {
    const { campaign_id, type, data } = req.body
    if (!campaign_id || !type) return void res.status(400).json({ error: 'Missing campaign_id or type' })
    // People have a flow of their own below, where the description comes from the story.
    if (type !== 'location') return void res.status(400).json({ error: 'Invalid type. Must be location.' })
    const { data: campaign } = await supabaseAdmin.from('campaigns').select('*').eq('id', campaign_id).single()
    if (!campaign?.image_generation_enabled) return void res.json({ url: null, reason: 'disabled' })
    res.json({ url: await generatePicture(campaign_id, placePrompt(data, gameModule(campaign).images), 'location', '1536x1024') })
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Image generation failed'
    console.error('Image generation error:', message)
    res.status(500).json({ error: message })
  }
})

// ── People. The same for everyone, whether or not they travel with the player ──
const guarded = (work: (req: Request, res: Response) => Promise<unknown>) => async (req: Request, res: Response) => {
  try { await work(req, res) } catch (err) {
    const code = (err as { code?: string }).code
    if (code && MISSING.has(code)) return void res.status(503).json({ error: 'The database has not been prepared for portraits. Run migration 022.', code: 'needs_migration' })
    console.error('Portrait error:', err instanceof Error ? err.message : 'unknown')
    res.status(500).json({ error: 'The picture could not be created' })
  }
}
async function asker(res: Response): Promise<Asker> {
  const npc = npcOf(res)
  const { data: campaign } = await supabaseAdmin.from('campaigns').select('*').eq('id', npc.campaign_id).single()
  return { provider: resolveProvider(callerId(res), campaign.ai_provider ?? 'claude'), context: { userId: callerId(res), campaignId: npc.campaign_id, systemId: gameModule(campaign).info.id } }
}

imageRoutes.get('/npc/:id', guarded(async (_req, res) => res.json({ job: await latestJob(npcOf(res).id) })))
imageRoutes.get('/npc/:id/passages', guarded(async (_req, res) => res.json({ passages: await passagesAbout(npcOf(res)) })))

// The browser names the job, so a lost answer can be asked for again without a new picture.
imageRoutes.post('/npc/:id', guarded(async (req, res) => {
  const npc = npcOf(res)
  const { job_id: jobId, passage } = req.body
  if (typeof jobId !== 'string' || !UUID.test(jobId)) return res.status(400).json({ error: 'Missing job_id' })
  await latestJob(npc.id)
  const who = await asker(res)
  if (passage && !(await describeFrom(npc, String(passage.messageId), Number(passage.index), who))) return res.status(422).json({ error: 'That passage does not say how they look', code: 'no_description' })
  const started = await drawPortrait(npc, jobId, who)
  if ('job' in started) return res.json(started)
  if (started.problem === 'disabled') return res.json({ job: null, reason: 'disabled' })
  return res.status(422).json({ error: 'Nothing is known about how they look', code: 'no_description' })
}))
imageRoutes.post('/npc/:id/:answer', guarded(async (req, res) => {
  const { answer } = req.params
  if (answer !== 'accept' && answer !== 'reject') return res.status(404).json({ error: '404 Not Found' })
  const job = await answerJob(npcOf(res).id, String(req.body.job_id), answer === 'accept')
  return job ? res.json({ job }) : res.status(404).json({ error: '404 Not Found' })
}))
