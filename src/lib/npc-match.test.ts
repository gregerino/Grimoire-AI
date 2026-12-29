import { expect, it } from 'vitest'
import { shortName } from './npc-match'

it('shortens a name only where the first word is a name of its own', () => {
  expect(shortName('Hester Vale')).toBe('Hester')
  for (const name of ['Mannen i kedjor', 'The Keep', 'Hester', 'Bo Ek']) expect(shortName(name), name).toBeNull()
})
