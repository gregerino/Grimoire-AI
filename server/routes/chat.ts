import { Router, Request, Response } from 'express'
import crypto from 'crypto'
import OpenAI from 'openai'
import { supabaseAdmin } from '../lib/supabase-admin'
import { withRetry } from '../lib/retry'
import { requireCampaignOwner } from '../lib/auth'
import { anthropic, openai, OPENAI_MODEL, resolveProvider } from '../lib/ai-provider'
import { ControlBlockFilter } from '../lib/stream-filter'
import { writeWithOptional } from '../lib/optional-columns'
import { buildSystemPrompt, MAX_HISTORY_MESSAGES, MAX_RESPONSE_TOKENS, type WorldContext } from '../prompts/dm-system'
import { applyThreadUpdates, loadThreads, threadPromptBlock, type ThreadUpdate } from '../services/story-threads'
import { loadNpcMemories, loadNpcs, npcPromptBlock, recordNpcInteraction, recordNpcMet } from '../services/npc-memory'
import { cleanNarrative } from '../../src/lib/narrative'
import { filterSuggestions, parseSuggestions } from '../../src/lib/suggestions'
import type { Campaign, AiProvider } from '../../src/types/database'

export const chatRoutes = Router()

type OnText = (text: string) => void
type OnEnd = () => void
type OnError = (err: Error) => void

interface StreamOpts {
  systemPrompt: string
  messages: { role: 'user' | 'assistant'; content: string }[]
  onText: OnText
  onEnd: OnEnd
  onError: OnError
}

function streamClaude({ systemPrompt, messages, onText, onEnd, onError }: StreamOpts) {
  const stream = anthropic.messages.stream({
    model: 'claude-sonnet-4-6',
    max_tokens: MAX_RESPONSE_TOKENS,
    temperature: 1,
    system: systemPrompt,
    messages,
  })
  stream.on('text', onText)
  stream.on('end', onEnd)
  stream.on('error', onError)
}

function streamOpenAI({ systemPrompt, messages, onText, onEnd, onError }: StreamOpts) {
  const openaiMessages: OpenAI.ChatCompletionMessageParam[] = [
    { role: 'system', content: systemPrompt },
    ...messages,
  ]

  ;(async () => {
    try {
      const stream = await openai.chat.completions.create({
        model: OPENAI_MODEL,
        messages: openaiMessages,
        stream: true,
        max_completion_tokens: MAX_RESPONSE_TOKENS,
      })

      for await (const chunk of stream) {
        const content = chunk.choices[0]?.delta?.content
        if (content) onText(content)
      }
      onEnd()
    } catch (err) {
      onError(err instanceof Error ? err : new Error(String(err)))
    }
  })()
}

