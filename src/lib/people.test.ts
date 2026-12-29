import { describe, expect, it } from 'vitest'
import type { Npc, WorldLocation } from '@/types/database'
import { metAt, peopleAt } from './people'
import { isWithin } from './places'

const place = (id: string, parent_id: string | null = null) => ({ id, name: id, parent_id, npcs: [], discovered: true }) as unknown as WorldLocation
const person = (id: string, location_id: string | null) => ({ id, name: id, location_id, merged_into: null }) as unknown as Npc
const places = [place('pier'), place('boat', 'pier'), place('deck', 'boat'), place('tower')]

describe('places inside places', () => {
  it('is at the pier when on the deck, and not the other way round', () => {
    expect(isWithin('deck', 'pier', places)).toBe(true)
    expect(isWithin('pier', 'deck', places)).toBe(false)
    expect(isWithin('tower', 'pier', places)).toBe(false)
    expect(isWithin(null, 'pier', places)).toBe(false)
  })
  it('ends when two places are said to be inside each other', () => {
    expect(isWithin('a', 'x', [place('a', 'b'), place('b', 'a')])).toBe(false)
  })
  it('counts someone further in as here, and never also as met earlier', () => {
    const npcs = [person('man', 'deck'), person('reyes', 'tower')]
    const logs = ['man', 'reyes'].map((npc_id) => ({ id: npc_id, npc_id, location_id: 'pier', created_at: '' })) as never[]
    expect(peopleAt(places[0], npcs, places).map((n) => n.id)).toEqual(['man'])
    expect(metAt(places[0], npcs, logs, places).map((n) => n.id)).toEqual(['reyes'])
  })
})
