// Writes what the model reports after a turn: world, people, quests and, for
// D&D, the character. The caller has already removed fields the game does not use.
import { supabaseAdmin } from '../lib/supabase-admin'
import { drawLocation } from './auto-images'
import { recordAppearance } from './portraits'
import { loadNpcs, recordNpcInteraction, recordNpcMet } from './npc-memory'
import { applyThreadUpdates, type ThreadUpdate } from './story-threads'

/** Everything else in the gamestate block is for the server and the DM only. */
const PLAYER_FIELDS = [
  'hpChange', 'conditionsApplied', 'conditionsLifted', 'lootFound', 'currencyFound', 'timeAdvance', 'xpGained',
  'combatStart', 'combatEnd', 'combatDamage', 'combatHealing', 'spellSlotUsed', 'deathSaveResult',
  'restType', 'hitDiceUsed', 'levelUp', 'audio',
] as const

export function toPlayerGameState(gs: GameState): Partial<GameState> {
  return Object.fromEntries(PLAYER_FIELDS.filter((key) => gs[key] !== undefined).map((key) => [key, gs[key]]))
}

/** What the model may write in the gamestate block. Each game allows its own part of it. */
export interface GameState {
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
    /** Only what the player has been told they can see. */
    appearance?: string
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

export function parseGameState(text: string): GameState | null {
  const match = text.match(/```gamestate\s*\n([\s\S]*?)\n```/)
  if (!match) return null
  try {
    const parsed: unknown = JSON.parse(match[1])
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed as GameState : null
  } catch {
    return null
  }
}

export async function processGameState(
  gs: GameState,
  campaignId: string,
  sessionId?: string,
  source?: { narrative: string; messageId: string | null },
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
    const memoryContent = gs.memoryUpdate.replace(/^\[(plot|npc|world|character|item|clue)\]\s*/i, '')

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
    // Chapter and story time, so the history can be read in the order it was played.
    const { data: now } = await supabaseAdmin.from('campaigns').select('world_day, world_hour').eq('id', campaignId).maybeSingle()
    const logged = (text: string) => ({ timestamp: new Date().toISOString(), text, ...(sessionId && { session_id: sessionId }), ...(now?.world_day != null && { day: now.world_day, hour: now.world_hour }) })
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
        ? [...prevUpdates, logged(gs.questUpdate.update)]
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
        ? [logged(gs.questUpdate.update)]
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
        void drawLocation(newLoc)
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
      // Meeting someone never makes a picture. The player asks for it when they want one.
      const id = await recordNpcMet(gs.npcMet, ctx)
      if (id && source) await recordAppearance({ campaignId, npcId: id, text: gs.npcMet.appearance, narrative: source.narrative, messageId: source.messageId })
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
