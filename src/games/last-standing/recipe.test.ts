import { expect, it } from 'vitest'
import { MATERIALS, RECIPES, type CraftId } from './data'
import { followedRecipe } from './recipe'
import type { Survivor } from './state'

it('says what is missing and uses nothing up', () => {
  const [id, needs] = Object.entries(RECIPES)[0] as [CraftId, Record<string, number>]
  const s = { ammo: { arrow: 0 }, materials: Object.fromEntries(MATERIALS.map((m) => [m, 0])) } as unknown as Survivor
  expect(followedRecipe(id, s)!.missing.map((m) => [m.id, m.need - m.have])).toEqual(Object.entries(needs))
  for (const m of MATERIALS) s.materials[m] = 9
  s.ammo.arrow = 9
  const before = JSON.stringify(s)
  expect(followedRecipe(id, s)!.missing).toEqual([])
  expect(JSON.stringify(s)).toBe(before)
  expect(followedRecipe('toString', s)).toBeNull()
  expect(followedRecipe(null, s)).toBeNull()
})
