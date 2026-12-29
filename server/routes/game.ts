import { Router, type Request, type Response } from 'express'
import { findGame } from '../../src/games/registry'
import { RuleError } from '../../src/games/rule-error'
import type { Campaign } from '../../src/types/database'
import { gameModule } from '../games'
import type { ServerEngine } from '../games/types'
import { callerId, ownedCampaign } from '../lib/auth'
import { supabaseAdmin } from '../lib/supabase-admin'
import { settleParty } from '../services/party'
import { loadGame, MissingTable, saveGame, StaleState, type GameRow } from '../services/game-state'

export const gameRoutes = Router()
gameRoutes.param('campaignId', ownedCampaign)

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i
const text = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) || null : null)
const NEEDS_MIGRATION = { error: 'The database has not been prepared for this game. Run migration 019.', code: 'needs_migration' }
const MISSING_COLUMN = new Set(['PGRST204', '42703'])

async function findCampaign(id: string): Promise<Campaign> {
  const { data, error } = await supabaseAdmin.from('campaigns').select('*').eq('id', id).single()
  if (error) throw new Error(error.message)
  return data as Campaign
}

/**
 * POST /api/game: a campaign and its character, saved together. The browser
 * chooses the campaign's id, so pressing the button twice makes one campaign.
 */
gameRoutes.post('/', async (req: Request, res: Response) => {
  const { id, system_id: systemId, name, description, setting, character, rules, language, ai_provider: provider } = req.body
  const game = typeof systemId === 'string' ? findGame(systemId) : null
  const engine = game && gameModule({ system_id: game.id }).engine
  if (!game || !engine) return void res.status(400).json({ error: 'Unknown game', code: 'unknown_game' })
  if (typeof id !== 'string' || !UUID.test(id) || !text(name, 200)) return void res.status(400).json({ error: 'Missing id or name' })

  const { data: existing } = await supabaseAdmin.from('campaigns').select('*').eq('id', id).maybeSingle()
  if (existing) {
    if (existing.user_id !== callerId(res)) return void res.status(404).json({ error: '404 Not Found' })
    // The first attempt may have stopped between the two rows.
    if (await loadGame(existing)) return void res.json({ campaign: existing })
  }

  const chosen = game.optionalRules.map((r) => r.id).filter((r) => Array.isArray(rules) && rules.includes(r))
  let made: ReturnType<ServerEngine['create']>
  try {
    made = engine.create(character, chosen)
  } catch (err) {
    if (err instanceof RuleError) return void res.status(422).json({ error: err.message, code: 'rule', text: err.text, page: err.page })
    throw err
  }

  let campaign = existing
  if (!campaign) {
    const { data, error } = await supabaseAdmin.from('campaigns').insert({
      id, user_id: callerId(res), name: text(name, 200), description: text(description, 4000), setting: text(setting, 400),
      character_name: made.name.slice(0, 200), character_class: made.role,
      system_id: game.id, ruleset_version: game.rulesets[0].id, schema_version: game.schemaVersion, uses_unsorted_library: false,
      game_settings: { rules: chosen, language: language === 'sv' ? 'sv' : 'en' },
      ...((provider === 'openai' || provider === 'claude') && { ai_provider: provider }),
    }).select('*').single()
    if (error) return void (MISSING_COLUMN.has(error.code) ? res.status(503).json(NEEDS_MIGRATION) : res.status(500).json({ error: error.message }))
    campaign = data
  }
  const { error } = await supabaseAdmin.from('game_states').insert({
    campaign_id: id, system_id: game.id, ruleset_version: game.rulesets[0].id, schema_version: game.schemaVersion, data: made.data,
  })
  if (error && error.code !== '23505') {
    // Never leave a campaign without a character behind.
    await supabaseAdmin.from('campaigns').delete().eq('id', id)
    return void res.status(500).json({ error: error.message })
  }
  res.json({ campaign })
})

type Change = (engine: ServerEngine, campaign: Campaign, row: GameRow) => Pick<GameRow, 'data' | 'pending' | 'log'>

/** Loads, changes and saves once. The same action id always gives the same result. */
async function change(req: Request, res: Response, actionId: unknown, run: Change): Promise<void> {
  try {
    const campaign = await findCampaign(String(req.params.campaignId))
    const { engine } = gameModule(campaign)
    if (!engine) return void res.status(400).json({ error: 'This game has no saved state', code: 'no_engine' })
    const row = await loadGame(campaign)
    if (!row) return void res.status(404).json({ error: '404 Not Found' })
    const answer = (current: GameRow, status = 200, more = {}) => void res.status(status).json({ game: engine.view(campaign, current), ...more })

    if (actionId !== null) {
      if (typeof actionId !== 'string' || !UUID.test(actionId)) return void res.status(400).json({ error: 'Missing actionId' })
      if ((row.log as { id: string }[]).some((e) => e.id === actionId)) return answer(row)
    }
    const expected = req.body?.expectedVersion
    if (expected !== undefined && expected !== row.version) return answer(row, 409, { error: 'Changed in another window', code: 'stale' })
    try {
      const saved = await saveGame(row, run(engine, campaign, row))
      const name = engine.characterName(saved).slice(0, 200)
      if (name && name !== campaign.character_name) await supabaseAdmin.from('campaigns').update({ character_name: name }).eq('id', campaign.id)
      // Enemies that turned on a companion are answered at once.
      return answer((await settleParty(campaign))?.game ?? saved)
    } catch (err) {
      if (err instanceof StaleState) return answer(await loadGame(campaign) ?? row, 409, { error: 'Changed in another window', code: 'stale' })
      if (err instanceof RuleError) return void res.status(422).json({ error: err.message, code: 'rule', text: err.text, page: err.page })
      throw err
    }
  } catch (err) {
    if (err instanceof MissingTable) return void res.status(503).json(NEEDS_MIGRATION)
    console.error('Game error:', err instanceof Error ? err.message : err)
    res.status(500).json({ error: 'The game could not be saved' })
  }
}

// GET /api/game/:campaignId: the player's view. Nothing hidden is included.
gameRoutes.get('/:campaignId', async (req: Request, res: Response) => {
  try {
    const campaign = await findCampaign(String(req.params.campaignId))
    const { engine } = gameModule(campaign)
    if (!engine) return void res.status(400).json({ error: 'This game has no saved state', code: 'no_engine' })
    const row = await loadGame(campaign)
    if (!row) return void res.status(404).json({ error: '404 Not Found' })
    res.json({ game: engine.view(campaign, row) })
  } catch (err) {
    if (err instanceof MissingTable) return void res.status(503).json(NEEDS_MIGRATION)
    res.status(500).json({ error: err instanceof Error ? err.message : 'Unknown error' })
  }
})

gameRoutes.post('/:campaignId/action', (req: Request, res: Response) =>
  change(req, res, req.body.actionId, (engine, campaign, row) => engine.act(campaign, row, req.body.actionId, req.body.action)))

// Send `naturals` for dice rolled at the table. Without them the server rolls.
gameRoutes.post('/:campaignId/roll', (req: Request, res: Response) =>
  change(req, res, req.body.actionId, (engine, campaign, row) => engine.roll(campaign, row, req.body.actionId, req.body)))

gameRoutes.post('/:campaignId/leave', (req: Request, res: Response) => change(req, res, null, (engine, _campaign, row) => engine.leave(row)))