chatRoutes.post('/', async (req: Request, res: Response) => {
  try {
    const { message, campaign_id, session_id, history = [], provider: overrideProvider, ttsLanguage } = req.body

    if (!message || !campaign_id) {
      res.status(400).json({ error: 'Missing message or campaign_id' })
      return
    }

    // Before anything is read, and before a paid model can be called.
    const userId = await requireCampaignOwner(req, res, String(campaign_id))
    if (!userId) return

    const [campaignResult, ragResults, memoriesResult, locationsResult, factionsResult, reputationsResult, questsResult, npcs, npcMemories, threads, lastScene] = await Promise.all([
      supabaseAdmin
        .from('campaigns')
        .select('*')
        .eq('id', campaign_id)
        .single(),
      getRAGContext(message, campaign_id, userId),
      supabaseAdmin
        .from('campaign_memories')
        .select('content, category, importance')
        .eq('campaign_id', campaign_id)
        .order('created_at', { ascending: false })
        .limit(20),
      supabaseAdmin
        .from('world_locations')
        .select('id, name, type, description, discovered')
        .eq('campaign_id', campaign_id)
        .eq('discovered', true),
      supabaseAdmin
        .from('factions')
        .select('id, name')
        .eq('campaign_id', campaign_id),
      supabaseAdmin
        .from('faction_reputation')
        .select('faction_id, score')
        .eq('campaign_id', campaign_id),
      supabaseAdmin
        .from('quests')
        .select('title, status, description, priority')
        .eq('campaign_id', campaign_id)
        .in('status', ['rumor', 'active']),
      loadNpcs(campaign_id),
      loadNpcMemories(campaign_id),
      loadThreads(campaign_id),
      history.length === 0 ? getLastScene(campaign_id, session_id) : Promise.resolve(''),
    ])

    const campaign = campaignResult.data as Campaign | null
    const memories = (memoriesResult.data || []).map(
      (m: { content: string; category?: string; importance?: string }) => {
        const prefix = m.category ? `[${m.category}${m.importance === 'high' ? ' ★' : ''}] ` : ''
        return prefix + m.content
      },
    )

    const locations = locationsResult.data || []
    const factions = factionsResult.data || []
    const reputations = reputationsResult.data || []

    const tierFromScore = (score: number) => {
      if (score <= 10) return 'enemy'
      if (score <= 25) return 'unfriendly'
      if (score <= 50) return 'neutral'
      if (score <= 70) return 'friendly'
      if (score <= 90) return 'honored'
      return 'exalted'
    }

    const currentLoc = campaign?.current_location_id
      ? locations.find((l: { id: string }) => l.id === campaign.current_location_id) || null
      : null

    const activeQuests = (questsResult.data || []) as Array<{ title: string; status: string; description: string | null; priority?: string }>

    const resolveTimeOfDay = (h: number) =>
      h >= 5 && h < 7 ? 'dawn' : h >= 7 && h < 10 ? 'morning' : h >= 10 && h < 14 ? 'midday'
        : h >= 14 && h < 17 ? 'afternoon' : h >= 17 && h < 19 ? 'dusk' : h >= 19 && h < 21 ? 'evening'
        : (h >= 21 || h < 1) ? 'night' : 'midnight'

    const worldContext: WorldContext = {
      worldTime: campaign ? { day: campaign.world_day ?? 1, hour: campaign.world_hour ?? 8, timeOfDay: resolveTimeOfDay(campaign.world_hour ?? 8) } : undefined,
      currentLocation: currentLoc ? { name: currentLoc.name, type: currentLoc.type, description: currentLoc.description } : null,
      factionReputations: factions.map((f: { id: string; name: string }) => {
        const rep = reputations.find((r: { faction_id: string }) => r.faction_id === f.id)
        const score = rep?.score ?? 50
        return { name: f.name, score, tier: tierFromScore(score) }
      }),
      discoveredLocations: locations.map((l: { name: string }) => l.name),
      activeQuests: activeQuests.map((q) => ({ title: q.title, status: q.status, description: q.description, personal: q.priority === 'personal' })),
    }

    const campaignProvider: AiProvider =
      overrideProvider === 'openai' || overrideProvider === 'claude'
        ? overrideProvider
        : campaign?.ai_provider ?? 'claude'
    const provider = resolveProvider(userId, campaignProvider)

    let activeConditions: string[] = []
    if (campaign) {
      const { data: sheet } = await supabaseAdmin
        .from('character_sheets')
        .select('data')
        .eq('campaign_id', campaign_id)
        .single()
      if (sheet?.data) {
        activeConditions = ((sheet.data as Record<string, unknown>).activeConditions as string[]) ?? []
      }
    }

    const trimmedHistory: { role: string; content: string }[] = history.slice(-MAX_HISTORY_MESSAGES)
    const seenText = [lastScene, ...trimmedHistory.map((h) => h.content), message].join('\n')
    const worldDay = campaign?.world_day ?? 1
    const continuity = [
      npcPromptBlock(npcs, npcMemories, {
        locationId: campaign?.current_location_id ?? null,
        recentText: seenText.slice(-6000),
      }),
      threadPromptBlock(threads, worldDay, new Map(npcs.map((n) => [n.id, n.name]))),
      lastScene && `[WHERE THE STORY LEFT OFF: continue from here, do not introduce the character or the campaign again]\n${lastScene}\n[END]`,
    ].filter((block): block is string => !!block)

    const systemPrompt = buildSystemPrompt(campaign, ragResults, memories, activeConditions, ttsLanguage, worldContext, continuity)

    const chatMessages = [
      ...trimmedHistory.map((h: { role: string; content: string }) => ({
        role: h.role as 'user' | 'assistant',
        content: h.content,
      })),
      { role: 'user' as const, content: message },
    ]

    res.setHeader('Content-Type', 'text/event-stream')
    res.setHeader('Cache-Control', 'no-cache')
    res.setHeader('Connection', 'keep-alive')

    let fullResponse = ''
    let failed = false
    const visible = new ControlBlockFilter()
    const send = (payload: unknown) => {
      if (!res.writableEnded) res.write(`data: ${JSON.stringify(payload)}\n\n`)
    }

    const streamFn = provider === 'openai' ? streamOpenAI : streamClaude

    streamFn({
      systemPrompt,
      messages: chatMessages,
      onText(text) {
        fullResponse += text
        // The raw reply contains DM-only blocks. Only the story is streamed.
        const shown = visible.push(text)
        if (shown) send({ content: shown })
      },
      async onEnd() {
        // The Claude SDK emits "end" after "error" too.
        if (failed) return
        try {
          const rest = visible.flush()
          if (rest) send({ content: rest })

          const narrative = cleanNarrative(fullResponse)
          const knownText = [
            seenText, narrative, campaign?.character_name ?? '',
            ...npcs.map((n) => n.name),
            ...(worldContext.discoveredLocations ?? []),
            ...activeQuests.map((q) => q.title),
          ].join('\n')
          const suggestions = filterSuggestions(parseSuggestions(fullResponse), knownText)

          // Saved here rather than by the browser, so a reload in the middle of
          // a reply neither loses it nor stores it twice.
          if (session_id && narrative) {
            const saved = await saveReply(session_id, campaign_id, narrative, suggestions)
            if (!saved) send({ saveFailed: true })
          }
          if (suggestions.length > 0) send({ suggestions })

          const speechSegments = parseSpeechSegments(fullResponse)
          if (speechSegments) send({ speechSegments })

          const gameState = parseGameState(fullResponse)
          if (gameState) {
            send({ gameState: toPlayerGameState(gameState) })
            await processGameState(gameState, campaign_id, session_id)
          }
        } catch (err) {
          console.error('Could not finish turn:', err instanceof Error ? err.message : err)
          send({ saveFailed: true })
        }
        if (!res.writableEnded) {
          res.write('data: [DONE]\n\n')
          res.end()
        }
      },
      onError(error) {
        failed = true
        const msg = error.message || 'Stream error'
        console.error(`${provider} stream error:`, msg)
        if (!res.writableEnded) {
          send({ error: msg })
          res.end()
        }
      },
    })
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error'
    console.error('Chat error:', message)
    if (!res.headersSent) {
      res.status(500).json({ error: message })
    } else {
      res.write(`data: ${JSON.stringify({ error: message })}\n\n`)
      res.end()
    }
  }
})

