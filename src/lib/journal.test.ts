import { beforeEach, describe, expect, it } from 'vitest'
import type { Npc, Quest, Session, WorldLocation } from '../types/database'
import { changeText, findQuote, findSource, mergeChanges, namedIn, speakerOf, type Change, type JournalEntry } from './journal'
import { clearLocal, readLocal, writeLocal } from './local'
import { chapterNumber, questHistory, resolveNow, type NowInput } from './now'

const entry = (over: Partial<JournalEntry>) => ({ id: 'e', kind: 'clue', comment: '', quote: null, npc_ids: [], location_ids: [], quest_ids: [], conflict_ids: [], pinned: false, visibility: 'private', session_id: null, message_id: null, source_kind: null, location_id: null, created_at: '2026-01-01', ...over }) as JournalEntry
const session = (id: string, from: string, to: string | null, over = {}) => ({ id, started_at: from, ended_at: to, ...over }) as Session
const quest = (over: Partial<Quest>) => ({ id: 'q', title: 'Quest', status: 'active', priority: 'main', updates: [], ...over }) as Quest
const empty: NowInput = { placeId: null, npcs: [], places: [], quests: [], sessions: [], entries: [], changes: [], followed: null }

describe('a quote', () => {
  it('is found although the spacing changed, and the nearest of several is chosen', () => {
    expect(findQuote('He said:  the\nred door.', 'the red door', null)).toEqual({ found: true, start: 10, end: 22 })
    expect(findQuote('a door, a door', 'a door', 9)).toEqual({ found: true, start: 8, end: 14 })
    expect(findQuote('something else', 'a door', 0)).toEqual({ found: false })
  })
  it('is found by searched words without accents', () => {
    expect(findSource('Vägen till Ödsmål är lång', { kind: 'message', sessionId: 's', messageId: 'm', words: 'odsmal' })).toEqual({ found: true, start: 11, end: 17 })
  })
})

describe('names', () => {
  const people = [{ id: '1', name: 'Toblen Stonehill' }, { id: '2', name: 'Alden' }]
  it('are whole words', () => {
    expect(namedIn('Aldens hus', people)).toEqual([])
    expect(namedIn('Alden går', people).map((p) => p.id)).toEqual(['2'])
  })
  it('make a speaker only when one person is beside the line', () => {
    expect(speakerOf('Toblen says "Beware."', 'Beware.', people)?.id).toBe('1')
    expect(speakerOf('Toblen looks at Alden. "Beware."', 'Beware.', people)).toBeNull()
    expect(speakerOf('Toblen is tired.', 'Toblen is tired.', people)).toBeNull()
  })
})

describe('changes of a turn', () => {
  const c = (key: string, from: number, to: number): Change => ({ key, title: ['Pistol', 'Pistol'], from, to, unit: ['laddade', 'loaded'], target: { type: 'gear', id: null } })
  it('join into one, and disappear when nothing differs', () => {
    expect(mergeChanges([c('a', 7, 6), c('a', 6, 5)]).map((x) => changeText(x, (sv) => sv))).toEqual(['Pistol · 7 → 5 laddade'])
    expect(mergeChanges([c('a', 7, 6), c('a', 6, 7)])).toEqual([])
  })
})

describe('right now', () => {
  it('says nothing about an empty campaign', () => {
    expect(resolveNow(empty)).toEqual({ place: null, people: [], followed: null, latest: null, clues: [], questions: [] })
  })
  it('shows at most three clues, those of the followed quest first', () => {
    const entries = ['1', '2', '3', '4'].map((id) => entry({ id, comment: id, quest_ids: id === '1' ? ['q'] : [] }))
    const now = resolveNow({ ...empty, quests: [quest({})], entries, followed: { kind: 'quest', id: 'q' } })
    expect(now.clues).toHaveLength(3)
    expect(now.clues[0].text).toBe('1')
  })
  it('names only the living who are here, once each', () => {
    const npc = (id: string, over = {}) => ({ id, name: id, location_id: 'p', is_alive: true, merged_into: null, ...over }) as Npc
    const now = resolveNow({ ...empty, placeId: 'p', places: [{ id: 'p', name: 'Inn' } as WorldLocation], npcs: [npc('a'), npc('b', { is_alive: false }), npc('c', { merged_into: 'a' }), npc('d', { location_id: 'x' })] })
    expect(now.people.map((n) => n.id)).toEqual(['a'])
  })
  it('knows when what is followed is done, and forgets what was deleted', () => {
    expect(resolveNow({ ...empty, quests: [quest({ status: 'completed' })], followed: { kind: 'quest', id: 'q' } }).followed?.done).toBe(true)
    expect(resolveNow({ ...empty, followed: { kind: 'quest', id: 'gone' } }).followed).toBeNull()
  })
})

describe('the history of a quest', () => {
  it('keeps the order it was played in, by chapter and day, although the dates are equal', () => {
    const at = '2026-01-02T12:00:00Z'
    const sessions = [session('s2', '2026-01-03T00:00:00Z', null), session('s1', '2026-01-02T00:00:00Z', '2026-01-02T20:00:00Z')]
    const updates = [{ timestamp: at, text: 'b', day: 1 }, { timestamp: at, text: 'a', day: 1 }, { timestamp: at, text: 'c', day: 2 }, { timestamp: at, text: 'd', session_id: 's2', day: 2 }]
    const groups = questHistory(updates, sessions)
    expect(groups.map((g) => [g.session?.id, g.day, g.items.map((u) => u.text).join('')])).toEqual([['s1', 1, 'ba'], ['s1', 2, 'c'], ['s2', 2, 'd']])
    expect([chapterNumber(sessions, 's1'), chapterNumber(sessions, 's2')]).toEqual([1, null])
  })
})

describe('what is kept in the browser', () => {
  beforeEach(() => localStorage.clear())
  it('is separate for each user and gone after signing out', () => {
    writeLocal('ada', 'draft:x', 'secret')
    localStorage.setItem('grimoire-theme', 'dark')
    expect(readLocal('bo', 'draft:x', '')).toBe('')
    clearLocal()
    expect(readLocal('ada', 'draft:x', '')).toBe('')
    expect(localStorage.getItem('grimoire-theme')).toBe('dark')
  })
})
