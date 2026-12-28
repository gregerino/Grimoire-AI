import { Router, Request, Response } from 'express'
import { gameModule } from '../games'
import { callerId } from '../lib/auth'
import { supabaseAdmin } from '../lib/supabase-admin'
import { searchLibrary } from '../services/library'
import type { Campaign } from '../../src/types/database'

export const ragRoutes = Router()

// POST /api/rag/search
// Finds passages in the books this campaign may use. The campaign, not the
// caller, decides which books that is.
ragRoutes.post('/search', async (req: Request, res: Response) => {
  const { query, campaign_id, match_count } = req.body as { query?: unknown; campaign_id?: unknown; match_count?: unknown }
  if (typeof query !== 'string' || !query.trim() || typeof campaign_id !== 'string') return void res.status(400).json({ error: 'Missing query or campaign_id' })
  const { data } = await supabaseAdmin.from('campaigns').select('*').eq('id', campaign_id).single()
  if (!data) return void res.status(404).json({ error: 'Not found' })
  const campaign = data as Campaign
  try {
    const game = gameModule(campaign)
    const count = Math.min(10, Math.max(1, Number(match_count) || 5))
    const found = await searchLibrary(query, campaign, game, count, { userId: callerId(res), campaignId: campaign.id, systemId: game.info.id })
    res.json({ results: found.map((content) => ({ content })) })
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Unknown error' })
  }
})