async function saveReply(sessionId: string, campaignId: string, content: string, suggestions: string[]): Promise<boolean> {
  const { data: session } = await supabaseAdmin
    .from('sessions')
    .select('id, campaign_id')
    .eq('id', sessionId)
    .maybeSingle()
  if (!session || session.campaign_id !== campaignId) return false

  const { error } = await writeWithOptional(
    { session_id: sessionId, campaign_id: campaignId, role: 'assistant', content },
    { suggested_actions: suggestions },
    (row) => supabaseAdmin.from('messages').insert(row),
  )
  if (error) console.error('Could not save reply:', error.message)
  return !error
}

/** The end of the previous session, for the first message of a new one. */
async function getLastScene(campaignId: string, currentSessionId?: string): Promise<string> {
  const { data } = await supabaseAdmin
    .from('messages')
    .select('session_id, role, content')
    .eq('campaign_id', campaignId)
    .order('created_at', { ascending: false })
    .limit(8)
  return ((data ?? []) as { session_id: string; role: string; content: string }[])
    .filter((m) => m.session_id !== currentSessionId)
    .slice(0, 6)
    .reverse()
    .map((m) => `${m.role === 'user' ? 'PLAYER' : 'DM'}: ${m.content.slice(0, 1500)}`)
    .join('\n\n')
}

/** Everything else in the gamestate block is for the server and the DM only. */
const PLAYER_FIELDS = [
  'hpChange', 'conditionsApplied', 'conditionsLifted', 'lootFound', 'currencyFound', 'timeAdvance', 'xpGained',
  'combatStart', 'combatEnd', 'combatDamage', 'combatHealing', 'spellSlotUsed', 'deathSaveResult',
  'restType', 'hitDiceUsed', 'levelUp', 'audio',
] as const

function toPlayerGameState(gs: GameState): Partial<GameState> {
  return Object.fromEntries(PLAYER_FIELDS.filter((key) => gs[key] !== undefined).map((key) => [key, gs[key]]))
}

async function getRAGContext(
  query: string,
  campaignId: string,
  userId?: string,
): Promise<string> {
  try {
    const embeddingResponse = await withRetry(
      () => openai.embeddings.create({
        model: 'text-embedding-3-small',
        input: query,
      }),
      { maxRetries: 2, timeoutMs: 15_000 },
    )
    const queryEmbedding = embeddingResponse.data[0].embedding

    const rpcName = userId ? 'match_documents_with_rulebooks' : 'match_documents'
    const rpcParams = userId
      ? {
          query_embedding: JSON.stringify(queryEmbedding),
          match_campaign_id: campaignId,
          match_user_id: userId,
          match_count: 8,
        }
      : {
          query_embedding: JSON.stringify(queryEmbedding),
          match_campaign_id: campaignId,
          match_count: 5,
        }

    const { data: ragResults } = await supabaseAdmin.rpc(rpcName, rpcParams)

    if (!ragResults || ragResults.length === 0) return ''

    return ragResults
      .filter((r: { similarity: number }) => r.similarity > 0.3)
      .map((r: { content: string }) => r.content)
      .join('\n\n---\n\n')
  } catch {
    return ''
  }
}

