import { supabaseAdmin } from '../lib/supabase-admin'
import { matchNpc, normalizeName, resolveMerged } from '../../src/lib/npc-match'
import type { Npc, NpcInteractionLog } from '../../src/types/database'

export type KnownNpc = Pick<Npc, 'id' | 'name' | 'disposition' | 'location_id' | 'is_alive' | 'merged_into'>

const MAX_PEOPLE = 10
const MAX_MEMORIES = 3

/** Selects every column so a database without migration 018 still answers. */
export async function loadNpcs(campaignId: string): Promise<KnownNpc[]> {
  const { data } = await supabaseAdmin
    .from('npcs')
    .select('*')
    .eq('campaign_id', campaignId)
  return (data as KnownNpc[] | null) ?? []
}

export async function loadNpcMemories(campaignId: string): Promise<NpcInteractionLog[]> {
  const { data } = await supabaseAdmin
    .from('npc_interaction_logs')
    .select('*')
    .eq('campaign_id', campaignId)
    .order('created_at', { ascending: false })
    .limit(80)
  return (data as NpcInteractionLog[] | null) ?? []
}

/**
 * Lists the people who matter right now, each with only their own memories, so
 * nobody in the story knows what was said to somebody else.
 */
export function npcPromptBlock(
  npcs: KnownNpc[],
  logs: NpcInteractionLog[],
  scene: { locationId: string | null; recentText: string },
  limit = MAX_PEOPLE,
): string {
  const text = ` ${normalizeName(scene.recentText)} `
  const active = npcs.filter((n) => !n.merged_into)
  const memoriesOf = (npc: KnownNpc) =>
    logs.filter((l) => {
      const owner = npcs.find((n) => n.id === l.npc_id)
      return owner && resolveMerged(owner, npcs).id === npc.id
    })

  const relevance = (npc: KnownNpc) => {
    const mentioned = normalizeName(npc.name).split(' ').some((w) => w.length > 2 && text.includes(` ${w} `))
    return (mentioned ? 4 : 0) + (scene.locationId && npc.location_id === scene.locationId ? 2 : 0) + (memoriesOf(npc).length ? 1 : 0)
  }

  const people = active
    .map((npc) => ({ npc, score: relevance(npc) }))
    .filter((p) => p.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
  if (people.length === 0) return ''

  const lines = people.map(({ npc }) => {
    const memories = memoriesOf(npc).slice(0, MAX_MEMORIES)
    const head = `- ${npc.name} [npc:${npc.id.slice(0, 8)}] (${npc.disposition}${npc.is_alive ? '' : ', dead'})`
    return [head, ...memories.map((m) => `  • ${m.summary}`)].join('\n')
  })

  return `[PEOPLE AND WHAT EACH OF THEM REMEMBERS]\n${lines.join('\n')}\n[END PEOPLE]`
}

export interface NpcMet { npcId?: string; name: string; race?: string; disposition?: string; description?: string }
export interface NpcInteraction {
  npcId?: string
  npcName: string
  type?: NpcInteractionLog['interaction_type']
  summary: string
  sentiment?: 'positive' | 'negative' | 'neutral'
}

const DISPOSITIONS = ['friendly', 'neutral', 'hostile']
const TYPES = ['conversation', 'combat', 'trade', 'quest', 'other']

async function askPlayer(
  campaignId: string,
  sessionId: string | undefined,
  name: string,
  candidateIds: string[],
  details: { met?: NpcMet; interaction?: NpcInteraction },
): Promise<void> {
  const { data: open } = await supabaseAdmin
    .from('npc_reviews')
    .select('*')
    .eq('campaign_id', campaignId)
    .eq('status', 'open')

  // Meeting someone twice must not ask the same question twice.
  const sameName = (open ?? []).find((r: { npc_name: string; interaction: unknown }) =>
    normalizeName(r.npc_name) === normalizeName(name) && (!details.interaction || !r.interaction))
  if (sameName) {
    if (details.interaction) {
      await supabaseAdmin.from('npc_reviews').update({ interaction: details.interaction }).eq('id', sameName.id)
    }
    return
  }

  const { error } = await supabaseAdmin.from('npc_reviews').insert({
    campaign_id: campaignId,
    session_id: sessionId ?? null,
    npc_name: name,
    candidate_ids: candidateIds,
    met: details.met ?? null,
    interaction: details.interaction ?? null,
  })
  if (error) console.error('Could not save NPC review:', error.message)
}

/** Returns the new NPC when one was created. */
export async function recordNpcMet(
  met: NpcMet,
  ctx: { campaignId: string; sessionId?: string; locationId: string | null },
): Promise<{ id: string; campaign_id: string; name: string; race: string | null; occupation: string | null; description: string | null } | null> {
  if (!met?.name?.trim()) return null
  const npcs = await loadNpcs(ctx.campaignId)
  const match = matchNpc(met.name, npcs, met.npcId)

  if (match.kind === 'match') {
    if (ctx.locationId) {
      await supabaseAdmin.from('npcs').update({ location_id: ctx.locationId }).eq('id', match.npc.id)
    }
    return null
  }
  if (match.kind === 'uncertain') {
    await askPlayer(ctx.campaignId, ctx.sessionId, met.name, match.candidates.map((c) => c.id), { met })
    return null
  }

  const { data } = await supabaseAdmin
    .from('npcs')
    .insert({
      campaign_id: ctx.campaignId,
      name: met.name.trim(),
      race: met.race || null,
      description: met.description || null,
      disposition: DISPOSITIONS.includes(met.disposition ?? '') ? met.disposition : 'neutral',
      ...(ctx.locationId && { location_id: ctx.locationId }),
    })
    .select('id, campaign_id, name, race, occupation, description')
    .single()
  return data ?? null
}

export async function recordNpcInteraction(
  interaction: NpcInteraction,
  ctx: { campaignId: string; sessionId?: string; locationId: string | null },
): Promise<void> {
  if (!interaction?.npcName || !interaction.summary) return
  const npcs = await loadNpcs(ctx.campaignId)
  const match = matchNpc(interaction.npcName, npcs, interaction.npcId)

  if (match.kind === 'uncertain') {
    await askPlayer(ctx.campaignId, ctx.sessionId, interaction.npcName, match.candidates.map((c) => c.id), { interaction })
    return
  }
  if (match.kind === 'none') return

  const { error } = await supabaseAdmin.from('npc_interaction_logs').insert({
    campaign_id: ctx.campaignId,
    npc_id: match.npc.id,
    session_id: ctx.sessionId ?? null,
    location_id: ctx.locationId,
    interaction_type: TYPES.includes(interaction.type ?? '') ? interaction.type : 'conversation',
    summary: interaction.summary,
    sentiment: interaction.sentiment || null,
    disposition_before: match.npc.disposition,
    disposition_after: match.npc.disposition,
  })
  if (error) console.error('Could not save NPC memory:', error.message)
}
