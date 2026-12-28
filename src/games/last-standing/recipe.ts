// The recipe a player follows: what is missing, from what is saved now.
import type { Bilingual } from '../types'
import { CRAFT_NAMES, MATERIAL_NAMES, RECIPES, type CraftId } from './data'
import type { Survivor } from './state'

export interface Missing { id: string; name: Bilingual; need: number; have: number }

/** Null when nothing, or an unknown recipe, is followed. Uses nothing up. */
export function followedRecipe(recipe: string | null, s: Pick<Survivor, 'ammo' | 'materials'>): { id: CraftId; name: Bilingual; missing: Missing[] } | null {
  if (!recipe || !Object.hasOwn(RECIPES, recipe)) return null
  const id = recipe as CraftId
  const missing = Object.entries(RECIPES[id] as Record<string, number>)
    .map(([k, need]) => ({ id: k, need, have: k === 'arrow' ? s.ammo.arrow : s.materials[k as 'rag'], name: k === 'arrow' ? CRAFT_NAMES.arrow : MATERIAL_NAMES[k as 'rag'] }))
    .filter((m) => m.have < m.need)
  return { id, name: CRAFT_NAMES[id], missing }
}
