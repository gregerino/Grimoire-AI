// The player's own journal: notes, clues, what they follow and what changed.
// Shared by client and server: use relative imports only.
import { normalizeName } from './npc-match'

export const ENTRY_KINDS = ['note', 'clue', 'theory', 'plan', 'quote'] as const
export const CERTAINTIES = ['confirmed', 'rumor', 'theory', 'conflicting'] as const
export type EntryKind = (typeof ENTRY_KINDS)[number]
export type Certainty = (typeof CERTAINTIES)[number]
export type Visibility = 'private' | 'shared'

export interface JournalEntry {
  id: string
  campaign_id: string
  kind: EntryKind
  certainty: Certainty | null
  /** Words copied from the story. Never edited, and kept apart from the comment. */
  quote: string | null
  comment: string
  speaker_npc_id: string | null
  /** Stays when the source is deleted, so the note can say what it came from. */
  source_kind: 'message' | 'chapter' | null
  session_id: string | null
  message_id: string | null
  quote_start: number | null
  /** Where and when in the story it was written. */
  location_id: string | null
  world_day: number | null
  world_hour: number | null
  npc_ids: string[]
  location_ids: string[]
  quest_ids: string[]
  /** Other notes that say something else about the same thing. */
  conflict_ids: string[]
  pinned: boolean
  visibility: Visibility
  created_at: string
  updated_at: string
}
export type EntryInput = Partial<Omit<JournalEntry, 'id' | 'campaign_id' | 'created_at' | 'updated_at'>>

/** Every place a note belongs to. Older notes only have the place where they were written. */
export const placeIdsOf = (e: Pick<EntryInput, 'location_id' | 'location_ids'>): string[] =>
  [...new Set([...(e.location_id ? [e.location_id] : []), ...(e.location_ids ?? [])])]
/** Taking a place away also takes away that the note was written there, or it would still be shown on the place. */
export const withPlaces = (e: Pick<EntryInput, 'location_id'>, ids: string[]): EntryInput =>
  ({ location_ids: ids, location_id: e.location_id && ids.includes(e.location_id) ? e.location_id : null })

export interface Followed { kind: 'quest' | 'goal'; id: string }
export interface JournalState { followed: Followed | null; recipe: string | null; seen_at: string | null }
export const EMPTY_STATE: JournalState = { followed: null, recipe: null, seen_at: null }

type Bilingual = [sv: string, en: string]
export type ChangeTarget = 'quest' | 'goal' | 'npc' | 'location' | 'item' | 'money' | 'health' | 'gear' | 'supplies' | 'character' | 'event' | 'faction'
/** One difference between the saved state before and after a turn. */
export interface Change {
  /** What changed. Two changes with the same key in one turn become one. */
  key: string
  title: Bilingual
  text?: string
  from?: number
  to?: number
  unit?: Bilingual
  target: { type: ChangeTarget; id: string | null }
}
export interface TurnChanges { message_id: string; session_id: string; created_at: string; changes: Change[] }

/** Joins changes of one turn: 7 → 6 and 6 → 5 is 7 → 5, and 7 → 6 → 7 is nothing. */
export function mergeChanges(all: Change[]): Change[] {
  const merged = new Map<string, Change>()
  for (const change of all) {
    const before = merged.get(change.key)
    merged.set(change.key, before?.from !== undefined && change.to !== undefined ? { ...before, to: change.to } : change)
  }
  return [...merged.values()].filter((c) => c.from === undefined || c.from !== c.to)
}

export const changeText = (c: Change, tr: (sv: string, en: string) => string): string =>
  [tr(...c.title), c.from !== undefined ? `${c.from} → ${c.to}${c.unit ? ` ${tr(...c.unit)}` : ''}` : c.text].filter(Boolean).join(' · ')

export type QuoteSpot = { found: true; start: number; end: number } | { found: false }

/**
 * Finds a saved quote in a text that may have been edited since. The saved
 * position only decides between several equal passages.
 */
