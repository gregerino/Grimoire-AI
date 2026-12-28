import { Router, type Request, type Response } from 'express'
import { callerId, ownedCampaign } from '../lib/auth'
import { supabaseAdmin } from '../lib/supabase-admin'
import { BadEntry, JournalMissing, loadChanges, loadEntries, loadState, removeEntry, saveEntry, saveState } from '../services/journal'
import { searchCampaign } from '../services/journal-search'

export const journalRoutes = Router()
journalRoutes.param('campaignId', ownedCampaign)

/** No model is ever called here. Errors never repeat what the player wrote. */
const answer = (run: (campaignId: string, userId: string, req: Request) => Promise<unknown>) => async (req: Request, res: Response) => {
  try {
    const body = await run(String(req.params.campaignId), callerId(res), req)
    if (body === null) return void res.status(404).json({ error: '404 Not Found' })
    res.json(body)
  } catch (err) {
    if (err instanceof JournalMissing) return void res.status(503).json({ error: 'The database has not been prepared for the journal. Run migration 020.', code: 'needs_migration' })
    if (err instanceof BadEntry) return void res.status(422).json({ error: err.message, code: 'invalid' })
    console.error('Journal error:', (err as { code?: string }).code ?? (err instanceof Error ? err.name : 'unknown'))
    res.status(500).json({ error: 'The journal could not be saved or read' })
  }
}

journalRoutes.get('/:campaignId', answer(async (campaign, user) => {
  const [entries, state, changes] = await Promise.all([loadEntries(campaign, user), loadState(campaign, user), loadChanges(campaign)])
  return { entries, state, changes }
}))

journalRoutes.put('/:campaignId/entries/:entryId', answer(async (campaign, user, req) => {
  const entry = await saveEntry(String(req.params.entryId), req.body ?? {}, campaign, user)
  return entry && { entry }
}))

journalRoutes.delete('/:campaignId/entries/:entryId', answer(async (campaign, user, req) => {
  await removeEntry(String(req.params.entryId), campaign, user)
  return { ok: true }
}))

journalRoutes.patch('/:campaignId/state', answer(async (campaign, user, req) => ({ state: await saveState(req.body ?? {}, campaign, user) })))

// POST, so that what the player searches for never ends up in a log of addresses.
journalRoutes.post('/:campaignId/search', answer(async (campaign, user, req) => ({ hits: await searchCampaign(campaign, user, String(req.body?.query ?? '').slice(0, 200)) })))

/** The reply a note or a search hit points at, only within the same campaign. */
journalRoutes.get('/:campaignId/messages/:messageId', answer(async (campaign, _user, req) => {
  const { data } = await supabaseAdmin.from('messages').select('id, session_id, role, content, created_at').eq('campaign_id', campaign).eq('id', String(req.params.messageId)).maybeSingle()
  return data && { message: data }
}))
