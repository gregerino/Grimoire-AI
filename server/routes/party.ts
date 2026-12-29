// The group, as the player may see it. Everything that happens in it comes
// from the story, so there is nothing here that acts, moves or spends.
import { Router, type Response } from 'express'
import type { Campaign } from '../../src/types/database'
import type { PartyRules } from '../../src/games/party/types'
import { ownedCampaign } from '../lib/auth'
import { supabaseAdmin } from '../lib/supabase-admin'
import { MissingTable } from '../services/game-state'
import { chooseRules, partyHistory, partyView, WrongRules } from '../services/party'

export const partyRoutes = Router()
partyRoutes.param('campaignId', ownedCampaign)

async function answer(res: Response, campaignId: string, work: (campaign: Campaign) => Promise<unknown>) {
  try {
    const { data, error } = await supabaseAdmin.from('campaigns').select('*').eq('id', campaignId).single()
    if (error) throw new Error(error.message)
    res.json(await work(data as Campaign))
  } catch (err) {
    if (err instanceof MissingTable) return void res.status(503).json({ error: 'The database has not been prepared for companions. Run migration 022.', code: 'needs_migration' })
    if (err instanceof WrongRules) return void res.status(409).json({ error: 'These rules belong to another game', code: 'wrong_rules' })
    console.error('Party error:', err instanceof Error ? err.message : 'unknown')
    res.status(500).json({ error: 'The group could not be loaded' })
  }
}

partyRoutes.get('/:campaignId', (req, res) => answer(res, req.params.campaignId, async (c) => ({ party: await partyView(c) })))
partyRoutes.get('/:campaignId/history', (req, res) => answer(res, req.params.campaignId, async (c) => ({ events: await partyHistory(c.id, typeof req.query.npc === 'string' ? req.query.npc : null) })))
partyRoutes.post('/:campaignId/rules', (req, res) => answer(res, req.params.campaignId, async (c) => {
  if (req.body.system_id !== undefined && req.body.system_id !== (c.system_id ?? 'dnd')) throw new WrongRules()
  await chooseRules(c, String(req.body.rules) as PartyRules)
  return { party: await partyView(c) }
}))