interface GameState {
  hpChange?: number
  conditionsAdded?: string[]
  conditionsRemoved?: string[]
  lootFound?: {
    name: string
    category: string
    description?: string
    rarity?: string
    weight?: number
    value_gp?: number
    value_sp?: number
    value_cp?: number
    properties?: Record<string, unknown>
  }[]
  currencyFound?: { gp?: number; sp?: number; cp?: number }
  timeAdvance?: number
  storyThreads?: ThreadUpdate[]
  xpGained?: number
  memoryUpdate?: string
  locationChange?: string
  chaosFactor?: number
  npcMet?: {
    npcId?: string
    name: string
    race?: string
    disposition: string
    description?: string
  } | null
  questUpdate?: {
    title: string
    status: string
    description?: string
    sourceNpcName?: string
    targetLocationName?: string
    reward?: {
      gp?: number
      items?: string[]
      reputation?: { factionName: string; change: number }
      narrative?: string
    }
    update?: string
  } | null
  combatStart?: {
    enemies: Array<{
      name: string
      initiative: number
      hp: { current: number; max: number }
      ac: number
    }>
    playerInitiative?: number
  }
  combatEnd?: boolean
  combatDamage?: Array<{ target: string; amount: number; type?: string }>
  combatHealing?: Array<{ target: string; amount: number }>
  conditionsApplied?: Array<{ target: string; condition: string }>
  conditionsLifted?: Array<{ target: string; condition: string }>
  spellSlotUsed?: { level: number }
  deathSaveResult?: { roll: number }
  restType?: 'short' | 'long'
  hitDiceUsed?: number
  levelUp?: boolean
  speech?: Array<{ speaker: string; text: string }>
  audio?: {
    ambient?: string
    music?: string
    sfx?: string[]
  }
  locationUpdate?: {
    name: string
    type: 'region' | 'city' | 'dungeon' | 'wilderness' | 'building' | 'forest' | 'ruin' | 'sea' | 'fort' | 'temple' | 'village'
    status?: 'undiscovered' | 'known' | 'visited' | 'completed'
    description?: string
    parentName?: string
    terrain?: string
    coordinates?: { x: number; y: number }
    discovered?: boolean
    connectedTo?: string[]
  }
  reputationChange?: {
    factionName: string
    change: number
    reason?: string
  }
  factionMet?: {
    name: string
    description?: string
    alignment?: string
  }
  npcInteraction?: {
    npcId?: string
    npcName: string
    type: 'conversation' | 'combat' | 'trade' | 'quest' | 'other'
    summary: string
    sentiment?: 'positive' | 'negative' | 'neutral'
  }
  travelStart?: {
    from: string
    to: string
    terrain?: string
    dangerLevel?: number
  }
}

export function parseSpeechSegments(text: string): Array<{ speaker: string; text: string }> | null {
  const match = text.match(/```speech\s*\n([\s\S]*?)\n```/)
  if (!match) return null
  try {
    const parsed = JSON.parse(match[1])
    if (Array.isArray(parsed) && parsed.length > 0) return parsed
    return null
  } catch {
    return null
  }
}

export function parseGameState(text: string): GameState | null {
  const match = text.match(/```gamestate\s*\n([\s\S]*?)\n```/)
  if (!match) return null
  try {
    return JSON.parse(match[1])
  } catch {
    return null
  }
}

