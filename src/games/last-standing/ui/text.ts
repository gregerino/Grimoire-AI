import type { Bilingual } from '../../types'
import { AMMO, GEAR_INFO, GUN, MATERIAL_NAMES, MELEE_BY_ID } from '../data'
import type { GameView } from '../view'
import type { Stuff, Survivor } from '../state'

/** The rules only read what the player may see, so the public view is enough. */
export const survivorOf = (game: GameView) => game.survivor as unknown as Survivor

export function activeWeapon(s: Survivor) {
  const gun = s.guns.find((g) => g.uid === s.active)
  if (gun) {
    const base = GUN.get(gun.id)!
    return { name: [base.name, base.name] as Bilingual, loaded: gun.loaded, reserve: s.ammo[base.ammo], ammo: base.ammo, durability: null, gun }
  }
  const melee = s.melee.find((m) => m.uid === s.active)
  const name = melee ? MELEE_BY_ID.get(melee.id)!.name : null
  return { name: (name ? [name, name] : ['Händerna', 'Hands']) as Bilingual, loaded: null, reserve: null, ammo: null, durability: melee?.durability ?? null, gun: null }
}

/** "3 delar, 2 trasa" */
export function stuffLines(stuff: Stuff): Bilingual[] {
  const names = { parts: ['delar', 'parts'], pills: ['piller', 'pills'], kits: ['förbandslåda', 'first aid kit'], medicine: ['medicin', 'medicine'] } as const
  const lines: Bilingual[] = []
  for (const key of ['parts', 'pills', 'kits', 'medicine'] as const) if (stuff[key]) lines.push([`${stuff[key]} ${names[key][0]}`, `${stuff[key]} ${names[key][1]}`])
  for (const id of AMMO) if (stuff.ammo?.[id]) lines.push([`${stuff.ammo[id]} × ${id}`, `${stuff.ammo[id]} × ${id}`])
  for (const [id, n] of Object.entries(stuff.materials ?? {})) if (n) { const name = MATERIAL_NAMES[id as keyof typeof MATERIAL_NAMES]; lines.push([`${n} ${name[0].toLowerCase()}`, `${n} ${name[1].toLowerCase()}`]) }
  for (const item of stuff.items ?? []) lines.push([item, item])
  const gun = stuff.gun && GUN.get(stuff.gun)?.name
  const melee = stuff.melee && MELEE_BY_ID.get(stuff.melee)?.name
  if (gun) lines.push([gun, gun])
  if (melee) lines.push([melee, melee])
  if (stuff.gear) lines.push(GEAR_INFO[stuff.gear].name)
  return lines
}
