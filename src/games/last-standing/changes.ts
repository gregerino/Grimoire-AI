// What a turn changed for the survivor, read from the saved state before and
// after. Never decides anything: the rules have already run.
import type { Change } from '../../lib/journal'
import type { Bilingual } from '../types'
import { AMMO, GEAR_INFO, GUN, MATERIAL_NAMES, MATERIALS, MELEE_BY_ID, THROWABLE_NAMES, THROWABLES, WOUNDS } from './data'
import type { Survivor } from './state'

const LOADED: Bilingual = ['laddade', 'loaded']

export function survivorChanges(before: Survivor, after: Survivor): Change[] {
  if (before === after) return []
  const out: Change[] = []
  const amount = (key: string, title: Bilingual, from: number, to: number, type: Change['target']['type'], unit?: Bilingual) => {
    if (from !== to) out.push({ key, title, from, to, ...(unit && { unit }), target: { type, id: null } })
  }
  const lists = (key: string, from: string[], to: string[], added: Bilingual, removed: Bilingual, name: (id: string) => Bilingual, type: Change['target']['type']) => {
    for (const id of new Set([...from, ...to])) {
      const n = to.filter((x) => x === id).length - from.filter((x) => x === id).length
      if (n !== 0) {
        const [title, what] = [n > 0 ? added : removed, name(id)]
        out.push({ key: `${key}:${id}:${n > 0 ? '+' : '-'}`, title: [`${title[0]} · ${what[0]}`, `${title[1]} · ${what[1]}`], target: { type, id: null } })
      }
    }
  }
  const plain = (s: string): Bilingual => [s, s]

  amount('health', ['Hälsa', 'Health'], before.health, after.health, 'health')
  lists('wound', before.wounds, after.wounds, ['Nytt sår', 'New wound'], ['Sår läkt', 'Wound healed'], (w) => WOUNDS[w]?.name ?? plain(w), 'health')
  if ((before.infection?.tier ?? 0) !== (after.infection?.tier ?? 0)) amount('infection', ['Infektion', 'Infection'], before.infection?.tier ?? 0, after.infection?.tier ?? 0, 'health', ['av 3', 'of 3'])
  amount('trauma', ['Trauma', 'Trauma'], before.trauma, after.trauma, 'health', ['av 3', 'of 3'])

  for (const gun of after.guns) {
    const old = before.guns.find((g) => g.uid === gun.uid)
    if (old) amount(`gun:${gun.uid}`, plain(GUN.get(gun.id)?.name ?? gun.id), old.loaded, gun.loaded, 'gear', LOADED)
  }
  const arms = (s: Survivor) => [...s.guns.map((g) => GUN.get(g.id)?.name ?? g.id), ...s.melee.map((m) => MELEE_BY_ID.get(m.id)?.name ?? m.id)]
  const got: Bilingual = ['Föremål tillagt', 'Item added']
  const lost: Bilingual = ['Föremål borta', 'Item gone']
  lists('arms', arms(before), arms(after), got, lost, plain, 'gear')
  lists('gear', before.gear, after.gear, got, lost, (g) => GEAR_INFO[g as keyof typeof GEAR_INFO]?.name ?? plain(g), 'gear')
  lists('pack', before.pack, after.pack, got, lost, plain, 'gear')

  for (const a of AMMO) amount(`ammo:${a}`, [`Reserv ${a}`, `Reserve ${a}`], before.ammo[a], after.ammo[a], 'gear')
  for (const m of MATERIALS) amount(`material:${m}`, MATERIAL_NAMES[m], before.materials[m], after.materials[m], 'supplies')
  for (const t of THROWABLES) amount(`throwable:${t}`, THROWABLE_NAMES[t], before.throwables[t], after.throwables[t], 'gear')
  amount('kits', ['Förbandslådor', 'First aid kits'], before.kits, after.kits, 'supplies')
  amount('medicine', ['Medicin i packningen', 'Medicine carried'], before.medicine, after.medicine, 'supplies')
  amount('shivs', ['Shiv', 'Shivs'], before.shivs, after.shivs, 'gear')
  amount('parts', ['Delar', 'Parts'], before.parts, after.parts, 'supplies')
  amount('pills', ['Piller', 'Pills'], before.pills, after.pills, 'supplies')
  return out
}