export async function processGameState(
  gs: GameState,
  campaignId: string,
  sessionId?: string,
): Promise<void> {
  const updates: Record<string, unknown> = {}

  if (gs.chaosFactor) {
    const { data: campaign } = await supabaseAdmin
      .from('campaigns')
      .select('chaos_factor')
      .eq('id', campaignId)
      .single()
    if (campaign) {
      const newChaos = Math.max(1, Math.min(9, campaign.chaos_factor + gs.chaosFactor))
      updates.chaos_factor = newChaos
    }
  }

  if (gs.levelUp) {
    const { data: campaign } = await supabaseAdmin
      .from('campaigns')
      .select('character_level')
      .eq('id', campaignId)
      .single()
    if (campaign) {
      updates.character_level = (campaign.character_level || 1) + 1
    }
  }

  if (gs.hpChange && gs.hpChange !== 0) {
    const { data: campaign } = await supabaseAdmin
      .from('campaigns')
      .select('current_hp')
      .eq('id', campaignId)
      .single()
    if (campaign?.current_hp != null) {
      updates.current_hp = campaign.current_hp + gs.hpChange
    }
  }

  if (gs.timeAdvance && gs.timeAdvance > 0) {
    const { data: campaign } = await supabaseAdmin
      .from('campaigns')
      .select('world_day, world_hour')
      .eq('id', campaignId)
      .single()
    if (campaign) {
      const hours = (campaign.world_hour ?? 8) + Math.round(gs.timeAdvance)
      updates.world_day = (campaign.world_day ?? 1) + Math.floor(hours / 24)
      updates.world_hour = hours % 24
    }
  }

  if (Object.keys(updates).length > 0) {
    await supabaseAdmin
      .from('campaigns')
      .update(updates)
      .eq('id', campaignId)
  }

  if (gs.memoryUpdate) {
    const memoryCategory = gs.memoryUpdate.startsWith('[')
      ? gs.memoryUpdate.match(/^\[(plot|npc|world|character|item)\]/i)?.[1]?.toLowerCase() || 'plot'
      : 'plot'
    const memoryContent = gs.memoryUpdate.replace(/^\[(plot|npc|world|character|item)\]\s*/i, '')

    await supabaseAdmin.from('campaign_memories').insert({
      campaign_id: campaignId,
      session_id: sessionId || null,
      content: memoryContent,
      category: memoryCategory,
      importance: 'medium',
      source: 'ai',
    })
  }

  if (gs.questUpdate) {
    const { data: existing } = await supabaseAdmin
      .from('quests')
      .select('id, updates, status, priority')
      .eq('campaign_id', campaignId)
      .eq('title', gs.questUpdate.title)
      .single()

    let sourceNpcId: string | null = null
    if (gs.questUpdate.sourceNpcName) {
      const { data: npc } = await supabaseAdmin
        .from('npcs')
        .select('id')
        .eq('campaign_id', campaignId)
        .eq('name', gs.questUpdate.sourceNpcName)
        .single()
      sourceNpcId = npc?.id ?? null
    }

    let targetLocationId: string | null = null
    if (gs.questUpdate.targetLocationName) {
      const { data: loc } = await supabaseAdmin
        .from('world_locations')
        .select('id')
        .eq('campaign_id', campaignId)
        .eq('name', gs.questUpdate.targetLocationName)
        .single()
      targetLocationId = loc?.id ?? null
    }

    let reward = null
    if (gs.questUpdate.reward) {
      const r = gs.questUpdate.reward
      let repData = null
      if (r.reputation) {
        const { data: faction } = await supabaseAdmin
          .from('factions')
          .select('id')
          .eq('campaign_id', campaignId)
          .eq('name', r.reputation.factionName)
          .single()
        if (faction) repData = { factionId: faction.id, change: r.reputation.change }
      }
      reward = {
        ...(r.gp != null && { gp: r.gp }),
        ...(r.items && { items: r.items }),
        ...(repData && { reputation: repData }),
        ...(r.narrative && { narrative: r.narrative }),
      }
    }

    if (existing) {
      const prevUpdates = (existing.updates as Array<{ timestamp: string; text: string }>) || []
      const newUpdate = gs.questUpdate.update
        ? [...prevUpdates, { timestamp: new Date().toISOString(), text: gs.questUpdate.update }]
        : prevUpdates

      // The player owns personal goals: the DM may add to the log, nothing else.
      const isPersonal = existing.priority === 'personal'
      const questPatch: Record<string, unknown> = isPersonal
        ? { updates: newUpdate }
        : { status: gs.questUpdate.status, updates: newUpdate }
      if (!isPersonal && gs.questUpdate.description) questPatch.description = gs.questUpdate.description
      if (sourceNpcId) questPatch.source_npc_id = sourceNpcId
      if (targetLocationId) questPatch.target_location_id = targetLocationId
      if (reward && Object.keys(reward).length > 0) questPatch.reward = reward
      if (!isPersonal && (gs.questUpdate.status === 'completed' || gs.questUpdate.status === 'failed')) {
        questPatch.completed_at = new Date().toISOString()
      }

      await supabaseAdmin
        .from('quests')
        .update(questPatch)
        .eq('id', existing.id)
    } else {
      const initialUpdates = gs.questUpdate.update
        ? [{ timestamp: new Date().toISOString(), text: gs.questUpdate.update }]
        : []

      await supabaseAdmin.from('quests').insert({
        campaign_id: campaignId,
        title: gs.questUpdate.title,
        description: gs.questUpdate.description || null,
        status: gs.questUpdate.status || 'rumor',
        source_npc_id: sourceNpcId,
        target_location_id: targetLocationId,
        reward: reward && Object.keys(reward).length > 0 ? reward : null,
        updates: initialUpdates,
      })
    }
  }

  if (gs.lootFound && gs.lootFound.length > 0) {
    const items = gs.lootFound.map((item) => ({
      campaign_id: campaignId,
      name: item.name,
      description: item.description || null,
      category: item.category || 'other',
      rarity: item.rarity || 'common',
      weight: item.weight || 0,
      value_gp: item.value_gp || 0,
      value_sp: item.value_sp || 0,
      value_cp: item.value_cp || 0,
      properties: item.properties || {},
      quantity: 1,
    }))
    const { error } = await supabaseAdmin.from('inventory_items').insert(items)
    if (error) console.error('Could not save loot:', error.message)
  }

  if (gs.currencyFound) {
    const { gp = 0, sp = 0, cp = 0 } = gs.currencyFound
    if (gp > 0 || sp > 0 || cp > 0) {
      const { data: purse } = await supabaseAdmin
        .from('campaign_currency')
        .select('gp, sp, cp')
        .eq('campaign_id', campaignId)
        .maybeSingle()
      await supabaseAdmin.from('campaign_currency').upsert(
        {
          campaign_id: campaignId,
          gp: (purse?.gp ?? 0) + gp,
          sp: (purse?.sp ?? 0) + sp,
          cp: (purse?.cp ?? 0) + cp,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'campaign_id' },
      )
    }
  }

  if (gs.spellSlotUsed) {
    const { data: sheet } = await supabaseAdmin
      .from('character_sheets')
      .select('data')
      .eq('campaign_id', campaignId)
      .single()

    if (sheet?.data) {
      const charData = sheet.data as Record<string, unknown>
      const slots = charData.spellSlots as Record<string, { used: number; max: number }> | undefined
      const level = String(gs.spellSlotUsed.level)
      if (slots?.[level] && slots[level].used < slots[level].max) {
        slots[level].used += 1
        await supabaseAdmin
          .from('character_sheets')
          .update({ data: charData, updated_at: new Date().toISOString() })
          .eq('campaign_id', campaignId)
      }
    }
  }

  if (gs.hpChange && gs.hpChange !== 0) {
    const { data: sheet } = await supabaseAdmin
      .from('character_sheets')
      .select('data')
      .eq('campaign_id', campaignId)
      .single()

    if (sheet?.data) {
      const charData = sheet.data as Record<string, unknown>
      const hp = charData.hp as { current: number; max: number; temp: number } | undefined
      if (hp) {
        hp.current = Math.max(0, Math.min(hp.max, hp.current + gs.hpChange))
        await supabaseAdmin
          .from('character_sheets')
          .update({ data: charData, updated_at: new Date().toISOString() })
          .eq('campaign_id', campaignId)
      }
    }
  }

  if (gs.conditionsApplied || gs.conditionsLifted) {
    const { data: sheet } = await supabaseAdmin
      .from('character_sheets')
      .select('data')
      .eq('campaign_id', campaignId)
      .single()

    if (sheet?.data) {
      const charData = sheet.data as Record<string, unknown>
      let conditions = (charData.activeConditions as string[] | undefined) ?? []

      for (const c of gs.conditionsApplied ?? []) {
        if (c.target === 'player' && !conditions.includes(c.condition)) {
          conditions.push(c.condition)
        }
      }
      for (const c of gs.conditionsLifted ?? []) {
        if (c.target === 'player') {
          conditions = conditions.filter((cond) => cond !== c.condition)
        }
      }

      charData.activeConditions = conditions
      await supabaseAdmin
        .from('character_sheets')
        .update({ data: charData, updated_at: new Date().toISOString() })
        .eq('campaign_id', campaignId)
    }
  }

  let resolvedLocationId: string | null = null

  if (gs.locationUpdate) {
    const loc = gs.locationUpdate
    const { data: existing } = await supabaseAdmin
      .from('world_locations')
      .select('id, visit_count')
      .eq('campaign_id', campaignId)
      .eq('name', loc.name)
      .single()

    if (existing) {
      resolvedLocationId = existing.id
      const resolvedStatus = loc.status || 'visited'
      const locUpdates: Record<string, unknown> = {
        discovered: resolvedStatus !== 'undiscovered',
        visit_count: resolvedStatus === 'visited' ? existing.visit_count + 1 : existing.visit_count,
        status: resolvedStatus,
      }
      if (loc.description) locUpdates.description = loc.description
      if (loc.terrain) locUpdates.terrain = loc.terrain
      if (loc.type) locUpdates.type = loc.type
      await supabaseAdmin
        .from('world_locations')
        .update(locUpdates)
        .eq('id', existing.id)
    } else {
      let parentId: string | null = null
      if (loc.parentName) {
        const { data: parent } = await supabaseAdmin
          .from('world_locations')
          .select('id')
          .eq('campaign_id', campaignId)
          .eq('name', loc.parentName)
          .single()
        parentId = parent?.id ?? null
      }

      const coords = loc.coordinates ?? {
        x: Math.random() * 800 + 100,
        y: Math.random() * 600 + 100,
      }

      const resolvedStatus = loc.status || 'visited'

      const { data: newLoc } = await supabaseAdmin
        .from('world_locations')
        .insert({
          campaign_id: campaignId,
          name: loc.name,
          type: loc.type || 'building',
          status: resolvedStatus,
          parent_id: parentId,
          description: loc.description || null,
          discovered: resolvedStatus !== 'undiscovered',
          visit_count: resolvedStatus === 'visited' ? 1 : 0,
          coordinates_x: coords.x,
          coordinates_y: coords.y,
          terrain: loc.terrain || null,
        })
        .select('id, campaign_id, name, type, description')
        .single()

      if (newLoc) {
        resolvedLocationId = newLoc.id
        generateLocationImageAsync(newLoc)
      }
    }

    if (loc.connectedTo && resolvedLocationId) {
      for (const connName of loc.connectedTo) {
        const { data: connLoc } = await supabaseAdmin
          .from('world_locations')
          .select('id, connected_locations')
          .eq('campaign_id', campaignId)
          .eq('name', connName)
          .single()
        if (connLoc) {
          const connIds = connLoc.connected_locations as string[] || []
          if (!connIds.includes(resolvedLocationId)) {
            await supabaseAdmin
              .from('world_locations')
              .update({ connected_locations: [...connIds, resolvedLocationId] })
              .eq('id', connLoc.id)
          }
          const { data: thisLoc } = await supabaseAdmin
            .from('world_locations')
            .select('connected_locations')
            .eq('id', resolvedLocationId)
            .single()
          const thisConnIds = (thisLoc?.connected_locations as string[]) || []
          if (!thisConnIds.includes(connLoc.id)) {
            await supabaseAdmin
              .from('world_locations')
              .update({ connected_locations: [...thisConnIds, connLoc.id] })
              .eq('id', resolvedLocationId)
          }
        }
      }
    }

    // Hearing about a place ("known") does not move the player there.
    const isHere = !loc.status || loc.status === 'visited' || loc.status === 'completed'
    if (!isHere) resolvedLocationId = null
    if (resolvedLocationId) {
      await supabaseAdmin
        .from('campaigns')
        .update({ current_location_id: resolvedLocationId })
        .eq('id', campaignId)
    }
  }

  if (gs.factionMet) {
    const { data: existing } = await supabaseAdmin
      .from('factions')
      .select('id')
      .eq('campaign_id', campaignId)
      .eq('name', gs.factionMet.name)
      .single()

    if (!existing) {
      const { data: newFaction } = await supabaseAdmin
        .from('factions')
        .insert({
          campaign_id: campaignId,
          name: gs.factionMet.name,
          description: gs.factionMet.description || null,
          alignment: gs.factionMet.alignment || null,
        })
        .select('id')
        .single()

      if (newFaction) {
        await supabaseAdmin.from('faction_reputation').insert({
          campaign_id: campaignId,
          faction_id: newFaction.id,
          score: 50,
        })
      }
    }
  }

  if (gs.reputationChange) {
    const { data: faction } = await supabaseAdmin
      .from('factions')
      .select('id')
      .eq('campaign_id', campaignId)
      .eq('name', gs.reputationChange.factionName)
      .single()

    if (faction) {
      const { data: rep } = await supabaseAdmin
        .from('faction_reputation')
        .select('score')
        .eq('campaign_id', campaignId)
        .eq('faction_id', faction.id)
        .single()

      if (rep) {
        const newScore = Math.max(0, Math.min(100, rep.score + gs.reputationChange.change))
        await supabaseAdmin
          .from('faction_reputation')
          .update({ score: newScore })
          .eq('campaign_id', campaignId)
          .eq('faction_id', faction.id)
      }
    }
  }

  if (gs.npcMet || gs.npcInteraction) {
    const { data: campaign } = await supabaseAdmin
      .from('campaigns')
      .select('current_location_id')
      .eq('id', campaignId)
      .single()
    const ctx = { campaignId, sessionId, locationId: campaign?.current_location_id ?? null }

    if (gs.npcMet) {
      const created = await recordNpcMet(gs.npcMet, ctx)
      if (created) generateNpcPortraitAsync(created)
    }
    if (gs.npcInteraction) await recordNpcInteraction(gs.npcInteraction, ctx)
  }

  if (gs.storyThreads) {
    const [{ data: campaign }, npcs] = await Promise.all([
      supabaseAdmin.from('campaigns').select('world_day').eq('id', campaignId).single(),
      loadNpcs(campaignId),
    ])
    await applyThreadUpdates(gs.storyThreads, { campaignId, sessionId, worldDay: campaign?.world_day ?? 1, npcs })
  }

  if (gs.travelStart) {
    const [fromResult, toResult] = await Promise.all([
      supabaseAdmin
        .from('world_locations')
        .select('id')
        .eq('campaign_id', campaignId)
        .eq('name', gs.travelStart.from)
        .single(),
      supabaseAdmin
        .from('world_locations')
        .select('id')
        .eq('campaign_id', campaignId)
        .eq('name', gs.travelStart.to)
        .single(),
    ])

    await supabaseAdmin.from('travel_events').insert({
      campaign_id: campaignId,
      session_id: sessionId || null,
      from_location_id: fromResult.data?.id || null,
      to_location_id: toResult.data?.id || null,
    })
  }
}

