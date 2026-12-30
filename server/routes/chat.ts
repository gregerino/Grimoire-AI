import { Router, Request, Response } from 'express'
import { gameModule } from '../games'
import { isMotif } from '../../src/games/last-standing/motifs'
import { levelFor } from '../../src/lib/ai-levels'
import { mergeChanges, type Change } from '../../src/lib/journal'
import { cleanNarrative } from '../../src/lib/narrative'
import { filterSuggestions, parseSuggestions } from '../../src/lib/suggestions'
import type { AiProvider, Campaign } from '../../src/types/database'
import { askModel, loadSettings, resolveProvider } from '../lib/ai'
import { callerId } from '../lib/auth'
import { MAX_PLAYER_CHARS, storyBudget } from '../lib/budget'
import { object, type Raw } from '../lib/read'
import { modelOf } from '../lib/models'
import { writeWithOptional } from '../lib/optional-columns'
import { ControlBlockFilter } from '../lib/stream-filter'
import { supabaseAdmin } from '../lib/supabase-admin'
import type { StoryLanguage } from '../prompts/shared'
import { changeGame, loadGame, type GameRow } from '../services/game-state'
import { updateSceneMemory } from '../services/scene-memory'
import { asMechanics, boostPartner, companionIds, completeFight, ensureProfile, partyAfterReply, partyTurn, partyView, settleParty } from '../services/party'
import { buildStoryRequest, TooLong } from '../services/story-context'
import { clueIn, takeSnapshot, worldChanges } from '../services/turn-changes'
import { parseGameState, processGameState, toPlayerGameState, type GameState } from '../services/world-state'

export const chatRoutes = Router()

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i
/** Turns being answered by this server right now. */
const inProgress = new Set<string>()

interface SavedReply { id: string; changes?: Change[] | null; content: string; suggested_actions?: string[] | null; mechanics?: unknown }

async function savedReply(sessionId: string, turnId: string): Promise<SavedReply | null> {
  // Before migration 019 the column is missing and nothing is found.
  const { data } = await supabaseAdmin.from('messages').select('*').eq('session_id', sessionId).eq('turn_id', turnId).eq('role', 'assistant').maybeSingle()
  return data as SavedReply | null
}

