import { describe, expect, it } from 'vitest'
import { buildLinkIndex, happenedDuring, linkNames } from './diary'

const npc = (id: string, name: string, merged_into: string | null = null) => ({ id, name, merged_into })
const place = (id: string, name: string, discovered = true) => ({ id, name, discovered })

describe('names in the diary', () => {
  it('links people and known places, once per paragraph', () => {
    const index = buildLinkIndex([npc('n1', 'Alma Rosenthal')], [place('p1', 'Old Mill')])
    const parts = linkNames('Alma waited by the Old Mill. Alma waved.', index)
    expect(parts.filter((p) => p.link).map((p) => [p.text, p.link!.id])).toEqual([['Alma', 'n1'], ['Old Mill', 'p1']])
    expect(parts.map((p) => p.text).join('')).toBe('Alma waited by the Old Mill. Alma waved.')
  })

  it('finds a description in the middle of a sentence, but never half a word or a general word', () => {
    const index = buildLinkIndex([npc('n1', 'Mannen i kedjor')], [place('p1', 'The Keep')])
    const links = (text: string) => linkNames(text, index).filter((p) => p.link).map((p) => p.text)
    expect(links('Där sitter mannen i kedjor. Mannen ser upp.')).toEqual(['mannen i kedjor'])
    expect(links('Mannen i kedjorna')).toEqual([])
    expect(links('They reach the keep.')).toEqual([])
    expect(links('They reach The Keep.')).toEqual(['The Keep'])
  })

  it('links a name once over several paragraphs that belong together', () => {
    const index = buildLinkIndex([npc('n1', 'Hester Vale')], [])
    const linked = new Set<string>()
    expect(linkNames('Hester Vale', index, linked)[0].link).toBeTruthy()
    expect(linkNames('Hester Vale', index, linked)[0].link).toBeUndefined()
  })

  it('does not reveal undiscovered places', () => {
    const index = buildLinkIndex([], [place('p1', 'Hidden Vault', false)])
    expect(linkNames('The Hidden Vault', index)).toEqual([{ text: 'The Hidden Vault' }])
  })

  it('leaves a name shared by two people as plain text', () => {
    const index = buildLinkIndex([npc('n1', 'Alma Rosenthal'), npc('n2', 'Alma Berg')], [])
    expect(linkNames('Alma smiled.', index).some((p) => p.link)).toBe(false)
    expect(linkNames('Alma Berg smiled.', index)[0].link?.id).toBe('n2')
  })

  it('links a merged person to the entry the player kept', () => {
    const index = buildLinkIndex([npc('n1', 'Alma Rosenthal'), npc('n2', 'Rosie', 'n1')], [])
    expect(linkNames('Rosie smiled.', index)[0].link?.id).toBe('n1')
  })

  it('does not link inside other words', () => {
    const index = buildLinkIndex([npc('n1', 'Ember')], [])
    expect(linkNames('Remember Embers', index).some((p) => p.link)).toBe(false)
  })
})

describe('happenedDuring', () => {
  const session = { started_at: '2026-01-01T10:00:00Z', ended_at: '2026-01-01T12:00:00Z' }
  it('only counts what was saved within the session', () => {
    expect(happenedDuring('2026-01-01T11:00:00Z', session)).toBe(true)
    expect(happenedDuring('2026-01-01T13:00:00Z', session)).toBe(false)
    expect(happenedDuring('2026-01-05T13:00:00Z', { ...session, ended_at: null })).toBe(true)
  })
})
