// What a turn changed in the shared world, found by comparing the saved rows
// before and after. The story text is never read, and secrets are left out.
import type { Change } from '../../src/lib/journal'
import type { Quest } from '../../src/types/database'
import { supabaseAdmin } from '../lib/supabase-admin'

interface Named { id: string; name: string }
interface Snapshot {
  campaign: { character_level: number; current_hp: number | null }
  quests: Pick<Quest, 'id' | 'title' | 'status' | 'priority' | 'description' | 'updates'>[]
  npcs: Named[]
  places: (Named & { discovered: boolean; status: string })[]
  items: Named[]
  factions: Named[]
  threads: { id: string; kind: string; summary: string; status: string; known_to_player: boolean }[]
  purse: { gp: number; sp: number; cp: number } | null
  hp: number | null
}

export async function takeSnapshot(campaignId: string): Promise<Snapshot> {
  const list = async <T>(table: string) => ((await supabaseAdmin.from(table).select('*').eq('campaign_id', campaignId)).data ?? []) as T[]
  const [campaign, quests, npcs, places, items, factions, threads, purse, sheets] = await Promise.all([
    supabaseAdmin.from('campaigns').select('*').eq('id', campaignId).maybeSingle(),
    list<Snapshot['quests'][number]>('quests'), list<Named>('npcs'), list<Snapshot['places'][number]>('world_locations'), list<Named>('inventory_items'), list<Named>('factions'),
    list<Snapshot['threads'][number]>('story_threads'), list<{ gp: number; sp: number; cp: number }>('campaign_currency'), list<{ data?: { hp?: { current?: number } } }>('character_sheets'),
  ])
  return {
    campaign: campaign.data ?? { character_level: 1, current_hp: null }, quests, npcs, places, items, factions, threads, purse: purse[0] ?? null,
    hp: sheets[0]?.data?.hp?.current ?? campaign.data?.current_hp ?? null,
  }
}

const QUEST_NOW: Record<string, [string, string]> = {
  completed: ['Uppdrag klart', 'Quest completed'], failed: ['Uppdrag misslyckat', 'Quest failed'], active: ['Uppdrag uppdaterat', 'Quest updated'], rumor: ['Uppdrag uppdaterat', 'Quest updated'],
}
const NEW_THREAD: Record<string, [string, string]> = {
  promise: ['Nytt löfte', 'New promise'], debt: ['Ny skuld', 'New debt'], decision: ['Nytt beslut', 'New decision'], world: ['Något har hänt', 'Something has happened'],
}

/** `clue` is what the model reported as newly found out, already stored in the campaign's memory. */
export function worldChanges(before: Snapshot, after: Snapshot, clue: string | null): Change[] {
  const out: Change[] = []
  const added = <T extends { id: string }>(was: T[], is: T[]) => is.filter((x) => !was.some((y) => y.id === x.id))
  const amount = (key: string, title: Change['title'], from: number | null | undefined, to: number | null | undefined, type: Change['target']['type'], unit?: Change['unit']) => {
    if (from != null && to != null && from !== to) out.push({ key, title, from, to, ...(unit && { unit }), target: { type, id: null } })
  }

  for (const q of after.quests) {
    const old = before.quests.find((x) => x.id === q.id)
    const goal = q.priority === 'personal'
    // A goal that is new here was written by the player meanwhile.
    if (!old && goal) continue
    const moved = !old || old.status !== q.status
    if (!moved && (old.updates ?? []).length === (q.updates ?? []).length && old.description === q.description) continue
    const title: Change['title'] = goal ? ['Mål uppdaterat', 'Goal updated'] : !old ? (q.status === 'rumor' ? ['Nytt rykte', 'New rumor'] : ['Nytt uppdrag', 'New quest']) : moved ? QUEST_NOW[q.status] ?? QUEST_NOW.active : QUEST_NOW.active
    out.push({ key: `quest:${q.id}`, title, text: q.title, target: { type: goal ? 'goal' : 'quest', id: q.id } })
  }
  if (clue) out.push({ key: 'clue', title: ['Ny ledtråd', 'New clue'], text: clue, target: { type: 'event', id: null } })
  for (const t of after.threads) {
    if (!t.known_to_player) continue
    const old = before.threads.find((x) => x.id === t.id)
    if (!old?.known_to_player) out.push({ key: `thread:${t.id}`, title: NEW_THREAD[t.kind] ?? NEW_THREAD.world, text: t.summary, target: { type: 'event', id: t.id } })
    else if (old.status !== 'resolved' && t.status === 'resolved') out.push({ key: `thread:${t.id}`, title: ['Avgjort', 'Settled'], text: t.summary, target: { type: 'event', id: t.id } })
  }
  for (const n of added(before.npcs, after.npcs)) out.push({ key: `npc:${n.id}`, title: ['Ny person', 'New person'], text: n.name, target: { type: 'npc', id: n.id } })
  for (const p of after.places) {
    if (!p.discovered || p.status === 'undiscovered') continue
    const old = before.places.find((x) => x.id === p.id)
    if (!old?.discovered) out.push({ key: `place:${p.id}`, title: ['Ny plats', 'New place'], text: p.name, target: { type: 'location', id: p.id } })
  }
  for (const i of added(before.items, after.items)) out.push({ key: `item:${i.id}`, title: ['Föremål tillagt', 'Item added'], text: i.name, target: { type: 'item', id: i.id } })
  for (const f of added(before.factions, after.factions)) out.push({ key: `faction:${f.id}`, title: ['Ny grupp', 'New faction'], text: f.name, target: { type: 'faction', id: f.id } })
  amount('hp', ['Hälsa', 'Health'], before.hp, after.hp, 'health')
  for (const [coin, name] of [['gp', 'gp'], ['sp', 'sp'], ['cp', 'cp']] as const) amount(coin, ['Mynt', 'Coins'], before.purse?.[coin] ?? 0, after.purse?.[coin] ?? 0, 'money', [name, name])
  amount('level', ['Nivå', 'Level'], before.campaign.character_level, after.campaign.character_level, 'character')
  return out
}

const CLUE = /^\[clue\]\s*/i
export const clueIn = (memory: unknown): string | null => (typeof memory === 'string' && CLUE.test(memory) ? memory.replace(CLUE, '').trim().slice(0, 300) || null : null)