chatRoutes.post('/', async (req: Request, res: Response) => {
  const { message, campaign_id, session_id, history, provider: wanted, turn_id } = req.body
  if (typeof message !== 'string' || !message.trim() || !campaign_id) {
    res.status(400).json({ error: 'Missing message or campaign_id' })
    return
  }
  const turnId = typeof turn_id === 'string' && UUID.test(turn_id) ? turn_id : undefined
  const turnKey = session_id && turnId ? `${session_id}:${turnId}` : null

  const send = (payload: unknown) => { if (!res.writableEnded) res.write(`data: ${JSON.stringify(payload)}\n\n`) }
  const begin = () => {
    res.setHeader('Content-Type', 'text/event-stream')
    res.setHeader('Cache-Control', 'no-cache')
    res.setHeader('Connection', 'keep-alive')
  }
  const done = () => { if (!res.writableEnded) res.write('data: [DONE]\n\n') }

  if (turnKey && inProgress.has(turnKey)) {
    res.status(409).json({ error: 'This turn is already being answered', code: 'turn_in_progress' })
    return
  }
  if (turnKey) inProgress.add(turnKey)

  try {
    const { data } = await supabaseAdmin.from('campaigns').select('*').eq('id', campaign_id).single()
    const campaign = data as Campaign
    const game = gameModule(campaign)
    const { engine } = game
    // The page says which game it believes this is. A mismatch stops before anything is rolled.
    if (req.body.system_id !== undefined && req.body.system_id !== game.info.id) {
      res.status(409).json({ error: 'This campaign is played with other rules', code: 'wrong_rules' })
      return
    }
    let state: GameRow | null = engine ? await loadGame(campaign) : null
    if (engine && !state) throw new Error('This campaign has no saved character')

    // The same turn is never answered, saved or charged twice.
    const earlier = turnKey ? await savedReply(session_id, turnId!) : null
    if (earlier) {
      begin()
      send({ content: earlier.content })
      if (earlier.suggested_actions?.length) send({ suggestions: earlier.suggested_actions })
      if (earlier.mechanics) send({ mechanics: earlier.mechanics })
      send({ saved: { id: earlier.id } })
      if (earlier.changes?.length) send({ changes: earlier.changes })
      if (engine && state) send({ game: engine.view(campaign, state) })
      done()
      res.end()
      return
    }

    const userId = callerId(res)
    const provider: AiProvider = resolveProvider(userId, wanted === 'openai' || wanted === 'claude' ? wanted : campaign.ai_provider ?? 'claude')
    const model = modelOf(provider)
    const budget = storyBudget(levelFor(await loadSettings(userId), model.id), model)
    const language: StoryLanguage = campaign.game_settings?.language === 'sv' ? 'sv' : 'en'
    const context = { userId, campaignId: campaign_id, sessionId: session_id, turnId, systemId: game.info.id }

    if (message.length > MAX_PLAYER_CHARS) throw new TooLong()
    const turn = { sessionId: session_id ?? null, turnId: turnId ?? null }
    const party = await partyTurn({ ...turn, campaign, game, message, provider, language, context }).catch((err) => {
      console.error('Companions could not take part:', err instanceof Error ? err.message : 'unknown')
      return null
    })
    if (party?.game) state = party.game
    const request = await buildStoryRequest({
      companions: party?.block,
      campaign, game, state, provider, budget, language, message, sessionId: session_id, turnId, context,
      fallbackHistory: Array.isArray(history) ? history : [],
    })
    // Decided before the model answers, so a result that arrives meanwhile waits for its own story.
    const telling = engine && state ? engine.untold(state) as { id: string; changes?: Change[] }[] : []

    begin()
    if (party) {
      // The dice come before anything that shows how it went. Only what the player may read has any.
      const throws = party.events.flatMap((e) => e.facts.flatMap((f) => f.throws ?? []).map((t, i) => ({ ...t, id: `${e.id}:${i}` })))
      if (throws.length > 0) send({ throws })
      if (party.damage.length > 0 || party.healing.length > 0) send({ gameState: { combatDamage: party.damage, combatHealing: party.healing } })
      if (engine && state) send({ game: engine.view(campaign, state) })
    }
    const visible = new ControlBlockFilter()
    const { text } = await askModel({
      task: 'story', provider, context, system: request.system, messages: request.messages, maxOutput: budget.output,
      onText: (chunk) => {
        const shown = visible.push(chunk)
        if (shown) send({ content: shown })
      },
    })
    const rest = visible.flush()
    if (rest) send({ content: rest })

    let needProfile: string[] = []
    try {
      const narrative = cleanNarrative(text)
      const suggestions = filterSuggestions(parseSuggestions(text), `${request.knownText}\n${narrative}`)
      const decided = [...telling, ...asMechanics(party?.events ?? [])]
      const mechanics = decided.length > 0 ? decided : null

      // Saved here rather than by the browser, so a reload in the middle of
      // a reply neither loses it nor stores it twice.
      let saved: 'new' | 'already' | 'failed' = 'new'
      let messageId: string | null = null
      if (session_id && narrative) ({ saved, id: messageId } = await saveReply(session_id, campaign_id, narrative, { suggested_actions: suggestions }, { turn_id: turnId ?? null, mechanics }))
      if (saved === 'failed') send({ saveFailed: true })
      if (messageId) send({ saved: { id: messageId } })
      if (suggestions.length > 0) send({ suggestions })
      if (mechanics) send({ mechanics })

      const raw = parseGameState(text)
      if (saved !== 'already') {
        const changes = [...telling.flatMap((t) => t.changes ?? []), ...party?.changes ?? []]
        if (raw && !engine) {
          const { data: sheet } = raw.combatStart ? await supabaseAdmin.from('character_sheets').select('*').eq('campaign_id', campaign_id).maybeSingle() : { data: null }
          completeFight(raw as Raw, object(sheet?.data))
          // Only the rules change a companion's health, never the storyteller.
          const companions = await companionIds(campaign)
          for (const key of ['combatDamage', 'combatHealing', 'conditionsApplied', 'conditionsLifted'] as const) if (Array.isArray(raw[key])) Object.assign(raw, { [key]: (raw[key] as { target?: string }[]).filter((x) => !companions.some((id) => id === x?.target || id.slice(0, 8) === x?.target)) })
        }
        const reported = raw && Object.fromEntries(game.fields.flatMap((key) => (raw[key] !== undefined ? [[key, raw[key]]] : []))) as GameState | null
        if (reported) {
          // Rewards in this game go through an offer, never straight into a bag.
          if (engine && reported.questUpdate) delete reported.questUpdate.reward
          if (!engine) send({ gameState: toPlayerGameState(reported) })
          const before = await takeSnapshot(campaign_id)
          await processGameState(reported, campaign_id, session_id, { narrative, messageId })
          changes.push(...worldChanges(before, await takeSnapshot(campaign_id), clueIn(reported.memoryUpdate)))
        }
        const { data: fresh } = await supabaseAdmin.from('campaigns').select('*').eq('id', campaign_id).single()
        const now = (fresh ?? campaign) as Campaign
        if (engine) {
          changes.push(...await boostPartner(now, turn, raw as Raw | null, await loadGame(campaign)))
          const moved = reported?.locationUpdate && (!reported.locationUpdate.status || reported.locationUpdate.status === 'visited') ? reported.locationUpdate.type : undefined
          let notes: unknown[] = []
          let motif: string | undefined
          let own: Change[] = []
          const row = await changeGame(campaign, (current) => {
            const result = engine.afterReply(now, current, raw as Record<string, unknown> | null, saved === 'failed' ? [] : telling.map((t) => t.id), moved)
            notes = result.notes
            motif = result.motif
            own = engine.changes(current, result.row)
            return result.row
          })
          if (isMotif(motif) && motif !== campaign.scene_motif) await supabaseAdmin.from('campaigns').update({ scene_motif: motif }).eq('id', campaign_id)
          if (row) send({ game: engine.view(now, row) })
          for (const note of notes) send({ ruleNote: note })
          changes.push(...own)
        }
        const after = await partyAfterReply(now, turn, raw as Raw | null, saved === 'failed' ? [] : party?.told ?? [])
        if (after) {
          changes.push(...after.changes)
          for (const note of after.notes) send({ ruleNote: { text: note.text, page: note.page } })
          needProfile = after.needProfile
          const settled = engine ? await settleParty(now, session_id ?? null) : null
          if (settled?.game && engine) { send({ game: engine.view(now, settled.game) }); changes.push(...settled.changes) }
          send({ party: await partyView(now) })
        }
        const shown = mergeChanges(changes)
        if (messageId && shown.length > 0) {
          send({ changes: shown })
          // Before migration 020 there is no column: the list is then gone after a reload.
          await supabaseAdmin.from('messages').update({ changes: shown }).eq('id', messageId)
        }
      }
    } catch (err) {
      console.error('Could not finish turn:', err instanceof Error ? err.message : err)
      send({ saveFailed: true })
    }
    // The player can go on reading and writing. The connection stays open a
    // little longer, because the server may be stopped when it closes.
    done()
    // Someone new gets their numbers once. The page asks again until they are there.
    for (const id of needProfile) await ensureProfile({ ...turn, campaign, game, provider, context }, id).catch((err) => console.error('Could not make a profile:', err instanceof Error ? err.message : 'unknown'))
    if (session_id) await updateSceneMemory({ sessionId: session_id, budget, provider, narrator: game.narrator, language, context })
    res.end()
  } catch (err) {
    const tooLong = err instanceof TooLong
    const text = err instanceof Error ? err.message : 'Unknown error'
    if (!tooLong) console.error('Chat error:', text)
    if (!res.headersSent) res.status(tooLong ? 413 : 500).json(tooLong ? { error: 'The message is too long', code: 'too_long' } : { error: text })
    else {
      send({ error: text })
      res.end()
    }
  } finally {
    if (turnKey) inProgress.delete(turnKey)
  }
})

async function saveReply(sessionId: string, campaignId: string, content: string, suggested: { suggested_actions: string[] }, turn: { turn_id: string | null; mechanics: unknown }): Promise<{ saved: 'new' | 'already' | 'failed'; id: string | null }> {
  const { data: session } = await supabaseAdmin.from('sessions').select('id, campaign_id').eq('id', sessionId).maybeSingle()
  if (!session || session.campaign_id !== campaignId) return { saved: 'failed', id: null }

  const insert = (row: Record<string, unknown>) => supabaseAdmin.from('messages').insert(row).select('id').single()
  const row = { session_id: sessionId, campaign_id: campaignId, role: 'assistant', content }
  // Newest columns first, then those from migration 018, then none of them.
  const { data, error } = await writeWithOptional({ ...row, ...suggested }, turn, async (full) => {
    const result = await insert(full)
    return result.error && !('turn_id' in full) ? writeWithOptional(row, suggested, insert) : result
  })
  if (error?.code === '23505') return { saved: 'already', id: null }
  if (error) console.error('Could not save reply:', error.message)
  return error ? { saved: 'failed', id: null } : { saved: 'new', id: data!.id }
}

