// The saved survivor, how one is created, and everything derived from it.
import { RuleError } from '../rule-error'
import type { Bilingual } from '../types'
import {
  AMMO, BIO, CLASSES, DIE_PERKS, GUN, MATERIALS, MAX_THROWABLES, MELEE_BY_ID, MOD_PERKS, MORALITY, SKILLS, STARTING_HEALTH, THROWABLES, WOUNDS,
  type AmmoId, type EnemyAttack, type GearId, type GunStats, type LootTheme, type MaterialId, type SkillId, type ThrowableId, type Difficulty,
} from './data'

export { RuleError }

export type Slot = 'long' | 'short' | 'longHolster' | 'shortHolster' | 'melee' | 'pack'
export interface OwnedGun { uid: string; id: string; slot: Slot; loaded: number; upgrades: Record<string, number>; silencer: number }
export interface OwnedMelee { uid: string; id: string; slot: Slot; durability: number | null; bladed: boolean }

export const JOURNAL_FIELDS = [
  'name', 'age', 'region', 'gender', 'hair', 'eyes', 'height', 'build', 'skin', 'motivation', 'traits', 'backstory',
  'travelLog', 'relationships', 'objectives', 'notes', 'neutralFactions', 'enemyFactions', 'allyFactions', 'kills',
] as const
export type JournalField = (typeof JOURNAL_FIELDS)[number]

export interface CombatEnemy {
  uid: string; type: string; name: string; health: number; maxHealth: number
  distance: 'engaged' | 'near' | 'far'
  stunned?: boolean; behind?: boolean; suppressed?: boolean; ignited?: string
  /** Hits taken on armor so far. */
  breached: number
  /** Damage taken, for enemies that split. */
  taken: number
  holding?: boolean; injuredYou?: boolean
  /** The companion this enemy goes for. Without it, the player. */
  prey?: string
}
export interface Incoming { enemies: string[]; attack: EnemyAttack; opportunity?: boolean }
export interface Encounter {
  id: string; awareness: 'undetected' | 'alert' | 'detected'
  round: number; phase: 'player' | 'react' | 'shiv'
  enemies: CombatEnemy[]
  /** Kinds of cover the place offers, decided when the encounter starts. */
  coverAvailable: 0 | 1 | 2 | 3
  cover: 0 | 1 | 2 | 3
  /** How many more enemies an explosion reaches. Decided at the start. */
  cluster: number
  incoming: Incoming[]
  moved: boolean; actions: number
  attack: { uid: string; left: number; swing: number } | null
  used: string[]
  traps: ThrowableId[]
  distracted: boolean
  brick: number
  /** The round whose air has been breathed. A round can be told in several replies. */
  breathed?: number
  /** Attacks on companions, waiting for src/games/last-standing/fellow.ts. */
  others?: { prey: string; enemies: string[]; attack: EnemyAttack }[]
  /** A companion on their feet, who draws the enemies away when the player falls. */
  guard?: string | null
}
export interface Zone { name: string; loot: Difficulty; theme: LootTheme; attempts: number | null; dark: boolean; spores: boolean; safe: boolean; sneakGranted: boolean }

export interface Survivor {
  journal: Partial<Record<JournalField, string>>
  tier: 'novice' | 'capable' | 'veteran'
  classId: string
  bio: Record<string, string>
  morality: string | null
  perks: Record<string, number>
  health: number; parts: number; pills: number
  ammo: Record<AmmoId, number>
  specialArrows: { fire: number; explosive: number }
  materials: Record<MaterialId, number>
  throwables: Record<ThrowableId, number>
  bottleBrick: 'bottle' | 'brick' | null
  molotov: { burn: number; spread: boolean }
  brassKnuckles: boolean
  kits: number; medicine: number
  shivs: number; shivWear: number
  guns: OwnedGun[]; melee: OwnedMelee[]
  active: string
  gear: GearId[]; worn: GearId[]
  /** Quest items and other things, one backpack line each. */
  pack: string[]
  wounds: string[]
  infection: { tier: 1 | 2 | 3; place: Bilingual; day: number } | null
  immune: boolean
  trauma: 0 | 1 | 2 | 3
  zeroHits: number; sporeTurns: number
  inspiration: boolean
  rerolls: { day: number; used: number }
  day: number
  dead: boolean; rescued: boolean
  zone: Zone | null
  encounter: Encounter | null
  /** Fallen enemies that can still be searched. */
  bodies: { uid: string; type: string }[]
  offer: Offer | null
  nextUid: number
}
export interface Offer { from: string; gives: Stuff; costs: Stuff }
export type Stuff = Partial<Record<'parts' | 'pills' | 'kits' | 'medicine', number>> & {
  ammo?: Partial<Record<AmmoId, number>>; materials?: Partial<Record<MaterialId, number>>; items?: string[]; gun?: string; melee?: string; gear?: GearId
}

export interface CreationInput {
  journal: Partial<Record<JournalField, string>>
  tier: Survivor['tier']; classId: string; bio: Record<string, string>; morality?: string | null
  weapons?: { melee?: string; long?: string; short?: string }
}

