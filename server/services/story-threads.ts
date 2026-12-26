import { supabaseAdmin } from '../lib/supabase-admin'
import { matchNpc, normalizeName, type NpcIdentity } from '../../src/lib/npc-match'
import type { PlayerThread, ThreadKind, ThreadStatus } from '../../src/types/database'

export interface StoryThread extends PlayerThread {
  campaign_id: string
  known_to_player: boolean
  trigger_hint: string | null
  dm_secret: string | null
  location_id: string | null
  due_day: number | null
  resolved_session_id: string | null
  updated_at: string
}

/** What the DM may write in the gamestate block. */
export type ThreadUpdate =
  | {
      action: 'open'
      kind: ThreadKind
      summary: string
      people?: string[]
      place?: string
      trigger?: string
      secret?: string
      dueInDays?: number
      known?: boolean
    }
  | { action: 'surface'; id: string }
  | { action: 'resolve'; id: string; outcome?: string }

const KINDS: ThreadKind[] = ['promise', 'debt', 'decision', 'world']
const MAX_IN_PROMPT = 8
const MAX_SETTLED_IN_PROMPT = 6

export const threadRef = (id: string) => id.slice(0, 8)

export async function loadThreads(campaignId: string): Promise<StoryThread[]> {
  const { data } = await supabaseAdmin
    .from('story_threads')
    .select('*')
    .eq('campaign_id', campaignId)
    .order('created_at', { ascending: false })
  // Null before migration 018: the campaign simply has no threads yet.
  return (data as StoryThread[] | null) ?? []
}

/** Threads whose in-story time has come. Real-world time is never consulted. */
export function ripeThreads(threads: StoryThread[], worldDay: number): StoryThread[] {
  return threads
    .filter((t) => t.status !== 'resolved' && (t.due_day == null || t.due_day <= worldDay))
    .slice(0, MAX_IN_PROMPT)
}

export function threadPromptBlock(threads: StoryThread[], worldDay: number, npcNames: Map<string, string>): string {
  const ripe = ripeThreads(threads, worldDay)
  const settled = threads.filter((t) => t.status === 'resolved').slice(0, MAX_SETTLED_IN_PROMPT)
  if (ripe.length === 0 && settled.length === 0) return ''

  const describe = (t: StoryThread) => {
    const people = t.npc_ids.map((id) => npcNames.get(id)).filter(Boolean)
    return [
      `- [${threadRef(t.id)}] (${t.kind}, ${t.status === 'surfaced' ? 'ALREADY BROUGHT UP' : 'open'}) ${t.summary}`,
      people.length ? `  Involves: ${people.join(', ')}` : '',
      t.trigger_hint ? `  Returns when: ${t.trigger_hint}` : '',
      t.dm_secret ? `  DM only: ${t.dm_secret}` : '',
      t.known_to_player ? '' : '  The player does not know this yet. Show it through what they can see or hear.',
    ].filter(Boolean).join('\n')
  }

  return [
    '[STORY THREADS: consequences of earlier choices]',
    ...ripe.map(describe),
    ...(settled.length
      ? ['Settled. Never demand, repeat or reopen these:', ...settled.map((t) => `- ${t.summary}${t.outcome ? ` Outcome: ${t.outcome}` : ''}`)]
      : []),
    '[END STORY THREADS]',
  ].join('\n')
}

export function toPlayerThreads(threads: StoryThread[]): PlayerThread[] {
  return threads
    .filter((t) => t.known_to_player)
    .map(({ id, session_id, kind, summary, status, outcome, npc_ids, created_at, resolved_session_id }) => ({
      id, session_id, kind, summary, status, npc_ids, created_at,
      outcome: status === 'resolved' ? outcome : null,
      resolved_session_id: status === 'resolved' ? resolved_session_id ?? null : null,
    }))
}

function isSameThread(existing: StoryThread, summary: string): boolean {
  const a = new Set(normalizeName(existing.summary).split(' ').filter((w) => w.length > 3))
  const b = new Set(normalizeName(summary).split(' ').filter((w) => w.length > 3))
  if (a.size === 0 || b.size === 0) return normalizeName(existing.summary) === normalizeName(summary)
  const shared = [...a].filter((w) => b.has(w)).length
  return shared / Math.min(a.size, b.size) >= 0.75
}

export async function applyThreadUpdates(
  updates: ThreadUpdate[],
  ctx: { campaignId: string; sessionId?: string; worldDay: number; npcs: NpcIdentity[] },
): Promise<void> {
  if (!Array.isArray(updates) || updates.length === 0) return
  const threads = await loadThreads(ctx.campaignId)
  let opened = false

  for (const update of updates) {
    if (!update || typeof update !== 'object') continue

    if (update.action === 'open') {
      const summary = typeof update.summary === 'string' ? update.summary.trim() : ''
      // One new thread per reply keeps consequences rare enough to matter.
      if (opened || !summary || !KINDS.includes(update.kind)) continue
      // Includes settled threads, so a paid debt cannot come back reworded.
      if (threads.some((t) => isSameThread(t, summary))) continue

      const npcIds = (update.people ?? [])
        .map((name) => matchNpc(name, ctx.npcs))
        .flatMap((m) => (m.kind === 'match' ? [m.npc.id] : []))

      let locationId: string | null = null
      if (update.place) {
        const { data: loc } = await supabaseAdmin
          .from('world_locations')
          .select('id')
          .eq('campaign_id', ctx.campaignId)
          .eq('name', update.place)
          .limit(1)
          .maybeSingle()
        locationId = loc?.id ?? null
      }

      const days = Number(update.dueInDays)
      const { error } = await supabaseAdmin.from('story_threads').insert({
        campaign_id: ctx.campaignId,
        session_id: ctx.sessionId ?? null,
        kind: update.kind,
        summary: summary.slice(0, 300),
        known_to_player: update.known ?? update.kind !== 'world',
        trigger_hint: update.trigger?.slice(0, 300) ?? null,
        dm_secret: update.secret?.slice(0, 500) ?? null,
        npc_ids: npcIds,
        location_id: locationId,
        due_day: Number.isFinite(days) && days > 0 ? ctx.worldDay + Math.round(days) : null,
      })
      if (error) console.error('Could not save story thread:', error.message)
      opened = true
      continue
    }

    if (update.action !== 'surface' && update.action !== 'resolve') continue
    const ref = String(update.id ?? '').toLowerCase()
    const target = ref.length >= 6 ? threads.filter((t) => t.id.toLowerCase().startsWith(ref)) : []
    if (target.length !== 1) continue
    const thread = target[0]
    // Settled is final.
    if (thread.status === 'resolved') continue

    const status: ThreadStatus = update.action === 'surface' ? 'surfaced' : 'resolved'
    const patch: Record<string, unknown> = { status, known_to_player: true }
    if (update.action === 'resolve') {
      patch.outcome = typeof update.outcome === 'string' ? update.outcome.slice(0, 300) : null
      patch.resolved_session_id = ctx.sessionId ?? null
    }
    const { error } = await supabaseAdmin
      .from('story_threads')
      .update(patch)
      .eq('id', thread.id)
      .eq('campaign_id', ctx.campaignId)
    if (error) console.error('Could not update story thread:', error.message)
    else Object.assign(thread, patch)
  }
}
