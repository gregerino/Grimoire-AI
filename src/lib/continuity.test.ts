import { describe, it, expect } from 'vitest'
import { cleanNarrative, closingExcerpt, detectPendingRoll, parseDiceDisplay, toModelMessage, toPlainText } from './narrative'
import { byLastPlayed, resolveMoment, type LatestMessage } from './moment'
import { findPossibleDuplicates, matchNpc } from './npc-match'
import { filterSuggestions, parseSuggestions } from './suggestions'
import type { Session } from '../types/database'

const session = (over: Partial<Session>): Session => ({
  id: 's1', campaign_id: 'c1', title: null, summary: null, started_at: '2026-01-01T10:00:00Z', ended_at: null, ...over,
})
const message = (over: Partial<LatestMessage>): LatestMessage => ({
  session_id: 's1', role: 'assistant', content: 'The door creaks open. A cold wind meets you.', created_at: '2026-01-01T11:00:00Z', ...over,
})
const campaign = { world_day: 2, world_hour: 8 }

describe('narrative text', () => {
  it('removes control blocks, also when a block was cut off', () => {
    expect(cleanNarrative('He nods.\n\n```suggestions\n["Wave"]\n```\n```gamestate\n{"storyThreads":[{"secret":"x"}]')).toBe('He nods.')
  })

  it('shows formatted text without Markdown markers', () => {
    expect(toPlainText('## Night\n**Karlach** sat *alone*. [clue]A seal[/clue]')).toBe('Night\nKarlach sat alone. A seal')
  })

  it('keeps the last sentences as an excerpt', () => {
    expect(closingExcerpt('One. Two! “Three?” Four.')).toBe('“Three?” Four.')
    expect(closingExcerpt(null)).toBeNull()
  })

  it.each([
    ['The hall is silent.\n\nMake a Wisdom (Insight) check.', 'Wisdom (Insight) check'],
    ['Make a Stealth check.', 'Stealth check'],
    ['**Make a Sleight of Hand check.**', 'Sleight of Hand check'],
    ['Make a Dexterity saving throw.', 'Dexterity saving throw'],
  ])('finds the roll the DM is waiting for in %j', (text, roll) => {
    expect(detectPendingRoll(text)).toBe(roll)
  })

  it('does not mistake ordinary prose for a roll', () => {
    expect(detectPendingRoll('“I will check the barn,” she says. You make a quick exit.')).toBeNull()
  })

  it('rebuilds a saved dice result for the DM', () => {
    expect(parseDiceDisplay('🎲 15')).toBe(15)
    expect(toModelMessage('🎲 15')).toContain('[Skill Check Result: 15]')
    expect(toModelMessage('I open the door')).toBe('I open the door')
  })
})

describe('resolveMoment', () => {
  it('treats a campaign without events as new, even if an empty session was opened', () => {
    expect(resolveMoment({ campaign, sessions: [], latestMessages: [] }).kind).toBe('new')
    expect(resolveMoment({ campaign, sessions: [session({})], latestMessages: [] }).kind).toBe('new')
  })

  it('resumes a session in progress', () => {
    const m = resolveMoment({ campaign, sessions: [session({})], latestMessages: [message({})] })
    expect(m).toMatchObject({ kind: 'ongoing', resumeSessionId: 's1' })
  })

  it('returns to the latest of seven finished sessions without an introduction', () => {
    const sessions = Array.from({ length: 7 }, (_, i) =>
      session({ id: `s${i + 1}`, summary: `Entry ${i + 1}.`, ended_at: `2026-01-0${i + 1}T12:00:00Z` }))
    const m = resolveMoment({
      campaign, sessions,
      latestMessages: [message({ session_id: 's7', created_at: '2026-01-07T11:59:00Z' })],
    })
    expect(m).toMatchObject({ kind: 'returning', diarySessionId: 's7', recap: 'Entry 7.', time: { day: 2, hour: 8 } })
  })

  it('prefers the written recap and question', () => {
    const m = resolveMoment({
      campaign,
      sessions: [session({ ended_at: '2026-01-01T12:00:00Z', summary: 'Long entry.', recap: 'You slept.', open_question: 'Where to now?' })],
      latestMessages: [message({})],
    })
    expect(m).toMatchObject({ recap: 'You slept.', openQuestion: 'Where to now?' })
  })

  it('shows an excerpt and leaves out unknown time when history is incomplete', () => {
    const m = resolveMoment({
      campaign: { world_day: 1, world_hour: 8 },
      sessions: [session({ ended_at: '2026-01-01T12:00:00Z' })],
      latestMessages: [message({})],
    })
    expect(m).toMatchObject({ kind: 'partial', recap: 'The door creaks open. A cold wind meets you.', time: null, openQuestion: null })
  })

  it('does not go back to an old open session when a later one has ended', () => {
    const m = resolveMoment({
      campaign,
      sessions: [session({ id: 'old' }), session({ id: 'new', summary: 'Later.', ended_at: '2026-02-01T12:00:00Z' })],
      latestMessages: [message({ session_id: 'old' })],
    })
    expect(m.kind).toBe('returning')
  })

  it('sorts by story events, not by edits', () => {
    const at = (iso: string | null) => ({ moment: { lastPlayedAt: iso } as never, campaign: { created_at: '2026-01-01T00:00:00Z' } })
    const list = [at(null), at('2026-01-02T00:00:00Z'), at('2026-01-05T00:00:00Z')].sort(byLastPlayed)
    expect(list.map((x) => (x.moment as { lastPlayedAt: string | null }).lastPlayedAt)).toEqual(['2026-01-05T00:00:00Z', '2026-01-02T00:00:00Z', null])
  })
})