export const BLUNT = ['2x4', 'hammer', 'wrench', 'crowbar', 'pipe', 'bat', 'sledgehammer', 'golf-club']
export const BLADED = ['switchblade', 'axe', 'machete']

const zeros = <K extends string>(keys: readonly K[]) => Object.fromEntries(keys.map((k) => [k, 0])) as Record<K, number>
export const uid = (state: Survivor) => `i${state.nextUid++}`

export function createSurvivor(input: CreationInput, rules: string[]): Survivor {
  const name = input.journal.name?.trim()
  if (!name) throw new RuleError('Överlevaren behöver ett namn.', 'The survivor needs a name.', 26)
  if (!['novice', 'capable', 'veteran'].includes(input.tier)) throw new RuleError('Välj startnivå.', 'Choose a starting tier.', 27)
  if (!CLASSES.some((x) => x.id === input.classId)) throw new RuleError('Välj klass.', 'Choose a class.', 29)
  for (const q of BIO) if (!q.options.some((o) => o.id === input.bio[q.id])) throw new RuleError(`Svara på frågan: ${q.label[0]}`, `Answer the question: ${q.label[1]}`, 28)
  const morality = rules.includes('morality') ? input.morality ?? null : null
  if (rules.includes('morality') && !MORALITY.some((x) => x.id === morality)) throw new RuleError('Välj moral.', 'Choose a morality.', 30)

  const grounded = rules.includes('grounded')
  const state: Survivor = {
    journal: Object.fromEntries(JOURNAL_FIELDS.map((k) => [k, String(input.journal[k] ?? '').slice(0, 4000)])),
    tier: input.tier, classId: input.classId, bio: Object.fromEntries(BIO.map((q) => [q.id, input.bio[q.id]])), morality,
    perks: {}, health: STARTING_HEALTH, parts: 0, pills: grounded ? 0 : { novice: 100, capable: 250, veteran: 400 }[input.tier],
    ammo: zeros(AMMO), specialArrows: { fire: 0, explosive: 0 }, materials: zeros(MATERIALS), throwables: zeros(THROWABLES), bottleBrick: null, molotov: { burn: 0, spread: false }, brassKnuckles: false,
    kits: 0, medicine: 0, shivs: 0, shivWear: 0, guns: [], melee: [], active: 'unarmed',
    gear: grounded ? [] : input.tier === 'novice' ? ['flashlight'] : ['flashlight', 'gasMask'], worn: grounded ? [] : ['flashlight'], pack: [],
    wounds: [], infection: null, immune: false, trauma: 0, zeroHits: 0, sporeTurns: 0, inspiration: false, rerolls: { day: 1, used: 0 }, day: 1,
    dead: false, rescued: false, zone: null, encounter: null, bodies: [], offer: null, nextUid: 1,
  }
  if (!grounded) {
    const pick = (value: string | undefined, allowed: string[], sv: string, en: string) => {
      if (!value || !allowed.includes(value)) throw new RuleError(sv, en, 27)
      return value
    }
    const w = input.weapons ?? {}
    const guns = [...GUN.values()]
    const melee = input.tier === 'novice' ? '2x4' : pick(w.melee, input.tier === 'capable' ? BLUNT : BLADED, 'Välj ett tillåtet närstridsvapen.', 'Choose an allowed melee weapon.')
    const long = input.tier === 'novice' ? null : input.tier === 'capable' ? 'hunting-rifle' : pick(w.long, guns.filter((g) => g.size === 'long').map((g) => g.id), 'Välj ett långt vapen.', 'Choose a long gun.')
    const short = input.tier === 'novice' ? 'pistol' : pick(w.short, input.tier === 'capable' ? ['pistol', 'revolver'] : guns.filter((g) => g.size === 'short').map((g) => g.id), 'Välj ett kort vapen.', 'Choose a short gun.')
    addMelee(state, melee)
    // The book gives no starting ammunition. Weapons start loaded, with no reserve.
    if (long) addGun(state, long, GUN.get(long)!.capacity)
    const gun = addGun(state, short, GUN.get(short)!.capacity)
    state.active = gun.uid
  }
  return state
}

// ── Derived values ─────────────────────────────────────────
export const perk = (state: Survivor, id: string) => state.perks[id] ?? 0
export const maxHealth = (state: Survivor) => [25, 50, 75, 100][perk(state, 'life')]
export const toolLevel = (state: Survivor) => 1 + perk(state, 'workbench')

/** Bonuses from character creation, before upgrades. */
export function creationBonus(state: Pick<Survivor, 'classId' | 'bio' | 'morality'>): Record<SkillId, number> {
  const total = zeros(SKILLS)
  const add = (choice?: { bonus: SkillId[] }) => choice?.bonus.forEach((skill) => { total[skill]++ })
  for (const q of BIO) add(q.options.find((o) => o.id === state.bio[q.id]))
  add(CLASSES.find((x) => x.id === state.classId))
  add(MORALITY.find((x) => x.id === state.morality))
  return total
}
export interface SkillValue { modifier: number; die: 10 | 12 }
export function skillValue(state: Survivor, skill: SkillId): SkillValue {
  return { modifier: creationBonus(state)[skill] + perk(state, MOD_PERKS[skill]), die: perk(state, DIE_PERKS[skill]) ? 12 : 10 }
}

