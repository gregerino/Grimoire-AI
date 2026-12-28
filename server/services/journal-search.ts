// One search over everything the player may read. Runs on the server, so
// nothing hidden is sent to the browser to be sorted out there.
import { normalizeName, resolveMerged } from '../../src/lib/npc-match'
import { locate, type SearchGroup, type SearchHit } from '../../src/lib/journal'
import type { Npc, Quest, WorldLocation } from '../../src/types/database'
import { toPlainText } from '../../src/lib/narrative'
import { supabaseAdmin } from '../lib/supabase-admin'
import { JournalMissing, loadEntries } from './journal'

const PER_GROUP = 6
const EXCERPT = 90
const PAGE = 1000

function excerpt(text: string, needle: string): string {
  const spot = locate(text, needle)
  if (!spot) return text.slice(0, EXCERPT * 2)
  const from = Math.max(0, spot.start - EXCERPT)
  const to = Math.min(text.length, spot.end + EXCERPT)
  return `${from > 0 ? '…' : ''}${text.slice(from, to).trim()}${to < text.length ? '…' : ''}`
}

async function rows<T>(table: string, campaignId: string): Promise<T[]> {
  const { data, error } = await supabaseAdmin.from(table).select('*').eq('campaign_id', campaignId).limit(PAGE)
  if (error) throw new Error(error.message)
  return (data ?? []) as T[]
}

/** 3 the whole name, 2 the start of it, 1 inside it, 0 not at all. */
function nameScore(name: string, needle: string): number {
  const n = normalizeName(name)
  return n === needle ? 3 : n.startsWith(needle) ? 2 : ` ${n}`.includes(` ${needle}`) ? 1 : 0
}

export async function searchCampaign(campaignId: string, userId: string, query: string): Promise<SearchHit[]> {
  const needle = normalizeName(query)
  if (needle.length < 2) return []
  const [npcs, places, quests, entries, talk] = await Promise.all([
    rows<Npc>('npcs', campaignId), rows<WorldLocation>('world_locations', campaignId), rows<Quest>('quests', campaignId),
    loadEntries(campaignId, userId).catch((err) => { if (err instanceof JournalMissing) return []; throw err }),
    // Newest first: a long campaign is searched from the end.
    supabaseAdmin.from('messages').select('id, session_id, role, content, created_at').eq('campaign_id', campaignId).order('created_at', { ascending: false }).limit(PAGE),
  ])
  const hits: (SearchHit & { score: number })[] = []
  const add = (group: SearchGroup, id: string, title: string, score: number, body: string, more: Partial<SearchHit> = {}) => {
    if (score || locate(body, needle)) hits.push({ group, id, title, excerpt: excerpt(body, needle), score, ...more })
  }

  // An alias leads to the person the player kept.
  const people = new Map<string, { npc: Npc; score: number; alias: string | null }>()
  for (const npc of npcs) {
    const score = nameScore(npc.name, needle)
    const body = [npc.occupation, npc.description, npc.relationship].filter(Boolean).join('. ')
    if (!score && !locate(body, needle)) continue
    const kept = resolveMerged(npc, npcs)
    const before = people.get(kept.id)
    if (!before || score > before.score) people.set(kept.id, { npc: kept, score, alias: kept.id !== npc.id ? npc.name : null })
  }
  for (const { npc, score, alias } of people.values()) {
    const body = [npc.occupation, npc.description].filter(Boolean).join('. ')
    hits.push({ group: 'people', id: npc.id, title: npc.name, excerpt: excerpt(body, needle), score, ...(alias && { alias }) })
  }
  for (const p of places) if (p.discovered && p.status !== 'undiscovered') add('places', p.id, p.name, nameScore(p.name, needle), p.description ?? '')
  for (const q of quests) add(q.priority === 'personal' ? 'goals' : 'quests', q.id, q.title, nameScore(q.title, needle), [q.description, ...(q.updates ?? []).map((u) => u.text)].filter(Boolean).join(' '))
  for (const e of entries) {
    const body = [e.quote, e.comment].filter(Boolean).join(' ')
    add(e.kind === 'clue' ? 'clues' : 'notes', e.id, '', 0, body, { kind: e.kind })
  }
  for (const m of (talk.data ?? []) as { id: string; session_id: string; role: string; content: string }[]) {
    add('talk', m.id, '', 0, toPlainText(m.content), { session_id: m.session_id, role: m.role as 'user' | 'assistant' })
  }

  const count = new Map<string, number>()
  return hits.sort((a, b) => b.score - a.score).flatMap((found) => {
    const hit: SearchHit & { score?: number } = { ...found }
    delete hit.score
    const n = (count.get(hit.group) ?? 0) + 1
    count.set(hit.group, n)
    return n <= PER_GROUP ? [hit] : []
  })
}
