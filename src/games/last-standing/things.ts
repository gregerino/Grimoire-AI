// Recognizes things by name, so that "Gasmask" typed by the player or reported
// by the game master becomes the real gas mask, with its rules. Everything
// else is an ordinary item: one line in the backpack.
import type { Bilingual } from '../types'
import { AMMO, GEAR, GEAR_INFO, GUNS, MATERIAL_NAMES, MATERIALS, MELEE, THROWABLE_NAMES, THROWABLES, type AmmoId, type GearId, type MaterialId, type ThrowableId } from './data'

export type Known = { name: Bilingual } & (
  | { kind: 'gun' | 'melee'; id: string } | { kind: 'gear'; id: GearId } | { kind: 'ammo'; id: AmmoId } | { kind: 'material'; id: MaterialId } | { kind: 'throwable'; id: ThrowableId }
  | { kind: 'amount'; id: 'parts' | 'pills' | 'kits' | 'medicine' | 'shivs' } | { kind: 'carried'; id: 'bottle' | 'brick' })

const AMMO_NAMES: Partial<Record<AmmoId, Bilingual>> = { shell: ['Hagelpatroner', 'Shotgun shells'], arrow: ['Pilar', 'Arrows'], fuel: ['Bränsle', 'Fuel'] }
const same = (name: string): Bilingual => [name, name]

export const KNOWN: Known[] = [
  ...GUNS.map((g): Known => ({ kind: 'gun', id: g.id, name: same(g.name) })),
  ...MELEE.map((m): Known => ({ kind: 'melee', id: m.id, name: same(m.name) })),
  ...GEAR.map((id): Known => ({ kind: 'gear', id, name: GEAR_INFO[id].name })),
  ...AMMO.map((id): Known => ({ kind: 'ammo', id, name: AMMO_NAMES[id] ?? same(id) })),
  ...MATERIALS.map((id): Known => ({ kind: 'material', id, name: MATERIAL_NAMES[id] })),
  ...THROWABLES.map((id): Known => ({ kind: 'throwable', id, name: THROWABLE_NAMES[id] })),
  { kind: 'amount', id: 'parts', name: ['Delar', 'Parts'] }, { kind: 'amount', id: 'pills', name: ['Piller', 'Pills'] },
  { kind: 'amount', id: 'kits', name: ['Förbandslåda', 'First aid kit'] }, { kind: 'amount', id: 'medicine', name: ['Medicin', 'Medicine'] },
  { kind: 'amount', id: 'shivs', name: ['Shiv', 'Shiv'] },
  { kind: 'carried', id: 'bottle', name: ['Flaska', 'Bottle'] }, { kind: 'carried', id: 'brick', name: ['Tegelsten', 'Brick'] },
]

const plain = (text: string) => text.toLowerCase().replace(/[\s-]+/g, '')
const byName = new Map(KNOWN.flatMap((k) => [k.id, ...k.name].map((name) => [plain(name), k] as const)))
export const knownThing = (name: string): Known | null => byName.get(plain(name)) ?? null

export const MAX_ITEM_NAME = 80
export const MAX_ITEM_COUNT = 99