function generateNpcPortraitAsync(npc: {
  id: string
  campaign_id: string
  name: string
  race?: string | null
  occupation?: string | null
  description?: string | null
}) {
  supabaseAdmin
    .from('campaigns')
    .select('image_generation_enabled')
    .eq('id', npc.campaign_id)
    .single()
    .then(async ({ data: camp }) => {
      if (!camp?.image_generation_enabled) return

      const parts = [`Fantasy character portrait of ${npc.name}`]
      if (npc.race || npc.occupation) {
        parts[0] += `, a ${[npc.race, npc.occupation].filter(Boolean).join(' ')}`
      }
      if (npc.description) parts.push(npc.description)
      parts.push('Style: detailed fantasy oil painting, dramatic lighting, dark background.')
      parts.push('Do not include any text, labels, or watermarks. Square format, bust portrait.')
      const prompt = parts.join('. ')
      const promptHash = crypto.createHash('sha256').update(prompt).digest('hex').slice(0, 16)

      try {
        const response = await withRetry(
          () => openai.images.generate({
            model: 'dall-e-3',
            prompt,
            n: 1,
            size: '1024x1024',
            quality: 'standard',
            response_format: 'b64_json',
          }),
          { maxRetries: 2, timeoutMs: 60_000 },
        )

        const b64 = response.data?.[0].b64_json
        if (!b64) return

        const buffer = Buffer.from(b64, 'base64')
        const storagePath = `${npc.campaign_id}/npc_portrait/${promptHash}.png`

        await supabaseAdmin.storage
          .from('generated-images')
          .upload(storagePath, buffer, { contentType: 'image/png', upsert: true })

        const { data: urlData } = supabaseAdmin.storage
          .from('generated-images')
          .getPublicUrl(storagePath)

        await supabaseAdmin.from('generated_images').upsert({
          campaign_id: npc.campaign_id,
          prompt_hash: promptHash,
          image_type: 'npc_portrait',
          storage_path: storagePath,
          public_url: urlData.publicUrl,
        }, { onConflict: 'campaign_id,prompt_hash' })

        await supabaseAdmin
          .from('npcs')
          .update({ portrait_url: urlData.publicUrl })
          .eq('id', npc.id)
      } catch (err) {
        console.error('Auto portrait generation failed:', err instanceof Error ? err.message : err)
      }
    })
}