export function findQuote(text: string, quote: string, near: number | null): QuoteSpot {
  const flat = (s: string) => {
    let out = ''
    const at: number[] = []
    for (let i = 0; i < s.length; i++) {
      const space = /\s/.test(s[i])
      if (space && (out === '' || out.endsWith(' '))) continue
      out += space ? ' ' : s[i]
      at.push(i)
    }
    return { out, at }
  }
  const source = flat(text)
  const wanted = flat(quote).out.trim()
  if (!wanted) return { found: false }
  let best = -1
  for (let i = source.out.indexOf(wanted); i >= 0; i = source.out.indexOf(wanted, i + 1)) {
    if (best < 0 || (near != null && Math.abs(source.at[i] - near) < Math.abs(source.at[best] - near))) best = i
  }
  if (best < 0) return { found: false }
  return { found: true, start: source.at[best], end: source.at[best + wanted.length - 1] + 1 }
}

/** Where the words stand in the original text, although it is compared without accents. */
export function locate(text: string, needle: string): { start: number; end: number } | null {
  let flat = ''
  const at: number[] = []
  for (let i = 0; i < text.length; i++) {
    for (const c of text[i].normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase()) {
      const out = /[\p{L}\p{N}]/u.test(c) ? c : ' '
      if (out === ' ' && (flat === '' || flat.endsWith(' '))) continue
      flat += out
      at.push(i)
    }
  }
  // At the start of a word: "ros" finds Rosenthal but not "bros".
  const i = ` ${flat}`.indexOf(` ${needle}`)
  if (i < 0) return null
  return { start: at[i], end: at[i + needle.length - 1] + 1 }
}

interface Named { id: string; name: string }

/** People, places and quests whose full name stands in the text. */
export function namedIn<T extends Named>(text: string, list: T[]): T[] {
  const words = ` ${normalizeName(text)} `
  return list.filter((x) => {
    const name = normalizeName(x.name)
    return name.length > 2 && words.includes(` ${name} `)
  })
}

/** Who said a line, only when it is a spoken line and one single person is named beside it. */
export function speakerOf<T extends Named>(paragraph: string, quote: string, people: T[]): T | null {
  const at = paragraph.indexOf(quote.trim())
  const spoken = /["”“»«]/.test(paragraph) || /^\s*[–—-]/.test(paragraph)
  if (at < 0 || !spoken) return null
  const outside = paragraph.replace(/["”“»][^"”“«»]*["”“«]/g, ' ')
  const first = (n: string) => normalizeName(n).split(' ')[0]
  const words = ` ${normalizeName(outside)} `
  const named = people.filter((p) => first(p.name).length > 2 && words.includes(` ${first(p.name)} `))
  return named.length === 1 ? named[0] : null
}

export const SEARCH_GROUPS = ['people', 'places', 'notes', 'clues', 'quests', 'goals', 'chapters', 'talk'] as const
/** The id of the hit that leads to the free page, which is one text and has no id of its own. */
export const FREE_PAGE = 'free-page'
export type SearchGroup = (typeof SEARCH_GROUPS)[number]
export interface SearchHit {
  group: SearchGroup
  id: string
  /** Empty for notes and talk, which are named by their excerpt. */
  title: string
  excerpt: string
  /** The other name that matched, for a person with several. */
  alias?: string
  kind?: EntryKind
  session_id?: string
  role?: 'user' | 'assistant'
  /** People and places a note is linked to, or where a person is. */
  linked?: string[]
  /** The day in the story a note was written. */
  day?: number
}

/** Where in the story something was said. */
export interface Source {
  kind: 'message' | 'chapter'
  sessionId: string
  messageId: string | null
  quote?: string | null
  start?: number | null
  /** Searched words, compared without accents and capitals. */
  words?: string
}

/** Null when the source has been deleted. The note stays. */
export const sourceOf = (e: JournalEntry): Source | null =>
  !e.session_id || (e.source_kind === 'message' && !e.message_id) ? null
    : { kind: e.source_kind ?? 'chapter', sessionId: e.session_id, messageId: e.message_id, quote: e.quote, start: e.quote_start }

export function findSource(text: string, source: Source): QuoteSpot {
  if (source.words) {
    const spot = locate(text, normalizeName(source.words))
    return spot ? { found: true, ...spot } : { found: false }
  }
  return source.quote ? findQuote(text, source.quote, source.start ?? null) : { found: false }
}