describe('matchNpc', () => {
  const sildar = { id: 'aaaaaaaa-1', name: 'Sildar Hallwinter' }
  const toblen = { id: 'bbbbbbbb-1', name: 'Toblen Stonehill' }

  it('matches one exact name regardless of case', () => {
    expect(matchNpc('toblen stonehill', [sildar, toblen])).toEqual({ kind: 'match', npc: toblen })
  })
  it('asks when the name is only similar', () => {
    expect(matchNpc('Sildar', [sildar, toblen])).toEqual({ kind: 'uncertain', candidates: [sildar] })
  })
  it('asks when two people share a name', () => {
    expect(matchNpc('Sildar Hallwinter', [sildar, { ...sildar, id: 'cccccccc-1' }]).kind).toBe('uncertain')
  })
  it('uses the reference when there is one', () => {
    const twin = { ...sildar, id: 'cccccccc-1' }
    expect(matchNpc('Sildar', [sildar, twin], 'npc:cccccccc')).toEqual({ kind: 'match', npc: twin })
  })
  it('follows an approved merge', () => {
    const twin = { ...sildar, id: 'cccccccc-1', merged_into: sildar.id }
    expect(matchNpc('Sildar Hallwinter', [sildar, twin])).toEqual({ kind: 'match', npc: sildar })
    expect(findPossibleDuplicates([sildar, twin])).toEqual([])
  })
  it('stops asking about people the player has told apart', () => {
    const twin = { ...sildar, id: 'cccccccc-1', distinct_from: [sildar.id] }
    expect(findPossibleDuplicates([sildar, twin])).toEqual([])
    expect(findPossibleDuplicates([sildar, { ...twin, distinct_from: [] }])).toHaveLength(1)
  })
})

describe('suggestions', () => {
  const known = 'Toblen slides a sealed letter across the bar.'
  it('reads the block', () => {
    expect(parseSuggestions('Hi.\n```suggestions\n["Look at the seal"]\n```')).toEqual(['Look at the seal'])
    expect(parseSuggestions('```suggestions\nnope\n```')).toEqual([])
  })
  it('keeps actions built on what the player has seen, three at most', () => {
    expect(filterSuggestions(['Ask Toblen who left it', 'Open the letter', 'Thank Toblen', 'Leave'], known)).toHaveLength(3)
  })
  it('drops names and secrets the player has not met', () => {
    expect(filterSuggestions(['Ask about Iarno', 'Open the secret door', 'Open the letter'], known)).toEqual(['Open the letter'])
  })
})

describe('misspelled names', () => {
  it('are a question for the player, not a match', () => {
    expect(matchNpc('Alma Rosental', [{ id: '1', name: 'Alma Rosenthal' }]).kind).toBe('uncertain')
    expect(matchNpc('Markus', [{ id: '1', name: 'Marcus' }]).kind).toBe('uncertain')
  })
  it('do not catch short or clearly different names', () => {
    expect(matchNpc('Tom', [{ id: '1', name: 'Tim' }]).kind).toBe('none')
    expect(matchNpc('Anders', [{ id: '1', name: 'Andrea' }]).kind).toBe('none')
  })
})