function generateLocationImageAsync(location: {
  id: string
  campaign_id: string
  name: string
  type: string
  description?: string | null
}) {
  const run = supabaseAdmin
    .from('campaigns')
    .select('image_generation_enabled')
    .eq('id', location.campaign_id)
    .single()
    .then(async ({ data: camp }) => {
      if (!camp?.image_generation_enabled) return

      const parts = [`Fantasy environment: ${location.name}`]
      if (location.description) parts.push(location.description)
      parts.push('Style: detailed fantasy concept art, atmospheric, cinematic lighting.')
      parts.push('Do not include any text, labels, or watermarks. Wide format landscape.')
      const prompt = parts.join('. ')
      const promptHash = crypto.createHash('sha256').update(prompt).digest('hex').slice(0, 16)

      try {
        const response = await withRetry(
          () => openai.images.generate({
            model: 'dall-e-3',
            prompt,
            n: 1,
            size: '1792x1024',
            quality: 'standard',
            response_format: 'b64_json',
          }),
          { maxRetries: 2, timeoutMs: 60_000 },
        )

        const b64 = response.data?.[0].b64_json
        if (!b64) return

        const buffer = Buffer.from(b64, 'base64')
        const storagePath = `${location.campaign_id}/location/${promptHash}.png`

        await supabaseAdmin.storage
          .from('generated-images')
          .upload(storagePath, buffer, { contentType: 'image/png', upsert: true })

        const { data: urlData } = supabaseAdmin.storage
          .from('generated-images')
          .getPublicUrl(storagePath)

        await supabaseAdmin.from('generated_images').upsert({
          campaign_id: location.campaign_id,
          prompt_hash: promptHash,
          image_type: 'location',
          storage_path: storagePath,
          public_url: urlData.publicUrl,
        }, { onConflict: 'campaign_id,prompt_hash' })

        await supabaseAdmin
          .from('world_locations')
          .update({ image_url: urlData.publicUrl })
          .eq('id', location.id)
      } catch (err) {
        console.error('Auto location image generation failed:', err instanceof Error ? err.message : err)
      }
    })
  void run
}