export interface BonusPart { label: Bilingual; value: number }
/** Everything that changes a roll with this skill right now. */
export function situational(state: Survivor, skill: SkillId, tags: string[] = []): { parts: BonusPart[]; edge: number } {
  const parts: BonusPart[] = []
  let edge = 0
  const add = (sv: string, en: string, value: number) => { if (value) parts.push({ label: [sv, en], value }) }
  const tool = state.melee.find((x) => x.uid === state.active)
  if (skill === 'maintenance' && tool && (tool.id === 'hammer' || tool.id === 'wrench')) add('Verktyg i handen', 'Tool in hand', 1)
  if (skill === 'elusive' && state.worn.includes('bodyArmor')) add('Skyddsväst', 'Body armor', -3)
  if (skill === 'instinct' && state.worn.includes('helmet')) add('Hjälm', 'Helmet', -2)
  if (skill === 'elusive' && tags.includes('stealth')) add('Cold Blooded', 'Cold Blooded', perk(state, 'coldBlooded'))
  for (const id of state.wounds) {
    const wound = WOUNDS[id]
    add(...wound.name, (wound.mods?.[skill] ?? 0) + (wound.allMods ?? 0))
    if (wound.disadvantage) edge = -1
  }
  const t = state.trauma
  const T = 'Trauma'
  if (t === 1) add(T, T, tags.includes('dodge') ? 2 - 1 : ({ brutality: -1, elusive: -1, aiming: -1 } as Partial<Record<SkillId, number>>)[skill] ?? 0)
  if (t === 2 && skill === 'elusive' && tags.includes('fleeing')) add(T, T, 3)
  if (t === 2 && tags.includes('injurer')) add(T, T, -2)
  if (t === 3) add(T, T, ({ brutality: 4, elusive: -3, instinct: -2 } as Partial<Record<SkillId, number>>)[skill] ?? 0)

  if (state.zone?.dark) {
    const lit = state.worn.includes('flashlight')
    if (!lit && ['instinct', 'survival', 'aiming', 'scavenging', 'maintenance'].includes(skill)) edge -= 1
    if (skill === 'instinct' && perk(state, 'nightVision')) edge += 1
  }
  return { parts, edge: Math.max(-1, Math.min(1, edge)) }
}

export function gunStats(gun: OwnedGun): GunStats {
  const base = GUN.get(gun.id)!
  const stats: GunStats = { damage: base.damage, rate: base.rate, capacity: base.capacity, reload: base.reload, ap: base.ap, ignite: base.ignite, anyRange: !base.close }
  for (const path of base.upgrades) path.steps.slice(0, gun.upgrades[path.id] ?? 0).forEach((step) => Object.assign(stats, step.set))
  return stats
}
export const meleeDurability = (state: Survivor, id: string) => {
  const base = MELEE_BY_ID.get(id)!.durability
  return base == null ? null : base + (id === 'riot-shield' ? 0 : perk(state, 'durable'))
}

// ── Carrying things ────────────────────────────────────────
export function packLines(state: Survivor): number {
  return state.pack.length + state.guns.filter((g) => g.slot === 'pack').length + state.melee.filter((x) => x.slot === 'pack').length
    + state.gear.filter((g) => !state.worn.includes(g) && !g.endsWith('Holster')).length
}
export function freeSlot(state: Survivor, size: 'long' | 'short' | 'melee'): Slot {
  if (size === 'melee') return state.melee.some((x) => x.slot === 'melee') ? 'pack' : 'melee'
  if (!state.guns.some((g) => g.slot === size)) return size
  const holster = `${size}Holster` as const
  return state.gear.includes(holster) && !state.guns.some((g) => g.slot === holster) ? holster : 'pack'
}
export function addGun(state: Survivor, id: string, loaded = 0): OwnedGun {
  const base = GUN.get(id)
  if (!base) throw new RuleError('Okänt vapen.', 'Unknown weapon.')
  const gun: OwnedGun = { uid: uid(state), id, slot: freeSlot(state, base.size), loaded, upgrades: {}, silencer: 0 }
  state.guns.push(gun)
  return gun
}
export function addMelee(state: Survivor, id: string): OwnedMelee | null {
  if (id === 'shiv') { state.shivs++; return null }
  if (!MELEE_BY_ID.has(id)) throw new RuleError('Okänt vapen.', 'Unknown weapon.')
  const weapon: OwnedMelee = { uid: uid(state), id, slot: freeSlot(state, 'melee'), durability: meleeDurability(state, id), bladed: false }
  state.melee.push(weapon)
  return weapon
}
export function addThrowable(state: Survivor, id: ThrowableId, count = 1): number {
  const added = Math.min(count, MAX_THROWABLES - state.throwables[id])
  state.throwables[id] += added
  return added
}
