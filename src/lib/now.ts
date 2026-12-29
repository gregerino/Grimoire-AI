// What the player needs to pick up the story. Only saved things the player
// already knows about: a part without anything saved is left out.
import type { Npc, Quest, Session, WorldLocation } from '../types/database'
import { placeIdsOf, sourceOf, type Change, type Followed, type JournalEntry, type Source, type TurnChanges } from './journal'
import { normalizeName, resolveMerged } from './npc-match'

export interface NowInput {
  placeId: string | null
  npcs: Npc[]
  places: WorldLocation[]
  quests: Quest[]
  sessions: Session[]
  entries: JournalEntry[]
  changes: TurnChanges[]
  followed: Followed | null
}
export interface NowClue { key: string; text: string; entry?: JournalEntry; source: Source | null }
export interface Now {
  place: WorldLocation | null
  people: Npc[]
  followed: { kind: Followed['kind']; quest: Quest; done: boolean } | null
  latest: { change?: Change; text?: string; target: Change['target']; source: Source | null } | null
  clues: NowClue[]
  questions: { key: string; text: string; entry?: JournalEntry; source: Source | null }[]
}

const MAX_CLUES = 3
/** What moves a story forward comes before coins and materials. */
const WEIGHT: Record<Change['target']['type'], number> = {
  quest: 6, goal: 5, event: 5, npc: 4, location: 4, faction: 3, item: 3, health: 2, character: 2, gear: 1, money: 1, supplies: 0,
}

export const isDone = (quest: Pick<Quest, 'status'>) => quest.status === 'completed' || quest.status === 'failed'
export const textOf = (e: Pick<JournalEntry, 'comment' | 'quote'>) => e.comment.trim() || e.quote || ''
export const turnSource = (turn: TurnChanges): Source => ({ kind: 'message', sessionId: turn.session_id, messageId: turn.message_id })

/** What can be followed: open quests in the world and the player's own goals. */
export const followable = (quests: Quest[]) => quests.filter((q) => q.status === 'active' || q.status === 'rumor')

export function resolveNow({ placeId, npcs, places, quests, sessions, entries, changes, followed }: NowInput): Now {
  const place = places.find((p) => p.id === placeId) ?? null
  const people = place ? npcs.filter((n) => n.location_id === place.id && n.is_alive !== false && !n.merged_into) : []
  const quest = followed ? quests.find((q) => q.id === followed.id) ?? null : null

  const turn = changes[0]
  const change = turn && [...turn.changes].sort((a, b) => WEIGHT[b.target.type] - WEIGHT[a.target.type])[0]
  const newest = quests
    .flatMap((q) => (q.updates ?? []).slice(-1).map((u) => ({ q, u })))
    .sort((a, b) => b.u.timestamp.localeCompare(a.u.timestamp))[0]
  // A quest's own words say more than "Quest updated".
  const latest: Now['latest'] = change
    ? { change, text: change.target.type === 'quest' || change.target.type === 'goal' ? quests.find((q) => q.id === change.target.id)?.updates?.at(-1)?.text : undefined, target: change.target, source: turnSource(turn) }
    : newest
      ? { text: newest.u.text, target: { type: newest.q.priority === 'personal' ? 'goal' : 'quest', id: newest.q.id }, source: null }
      : null

  const near = new Set(people.map((p) => p.id))
  const relevance = (e: JournalEntry) =>
    (quest && e.quest_ids.includes(quest.id) ? 4 : 0) + (e.pinned ? 3 : 0) +
    (place && placeIdsOf(e).includes(place.id) ? 2 : 0) +
    (e.npc_ids.some((id) => { const n = npcs.find((x) => x.id === id); return n && near.has(resolveMerged(n, npcs).id) }) ? 1 : 0)
  const own: NowClue[] = entries
    .filter((e) => e.kind === 'clue')
    .sort((a, b) => relevance(b) - relevance(a) || b.created_at.localeCompare(a.created_at))
    .map((e) => ({ key: e.id, text: textOf(e), entry: e, source: sourceOf(e) }))
  const told: NowClue[] = changes.flatMap((t) => t.changes.filter((c) => c.key === 'clue' && c.text).map((c) => ({ key: t.message_id, text: c.text!, source: turnSource(t) })))

  // A clue the player saved from the story is also in the list of changes. It is shown once, as the player's own.
  const seen = new Set<string>()
  const clues = [...own, ...told].filter((c) => {
    const text = normalizeName(c.text)
    return !seen.has(text) && seen.add(text)
  }).slice(0, MAX_CLUES)
  const shown = new Set(clues.map((c) => c.key))

  const chapter = sessions.filter((s) => s.ended_at).sort((a, b) => b.ended_at!.localeCompare(a.ended_at!))[0]
  const questions: Now['questions'] = [
    ...(chapter?.open_question ? [{ key: chapter.id, text: chapter.open_question, source: { kind: 'chapter' as const, sessionId: chapter.id, messageId: null } }] : []),
    ...entries.filter((e) => e.comment.trim().endsWith('?') && !shown.has(e.id)).map((e) => ({ key: e.id, text: e.comment.trim(), entry: e, source: sourceOf(e) })),
  ].slice(0, 2)

  return {
    place, people, latest, questions,
    followed: quest && followed ? { kind: followed.kind, quest, done: isDone(quest) } : null,
    clues,
  }
}

export interface HistoryGroup { session: Session | null; day: number | null; items: Quest['updates'] }

/** A quest's history in the order it was played, also when many things share a date. */
export function questHistory(updates: Quest['updates'], sessions: Session[]): HistoryGroup[] {
  const groups: HistoryGroup[] = []
  for (const update of updates) {
    // Older entries say only when they were written, so the chapter being played then is used.
    const session = sessions.find((s) => s.id === update.session_id)
      ?? sessions.find((s) => update.timestamp >= s.started_at && (!s.ended_at || update.timestamp <= s.ended_at)) ?? null
    const day = update.day ?? null
    const last = groups[groups.length - 1]
    if (last && last.session?.id === session?.id && last.day === day) last.items.push(update)
    else groups.push({ session, day, items: [update] })
  }
  return groups
}

export const chapterNumber = (sessions: Session[], id: string): number | null => {
  const ended = sessions.filter((s) => s.ended_at).sort((a, b) => a.started_at.localeCompare(b.started_at))
  const i = ended.findIndex((s) => s.id === id)
  return i < 0 ? null : i + 1
}
