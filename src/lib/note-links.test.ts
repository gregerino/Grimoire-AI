import { describe, expect, it } from 'vitest'
import { linkables, matchLinks, mentionAt, suggestLinks } from './note-links'

const npcs = [{ id: 'm', name: 'Mannen i kedjor' }, { id: 'h', name: 'Hester Vale' }, { id: 'r', name: 'Captain Reyes' }, { id: 'old', name: 'Hessie', merged_into: 'h' }]
const places = [{ id: 'k', name: 'Kapellet' }, { id: 'p', name: 'Pier 57' }]
const ids = (text: string, people = npcs) => suggestLinks(text, people, places).map((x) => x.id)

describe('suggested links', () => {
  it('finds clear names, also a first name and another name for the same person', () => {
    expect(ids('Fråga Hester vem som ritade kapellet.')).toEqual(['h', 'k'])
    expect(ids('Hessie var på Pier 57')).toEqual(['h', 'p'])
    expect(ids('Reyes vill veta var besättningen är.')).toEqual(['r'])
  })
  it('never guesses who "mannen" or "he" is, and never matches part of a word', () => {
    expect(ids('Fråga mannen om det finns smittade ombord.')).toEqual([])
    expect(ids('Mannen vet något. He knows. Hesterias kapellets.')).toEqual([])
  })
  it('lets the player choose between two with the same first name', () => {
    expect(ids('Ask Hester', [...npcs, { id: 'h2', name: 'Hester Bly' }])).toEqual(['h', 'h2'])
    expect(ids('Ask Hester Bly', [...npcs, { id: 'h2', name: 'Hester Bly' }])).toEqual(['h2'])
  })
  it('reads an @ at the cursor, but not in an address', () => {
    expect(mentionAt('Fråga @man', 10)).toEqual({ start: 6, query: 'man' })
    expect(mentionAt('a@b', 3)).toBeNull()
    expect(matchLinks('ked', linkables(npcs, places)).map((x) => x.id)).toEqual(['m'])
    expect(matchLinks('', linkables(npcs, places)).map((x) => x.id)).not.toContain('old')
  })
})
