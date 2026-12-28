// Numbers from the Last Standing core book, each with its printed page.
// Checked against the page images, not only the OCR text.
import type { Bilingual } from '../types'

export const SKILLS = ['brutality', 'aiming', 'elusive', 'instinct', 'scavenging', 'survival', 'maintenance', 'medicine'] as const
export type SkillId = (typeof SKILLS)[number]

export const SKILL_NAMES: Record<SkillId, Bilingual> = {
  brutality: ['Råstyrka', 'Brutality'], aiming: ['Sikte', 'Aiming'], elusive: ['Smidighet', 'Elusive'], instinct: ['Instinkt', 'Instinct'],
  scavenging: ['Söka förråd', 'Scavenging'], survival: ['Överlevnad', 'Survival'], maintenance: ['Underhåll', 'Maintenance'], medicine: ['Medicin', 'Medicine'],
}
export const SKILL_PAGES: Record<SkillId, number> = { brutality: 15, aiming: 16, elusive: 17, instinct: 18, scavenging: 19, survival: 20, maintenance: 21, medicine: 22 }

// ── Character creation, p. 27–30 ───────────────────────────
export interface Choice { id: string; label: Bilingual; bonus: SkillId[] }
const c = (id: string, sv: string, en: string, ...bonus: SkillId[]): Choice => ({ id, label: [sv, en], bonus })

export interface BioQuestion { id: string; label: Bilingual; options: Choice[] }
export const BIO: BioQuestion[] = [
  { id: 'age2013', label: ['Hur gammal var du vid utbrottet 2013?', 'How old were you when the outbreak began in 2013?'], options: [
    c('not-born', 'Inte född', 'Not born', 'survival'), c('child', 'Barn', 'Child', 'elusive'), c('teen', 'Tonåring', 'Teen', 'scavenging'),
    c('young-adult', 'Ung vuxen', 'Young adult', 'instinct'), c('adult', 'Vuxen', 'Adult', 'brutality')] },
  { id: 'body', label: ['Atletisk eller vig?', 'Athletic or agile?'], options: [c('athletic', 'Atletisk', 'Athletic', 'brutality'), c('agile', 'Vig', 'Agile', 'elusive')] },
  { id: 'food', label: ['Jägare eller samlare?', 'Hunter or gatherer?'], options: [c('hunter', 'Jägare', 'Hunter', 'aiming'), c('gatherer', 'Samlare', 'Gatherer', 'scavenging')] },
  { id: 'mind', label: ['Händig eller akademisk?', 'Handy or academic?'], options: [c('handy', 'Händig', 'Handy', 'maintenance'), c('academic', 'Akademisk', 'Academic', 'medicine')] },
  { id: 'sense', label: ['Överlevare eller instinktiv?', 'Survivalist or instinctual?'], options: [c('survivalist', 'Överlevare', 'Survivalist', 'survival'), c('instinctual', 'Instinktiv', 'Instinctual', 'instinct')] },
  { id: 'trait', label: ['Drag', 'Trait'], options: [
    c('hopeful', 'Hoppfull', 'Hopeful', 'medicine'), c('helpful', 'Hjälpsam', 'Helpful', 'maintenance'), c('cautious', 'Försiktig', 'Cautious', 'instinct'),
    c('ruthless', 'Skoningslös', 'Ruthless', 'brutality'), c('focused', 'Fokuserad', 'Focused', 'aiming'), c('thorough', 'Grundlig', 'Thorough', 'scavenging'), c('resilient', 'Tålig', 'Resilient', 'survival')] },
  { id: 'motivation', label: ['Vad driver dig?', 'What is your motivation?'], options: [
    c('endure', 'Att uthärda och överleva', 'To endure and survive', 'instinct'), c('belong', 'Att tillhöra en gemenskap', 'To be part of a community', 'maintenance'),
    c('paradise', 'Att hitta paradiset', 'To find paradise', 'survival'), c('avoid', 'Att undvika fara', 'To avoid danger', 'elusive'),
    c('cure', 'Att hitta botemedlet', 'To find the cure', 'medicine'), c('prepared', 'Att vara redo för allt', 'To be prepared for anything', 'scavenging'),
    c('defend', 'Att skydda mig och mina nära', 'To defend myself and loved ones', 'aiming'), c('kill', 'Att döda mina fiender', 'To kill my enemies', 'brutality')] },
]
export const CLASSES: Choice[] = [
  c('citizen', 'Medborgare', 'Citizen', 'maintenance', 'scavenging'), c('smuggler', 'Smugglare', 'Smuggler', 'instinct', 'elusive'),
  c('firefly', 'Firefly', 'Firefly', 'aiming', 'medicine'), c('survivor', 'Överlevare', 'Survivor', 'survival', 'scavenging'),
  c('soldier', 'Soldat', 'Soldier', 'aiming', 'brutality'), c('renegade', 'Avfälling', 'Renegade', 'brutality', 'instinct'),
]
export const MORALITY: Choice[] = [
  c('good', 'Godhjärtad', 'Good-natured', 'medicine'), c('unpredictable', 'Oberäknelig', 'Unpredictable', 'scavenging'), c('grey', 'Moralisk gråzon', 'Moral grey', 'elusive'),
  c('lawless', 'Laglös', 'Lawless', 'survival'), c('honest', 'Ärlig', 'Honest', 'instinct'), c('irredeemable', 'Oförlåtlig', 'Irredeemable', 'brutality'),
]
export const STARTING_HEALTH = 25

// ── Guns, p. 40–55 ─────────────────────────────────────────
export const AMMO = ['9mm', '.357', '.44', '.308', '5.56', '7.62', '.45-70', 'shell', 'arrow', 'fuel'] as const
export type AmmoId = (typeof AMMO)[number]
/** Set by an upgrade. Only the listed stats change. */
export interface GunStats {
  damage: string; rate: number; capacity: number
  /** Rounds per reload action. 'full' for magazines, clips and canisters. */
  reload: number | 'full'
  /** Hits needed to breach armor. 0 = automatic. */
  ap: number
  aim?: number; reloadAndFire?: boolean; freeReload?: boolean; anyRange?: boolean; allBarrels?: boolean
  doubleDamage?: boolean; ignite?: string; recoverArrow?: 'kill' | 'aim10'
}
export interface UpgradeStep { tool: number; parts: number; set: Partial<GunStats>; note?: string }
export interface UpgradePath { id: string; name: Bilingual; steps: UpgradeStep[] }
export interface Gun extends GunStats {
  id: string; name: string; page: number; size: 'long' | 'short'; ammo: AmmoId; craft: number
  /** Half damage unless the target is within arm's length. */
  close?: boolean
  perShot?: number; silent?: boolean; fire?: boolean
  upgrades: UpgradePath[]
}
const u = (id: string, sv: string, en: string, ...steps: [tool: number, parts: number, set: Partial<GunStats>, note?: string][]): UpgradePath =>
  ({ id, name: [sv, en], steps: steps.map(([tool, parts, set, note]) => ({ tool, parts, set, ...(note && { note }) })) })
const rate = (...steps: [number, number, number][]) => u('rate', 'Eldhastighet', 'Fire rate', ...steps.map(([t, p, r]) => [t, p, { rate: r }] as [number, number, Partial<GunStats>]))
const cap = (...steps: [number, number, number][]) => u('capacity', 'Kapacitet', 'Capacity', ...steps.map(([t, p, n]) => [t, p, { capacity: n }] as [number, number, Partial<GunStats>]))
const load = (...steps: [number, number, number][]) => u('reload', 'Omladdning', 'Reload speed', ...steps.map(([t, p, n]) => [t, p, { reload: n }] as [number, number, Partial<GunStats>]))
const power = (...steps: [number, number, string][]) => u('damage', 'Skada', 'Damage', ...steps.map(([t, p, d]) => [t, p, { damage: d }] as [number, number, Partial<GunStats>]))
const aim = (...steps: [number, number, number][]) => u('aim', 'Riktmedel', 'Sights', ...steps.map(([t, p, n]) => [t, p, { aim: n }] as [number, number, Partial<GunStats>]))

export const GUNS: Gun[] = [
  { id: 'pistol', name: 'Pistol', page: 40, size: 'short', damage: '1d8+1d6', rate: 1, ammo: '9mm', capacity: 7, reload: 'full', ap: 3, craft: 150, upgrades: [
    // The book prints no tool level for the first step, so none is required.
    u('reload', 'Omladdning', 'Reload speed', [1, 15, { freeReload: true }, 'when empty'], [2, 25, { reloadAndFire: true }]), rate([1, 30, 2], [2, 40, 3]), cap([1, 20, 12], [3, 30, 21])] },
  { id: 'revolver', name: 'Revolver', page: 41, size: 'short', damage: '1d12+1d8', rate: 1, ammo: '.357', capacity: 6, reload: 2, ap: 2, craft: 180, upgrades: [load([1, 20, 4], [3, 30, 6]), rate([2, 30, 2], [3, 40, 3])] },
  { id: 'magnum', name: 'Magnum', page: 42, size: 'short', damage: '1d20+1d6', rate: 1, ammo: '.44', capacity: 5, reload: 2, ap: 1, craft: 250, upgrades: [
    load([1, 15, 3], [4, 25, 5]), rate([3, 30, 2], [4, 30, 3]), u('ap', 'Pansarbrytande', 'Armor piercing', [3, 75, { ap: 0 }]), aim([2, 30, 2])] },
  { id: 'shorty', name: 'Shorty', page: 43, size: 'short', damage: '1d10+1d8+1d6', close: true, rate: 1, ammo: 'shell', capacity: 2, reload: 'full', ap: 1, craft: 375, upgrades: [
    cap([2, 20, 4], [4, 30, 6]), u('reload', 'Omladdning', 'Reload speed', [3, 35, { reloadAndFire: true }]), rate([1, 30, 2], [4, 50, 3]), aim([2, 15, 1]), u('range', 'Räckvidd', 'Range', [2, 35, { anyRange: true }])] },
  { id: 'hunting-pistol', name: 'Hunting Pistol', page: 44, size: 'short', damage: '1d20', rate: 1, ammo: '.308', capacity: 1, reload: 1, ap: 1, craft: 340, upgrades: [
    power([3, 30, '1d20+1d10'], [3, 40, '1d20+1d12'], [4, 50, '2d20']), u('reload', 'Omladdning', 'Reload speed', [2, 20, { reloadAndFire: true }]), u('ap', 'Pansarbrytande', 'Armor piercing', [2, 25, { ap: 0 }]), aim([3, 25, 1])] },
  { id: 'hunting-rifle', name: 'Hunting Rifle', page: 45, size: 'long', damage: '1d20+1d10', rate: 1, ammo: '.308', capacity: 1, reload: 'full', ap: 1, craft: 240, upgrades: [
    power([1, 15, '1d20+1d12'], [3, 25, '2d20']), u('reload', 'Omladdning', 'Reload speed', [2, 20, { reloadAndFire: true }]), cap([2, 30, 3], [3, 30, 7]), u('ap', 'Pansarbrytande', 'Armor piercing', [2, 25, { ap: 0 }]), aim([3, 35, 2])] },
  { id: 'pump-shotgun', name: 'Pump Shotgun', page: 46, size: 'long', damage: '1d12+1d10+1d8', close: true, rate: 1, ammo: 'shell', capacity: 4, reload: 1, ap: 1, craft: 400, upgrades: [
    cap([1, 20, 6], [3, 30, 8]), load([3, 35, 3]), rate([4, 30, 2]), aim([2, 15, 1], [3, 40, 2]), u('range', 'Räckvidd', 'Range', [2, 35, { anyRange: true }]), power([4, 50, '1d20+1d12+1d8'])] },
  { id: 'bow', name: 'Bow', page: 47, size: 'long', damage: '1d20', rate: 1, ammo: 'arrow', capacity: 1, reload: 1, ap: 4, craft: 195, silent: true, upgrades: [
    u('reload', 'Snabbdrag', 'Quick draw', [2, 30, { reloadAndFire: true }]), rate([3, 25, 2]), u('damage', 'Skada', 'Damage', [4, 50, { doubleDamage: true }]), aim([3, 35, 2]),
    u('recover', 'Pilexpert', 'Arrow expert', [1, 20, { recoverArrow: 'kill' }], [2, 40, { recoverArrow: 'aim10' }])] },
  { id: 'double-barrel', name: 'Double Barrel Shotgun', page: 48, size: 'long', damage: '2d12', rate: 1, ammo: 'shell', capacity: 2, reload: 1, ap: 1, craft: 280, upgrades: [
    aim([3, 30, 2]), load([2, 25, 2]), rate([3, 35, 2]), u('barrels', 'Dubbel avtryckare', 'Double trigger', [3, 25, { allBarrels: true }]), power([4, 20, '3d12'])] },
  { id: 'frontier-rifle', name: 'Frontier Rifle', page: 49, size: 'long', damage: '1d20+1d4', rate: 1, ammo: '.45-70', capacity: 4, reload: 1, ap: 2, craft: 220, upgrades: [cap([2, 25, 10]), rate([3, 20, 2], [4, 35, 3]), load([2, 40, 4])] },
  { id: 'battle-rifle', name: 'Battle Rifle', page: 50, size: 'long', damage: '1d20+1d8', rate: 2, ammo: '7.62', capacity: 20, reload: 'full', ap: 0, craft: 440, upgrades: [aim([3, 35, 2])] },
  { id: 'assault-rifle', name: 'Assault Rifle', page: 51, size: 'long', damage: '3d8', rate: 1, perShot: 3, ammo: '5.56', capacity: 12, reload: 'full', ap: 1, craft: 350, upgrades: [
    power([3, 35, '3d10'], [4, 40, '3d12']), u('reload', 'Omladdning', 'Reload speed', [1, 30, { reloadAndFire: true }]), rate([2, 30, 2], [3, 40, 3]), u('ap', 'Pansarbrytande', 'Armor piercing', [3, 25, { ap: 0 }]),
    aim([2, 25, 1], [3, 35, 2], [4, 45, 3]), cap([3, 30, 18])] },
  { id: 'semi-auto', name: 'Semi-Auto Rifle', page: 52, size: 'long', damage: '1d12+1d4', rate: 2, ammo: '5.56', capacity: 8, reload: 'full', ap: 2, craft: 300, upgrades: [
    power([3, 80, '1d12+3d4']), rate([2, 25, 3], [3, 50, 5]), aim([3, 80, 2]), cap([2, 40, 12], [3, 60, 20])] },
  { id: 'tactical-shotgun', name: 'Tactical Shotgun', page: 53, size: 'long', damage: '2d10', rate: 2, ammo: 'shell', capacity: 2, reload: 2, ap: 1, craft: 270, upgrades: [cap([2, 25, 4], [3, 30, 6]), aim([3, 35, 1]), power([4, 40, '3d10'])] },
  { id: 'military-sniper', name: 'Military Sniper Rifle', page: 54, size: 'long', damage: '3d20', rate: 1, ammo: '7.62', capacity: 1, reload: 'full', ap: 0, craft: 520, upgrades: [] },
  { id: 'flamethrower', name: 'Flamethrower', page: 55, size: 'long', damage: '1d10+1d6+1d4', rate: 1, ammo: 'fuel', capacity: 3, reload: 'full', ap: 0, craft: 360, fire: true, ignite: '1d6', upgrades: [
    cap([1, 20, 5], [4, 30, 7]), rate([4, 40, 2]), u('ignite', 'Antändning', 'Ignition', [2, 20, { ignite: '1d8' }], [3, 35, { ignite: '1d10' }], [4, 50, { ignite: '1d12' }])] },
]

// ── Melee, p. 56–68 ────────────────────────────────────────
export interface Melee {
  id: string; name: string; page: number; damage: string
  /** Attacks before it breaks. Null = never breaks. */
  durability: number | null
  /** Hits needed to breach armor. Null = cannot. */
  ap: number | null
  craft: number | null; bladeable?: boolean
}
const m = (id: string, name: string, page: number, damage: string, durability: number | null, ap: number | null, craft: number | null, bladeable = false): Melee => ({ id, name, page, damage, durability, ap, craft, ...(bladeable && { bladeable }) })
export const MELEE: Melee[] = [
  m('2x4', '2x4', 57, '1d8+1d4', 3, null, 50), m('hammer', 'Hammer', 58, '1d8', 10, 4, 75), m('wrench', 'Wrench', 58, '1d8', 10, 4, 75), m('crowbar', 'Crowbar', 59, '1d10+1d4', 7, 3, 100),
  m('pipe', 'Pipe', 60, '1d12+1d4', 9, 2, 130, true), m('bat', 'Bat', 61, '1d10+1d8', 6, 2, 150, true), m('sledgehammer', 'Sledgehammer', 62, '1d20', 4, 1, 180),
  m('golf-club', 'Golf Club', 63, '1d8+1d6', 6, 3, null), m('riot-shield', 'Riot Shield', 64, '1d12', 5, null, 200), m('switchblade', 'Switchblade', 66, '1d6+1d4', null, null, 450),
  m('axe', 'Axe', 67, '1d20+1d6', 5, 1, 200), m('machete', 'Machete', 68, '1d20+1d12', 4, 1, 250),
]
export const UNARMED: Melee = m('unarmed', 'Hand to hand', 56, '1d6', null, null, null)

// ── Throwables p. 71–76 and crafting p. 108 ────────────────
export const MATERIALS = ['binding', 'rag', 'alcohol', 'blade', 'sugar', 'explosive'] as const
export type MaterialId = (typeof MATERIALS)[number]
export const MATERIAL_NAMES: Record<MaterialId, Bilingual> = { binding: ['Bindning', 'Binding'], rag: ['Trasa', 'Rag'], alcohol: ['Alkohol', 'Alcohol'], blade: ['Blad', 'Blade'], sugar: ['Socker', 'Sugar'], explosive: ['Sprängämne', 'Explosive'] }
export const THROWABLES = ['smoke', 'trapMine', 'nailBomb', 'pipeBomb', 'molotov'] as const
export type ThrowableId = (typeof THROWABLES)[number]
export const THROWABLE_NAMES: Record<ThrowableId, Bilingual> = { smoke: ['Rökbomb', 'Smoke bomb'], trapMine: ['Trampmina', 'Trap mine'], nailBomb: ['Spikbomb', 'Nail bomb'], pipeBomb: ['Rörbomb', 'Pipe bomb'], molotov: ['Molotov', 'Molotov'] }
export const THROWABLE_DAMAGE: Record<ThrowableId, string | null> = { smoke: null, trapMine: '1d20+1d12+1d10+1d8+1d6+1d4', nailBomb: '5d8', pipeBomb: '4d10', molotov: '5d6' }
export const MAX_THROWABLES = 3
export const BACKPACK_LINES = 22

export type CraftId = ThrowableId | 'shiv' | 'arrow' | 'fireArrow' | 'explosiveArrow' | 'firstAid'
export const RECIPES: Record<CraftId, Partial<Record<MaterialId | 'arrow', number>>> = {
  molotov: { rag: 1, alcohol: 1 }, nailBomb: { blade: 1, explosive: 1 }, pipeBomb: { explosive: 2 }, smoke: { sugar: 1, explosive: 1 }, trapMine: { explosive: 3 },
  shiv: { blade: 1, binding: 1 }, arrow: { blade: 1, binding: 1 }, fireArrow: { arrow: 1, binding: 1, rag: 1, alcohol: 1 }, explosiveArrow: { arrow: 1, binding: 1, explosive: 1 }, firstAid: { rag: 1, alcohol: 1 },
}
export const CRAFT_NAMES: Record<CraftId, Bilingual> = { ...THROWABLE_NAMES, shiv: ['Shiv', 'Shiv'], arrow: ['Pil', 'Arrow'], fireArrow: ['Brandpil', 'Fire arrow'], explosiveArrow: ['Sprängpil', 'Explosive arrow'], firstAid: ['Förbandslåda', 'First aid kit'] }

// ── Gear, p. 39, 70, 111 ───────────────────────────────────
export const GEAR = ['flashlight', 'gasMask', 'bodyArmor', 'helmet', 'scanner', 'guitar', 'shortHolster', 'longHolster'] as const
export type GearId = (typeof GEAR)[number]
export const GEAR_INFO: Record<GearId, { name: Bilingual; craft: number | null; page: number }> = {
  flashlight: { name: ['Ficklampa', 'Flashlight'], craft: 50, page: 111 }, gasMask: { name: ['Gasmask', 'Gas mask'], craft: 100, page: 111 },
  bodyArmor: { name: ['Skyddsväst', 'Body armor'], craft: 250, page: 111 }, helmet: { name: ['Stridshjälm', 'Combat helmet'], craft: 150, page: 111 },
  scanner: { name: ['Infektionsskanner', 'Infection scanner'], craft: 200, page: 111 }, guitar: { name: ['Gitarr', 'Guitar'], craft: 300, page: 111 },
  shortHolster: { name: ['Hölster, kort vapen', 'Short gun holster'], craft: 75, page: 39 }, longHolster: { name: ['Hölster, långt vapen', 'Long gun holster'], craft: 75, page: 39 },
}
export const SILENCER = { craft: 50, shots: [3, 5, 7, 10], page: 70 }

// ── Survival upgrades paid with pills, p. 32–34 and 70 ─────
export interface Perk { id: string; name: string; costs: number[]; page: number; group: 'skills' | 'survival' | 'combat'; effect: Bilingual }
const mod = (id: string, name: string, skill: SkillId, ...costs: number[]): Perk => ({ id, name, costs, page: 32, group: 'skills', effect: [`+1 ${SKILL_NAMES[skill][0]} per steg`, `+1 ${SKILL_NAMES[skill][1]} per tier`] })
const d12 = (id: string, name: string, skill: SkillId, cost: number): Perk => ({ id, name, costs: [cost], page: 32, group: 'skills', effect: [`${SKILL_NAMES[skill][0]} slås med T12`, `${SKILL_NAMES[skill][1]} uses a d12`] })
const s = (id: string, name: string, costs: number[], sv: string, en: string): Perk => ({ id, name, costs, page: 33, group: 'survival', effect: [sv, en] })
const f = (id: string, name: string, costs: number[], sv: string, en: string): Perk => ({ id, name, costs, page: 34, group: 'combat', effect: [sv, en] })
export const MOD_PERKS: Record<SkillId, string> = { brutality: 'aggression', aiming: 'steady', instinct: 'awareness', elusive: 'agile', scavenging: 'scavenger', survival: 'survivalist', medicine: 'healer', maintenance: 'engineer' }
export const DIE_PERKS: Record<SkillId, string> = { brutality: 'hardRoad', aiming: 'accuracy', instinct: 'perception', elusive: 'endurance', scavenging: 'looter', survival: 'ranger', medicine: 'doctor', maintenance: 'repair' }
export const PERKS: Perk[] = [
  mod('aggression', 'Aggression', 'brutality', 40, 50, 60), mod('steady', 'Steady', 'aiming', 40, 50, 60), mod('awareness', 'Awareness', 'instinct', 30, 40, 50), mod('agile', 'Agile', 'elusive', 50, 60, 70),
  mod('scavenger', 'Scavenger', 'scavenging', 30, 40, 50), mod('survivalist', 'Survivalist', 'survival', 20, 30, 40), mod('healer', 'Healer', 'medicine', 20, 30, 40), mod('engineer', 'Engineer', 'maintenance', 20, 30, 40),
  d12('hardRoad', 'Hard Road', 'brutality', 80), d12('accuracy', 'Accuracy', 'aiming', 80), d12('perception', 'Perception', 'instinct', 70), d12('endurance', 'Endurance', 'elusive', 90),
  d12('looter', 'Looter', 'scavenging', 70), d12('ranger', 'Ranger', 'survival', 60), d12('doctor', 'Doctor', 'medicine', 60), d12('repair', 'Repair', 'maintenance', 60),
  s('crow', 'Crow', [30, 50, 70], 'Fler piller, delar och föremål när du söker', 'More pills, parts and items when scavenging'), s('nightVision', 'Night Vision', [70], 'Fördel på Instinkt i mörker', 'Advantage on Instinct in the dark'),
  s('medic', 'Medic', [25, 50, 75], 'Förbandslådor ger 20, 35, 50 hälsa + slag', 'First aid kits give 20, 35, 50 health + roll'), s('shanks', 'Shanks', [40], 'En shiv räcker till två användningar', 'A shiv lasts for two uses'),
  s('endureAndSurvive', 'Endure and Survive', [20, 40, 60], 'Läk T6, T12, T20 en gång per strid utan förbandslåda', 'Heal d6, d12, d20 once per combat without a kit'),
  s('life', 'Life', [60, 80, 100], 'Högsta hälsa 50, 75, 100', 'Max health 50, 75, 100'), s('workbench', 'Workbench', [50, 80, 110], 'Verktygsnivå 2, 3, 4', 'Tool level 2, 3, 4'), s('resilience', 'Resilience', [30, 60, 90], '1, 2, 3 omslag per dag', '1, 2, 3 rerolls per day'),
  f('bloodyKnuckles', 'Bloody Knuckles', [30, 50, 70], 'Obeväpnad skada T8, T10, T12', 'Unarmed damage d8, d10, d12'), f('durable', 'Durable', [25, 40, 55], '+1 hållbarhet på närstridsvapen per steg', '+1 melee durability per tier'),
  f('fighter', 'Fighter', [25, 50, 75], 'Två svingar, tre svingar, tredje gör dubbel skada', 'Two swings, three swings, the third does double damage'), f('momentum', 'Momentum', [90], 'Extra attack efter ett dödande slag', 'Extra attack after a killing blow'),
  f('coldBlooded', 'Cold Blooded', [30, 60, 90], '+1, +2, +3 på smygande', '+1, +2, +3 to stealth'), f('adrenaline', 'Adrenaline Rush', [20, 40, 60], 'Vid 10 hälsa eller mindre: +T4, T6, T8 på färdighetsslag', 'At 10 health or less: +d4, d6, d8 on skill checks'),
  f('fury', 'Fury', [70], 'Fördel på ett slag med Råstyrka per strid, även efter slaget', 'Advantage on one Brutality roll per combat, even after rolling'), f('precision', 'Precision', [70], 'Fördel på ett slag med Sikte per strid, även efter slaget', 'Advantage on one Aiming roll per combat, even after rolling'),
  f('coverFire', 'Cover Fire', [60], 'Gratis skott med nackdel när du tar skydd', 'Free shot at disadvantage when taking cover'), f('suppressingFire', 'Suppressing Fire', [50], 'Tryck ner en fiende med dubbel ammunition', 'Pin down an enemy for double ammunition'),
  f('extraKick', 'Extra Kick', [50, 80], 'Lägg till din bonus, sedan dubbla bonusen, på skadan', 'Add your modifier, then twice the modifier, to damage'), f('lastChance', 'Last Chance', [90], 'Första gången du når 0 i en strid stannar du på 1', 'The first time you drop to 0 in a combat you stay at 1'),
  { id: 'assassin', name: 'Assassin', costs: [30, 50, 70], page: 70, group: 'combat', effect: ['Ljuddämpare håller 5, 7, 10 skott', 'Silencers last 5, 7, 10 shots'] },
]
/** Molotov upgrades are bought at the workbench with parts, p. 71–73. */
export const MOLOTOV_STEPS: { tool: number; parts: number; damage: string }[] = [{ tool: 2, parts: 35, damage: '6d6' }, { tool: 4, parts: 50, damage: '8d6' }]

// ── Difficulties ───────────────────────────────────────────
export const DIFFICULTIES = ['easy', 'normal', 'difficult', 'impossible'] as const
export type Difficulty = (typeof DIFFICULTIES)[number]
export const SCAVENGE_DC: Record<Difficulty, number> = { easy: 5, normal: 7, difficult: 9, impossible: 11 }
export const GROUNDED_SCAVENGE_DC: Record<Difficulty, number> = { easy: 7, normal: 9, difficult: 11, impossible: 13 }
export const BOOST_DC: Record<Difficulty, number> = { easy: 10, normal: 15, difficult: 15, impossible: 20 }

// ── Loot tables, p. 106–107 ────────────────────────────────
export type LootEntry =
  | { kind: 'parts'; amounts: number[] }
  | { kind: 'pills'; amounts: number[] }
  | { kind: 'item'; id: MaterialId | 'medicine' | 'firstAid' | GearId }
  | { kind: 'ammo'; options: { ammo: AmmoId; count: number | 'magazine' }[] }
  | { kind: 'melee' | 'gun' | 'throwable' | 'gear'; options: string[] }
const parts = (...amounts: number[]): LootEntry => ({ kind: 'parts', amounts })
const pills = (...amounts: number[]): LootEntry => ({ kind: 'pills', amounts })
const item = (id: MaterialId | 'medicine' | 'firstAid' | GearId): LootEntry => ({ kind: 'item', id })
const one = (kind: 'melee' | 'gun' | 'throwable' | 'gear', ...options: string[]): LootEntry => ({ kind, options })
const ammo = (...options: [AmmoId, number | 'magazine'][]): LootEntry => ({ kind: 'ammo', options: options.map(([a, count]) => ({ ammo: a, count })) })
const P6 = [1, 3, 5, 7, 10, 15]
const L6 = [3, 5, 7, 9, 10, 15]
const HUNTING = one('gun', 'hunting-rifle', 'hunting-rifle', 'pump-shotgun', 'double-barrel', 'frontier-rifle', 'bow')
const MILITARY = one('gun', 'tactical-shotgun', 'battle-rifle', 'military-sniper', 'assault-rifle')
const BOMBS = one('throwable', 'molotov', 'pipeBomb', 'nailBomb', 'smoke')
const [rag, alcohol, binding, blade, sugar, explosive] = (['rag', 'alcohol', 'binding', 'blade', 'sugar', 'explosive'] as const).map(item)

export const LOOT_THEMES = ['general', 'medical', 'goods', 'consumables', 'utility', 'crafting', 'military'] as const
export type LootTheme = (typeof LOOT_THEMES)[number]
export const LOOT: Record<LootTheme, LootEntry[]> = {
  general: [
    parts(...P6), pills(...L6), item('medicine'), rag, alcohol, binding, blade, sugar,
    // The general table names the ammunition but not how much. One round is used. See docs.
    ammo(['9mm', 1], ['.357', 1], ['.44', 1], ['.308', 1], ['5.56', 1], ['shell', 1], ['7.62', 1], ['.45-70', 1], ['arrow', 1], ['fuel', 1]),
    item('firstAid'), one('melee', '2x4', 'hammer', 'wrench', 'crowbar', 'pipe', 'pipe', 'bat', 'sledgehammer', 'switchblade', 'shiv', 'axe', 'machete'), BOMBS,
    one('gun', 'pistol', 'pistol', 'revolver', 'magnum', 'shorty', 'hunting-pistol'), HUNTING, one('gun', 'flamethrower'), MILITARY,
    one('gear', 'bodyArmor', 'helmet', 'gasMask', 'gasMask'), item('flashlight'), item('guitar'), one('gear', 'longHolster', 'shortHolster'),
  ],
  // Row 7 is printed "1-2) 15 Pills 2-3) 25 Pills". Read as 1–2 and 3–4.
  medical: [pills(3, 6, 9, 12, 15, 18), item('firstAid'), item('medicine'), alcohol, rag, blade, pills(15, 15, 25, 25), parts(...P6)],
  goods: [pills(...L6), parts(...P6), sugar, alcohol, rag, blade, binding, ammo(['arrow', 1], ['arrow', 3], ['arrow', 5], ['arrow', 7]), ammo(['shell', 2], ['shell', 4], ['shell', 6], ['shell', 8]),
    ammo(['.308', 1], ['.308', 3], ['.308', 7], ['.45-70', 5]), ammo(['.357', 3], ['.357', 6], ['.44', 3], ['.44', 6]), HUNTING],
  consumables: [pills(5, 6, 10, 15, 20, 25), parts(...P6), sugar, alcohol, rag, blade],
  utility: [parts(10, 15, 20, 25), one('melee', 'wrench'), one('melee', 'hammer'), one('melee', 'crowbar'), one('melee', 'sledgehammer'), one('melee', 'axe'), one('melee', '2x4'), binding, blade, explosive, rag, ammo(['fuel', 1])],
  crafting: [pills(2, 4, 6, 8, 10, 12), parts(...P6), sugar, alcohol, rag, blade, binding, BOMBS],
  military: [item('bodyArmor'), item('helmet'), item('gasMask'), parts(...P6), pills(...L6), blade, explosive, ammo(['9mm', 'magazine'], ['5.56', 'magazine'], ['shell', 'magazine'], ['7.62', 'magazine']), ammo(['fuel', 1]), MILITARY],
}
/** Capacity of the unmodified weapon that takes a full magazine or box. */
export const MAGAZINE: Partial<Record<AmmoId, number>> = { '9mm': 7, '5.56': 12, shell: 4, '7.62': 20 }

// ── Damage charts, p. 84 ───────────────────────────────────
export interface Wound {
  id: string; name: Bilingual; page: number
  cure: { kit?: boolean; medicine?: boolean; skill?: number }
  mods?: Partial<Record<SkillId, number>>; allMods?: number; disadvantage?: boolean; noLongGuns?: boolean; immobile?: boolean; bleed?: string
}
const w = (id: string, sv: string, en: string, cure: Wound['cure'], rest: Partial<Wound> = {}): Wound => ({ id, name: [sv, en], page: 84, cure, ...rest })
export const WOUNDS: Record<string, Wound> = Object.fromEntries([
  w('fracturedWrist', 'Bruten handled', 'Fractured wrist', { skill: 2 }, { mods: { brutality: -3, aiming: -3 } }), w('brokenArm', 'Bruten arm', 'Broken arm', { skill: 3 }, { noLongGuns: true }),
  w('crackedRibs', 'Spräckta revben', 'Cracked ribs', { skill: 3 }, { disadvantage: true }), w('shatteredKnee', 'Krossat knä', 'Shattered knee', { skill: 2 }, { mods: { elusive: -3 } }),
  w('infectedWound', 'Infekterat sår', 'Infected wound', { medicine: true }), w('penetrating', 'Kula kvar i såret', 'Bullet in the wound', { medicine: true }),
  w('artery', 'Skadad artär', 'Artery hit', { kit: true }, { immobile: true }), w('bleeding', 'Blödning', 'Bleeding out', { kit: true }, { bleed: '1d6' }), w('ricochet', 'Rikoschett', 'Ricochet', { skill: 1 }, { allMods: -1 }),
].map((x) => [x.id, x]))
/** Index 0 is a roll of 1. Strings starting with "!" are immediate effects. */
export const MELEE_CHART = ['!drop', 'fracturedWrist', 'brokenArm', 'crackedRibs', 'shatteredKnee', '!stun', '!damage:1d20', 'infectedWound'] as const
export const RANGED_CHART = ['penetrating', '!damage:1d6', '!breakWeapon', 'infectedWound', '!knockout', 'artery', 'bleeding', 'ricochet'] as const
/** Effects that armor and helmet prevent, p. 111. */
export const ARMOR_BLOCKS = { melee: { bodyArmor: [4], helmet: [6, 7] }, ranged: { bodyArmor: [1, 4], helmet: [5] } }

// ── Infection, p. 85 ───────────────────────────────────────
export const BITE_ON: Record<string, number> = { runner: 1, stalker: 2, clicker: 3 }
export const BITE_PLACES: { place: Bilingual; tier: 1 | 2 | 3 | null }[] = [
  { place: ['halsen', 'neck'], tier: 1 }, { place: ['ansiktet', 'face'], tier: 1 }, { place: ['huvudet', 'head'], tier: 1 }, { place: ['bålen', 'torso'], tier: 2 }, { place: ['armen', 'arm'], tier: 2 },
  { place: ['axeln', 'shoulder'], tier: 2 }, { place: ['handen', 'hand'], tier: 2 }, { place: ['benet', 'leg'], tier: 3 }, { place: ['foten', 'foot'], tier: 3 }, { place: ['', ''], tier: null },
]
export const BITE_TIME: Record<1 | 2 | 3, Bilingual> = { 1: ['5–15 minuter', '5–15 minutes'], 2: ['2–6 timmar', '2–6 hours'], 3: ['12–24 timmar', '12–24 hours'] }

// ── Enemies, p. 87–102 ─────────────────────────────────────
export interface EnemyAttack { name: string; damage: string | null; range: 'melee' | 'ranged'; stun?: boolean; grab?: boolean }
export interface EnemyType {
  id: string; name: string; page: number; faction: string; infected: boolean; health: [number, number]
  sneak: number; hit: number; dodge: number; grapple?: number; counter?: number
  attacks: EnemyAttack[]; slow?: boolean; armor?: boolean; helmet?: boolean; gear: (GearId | 'firstAid' | 'medicine')[]
  /** Weapon it drops: a gun, melee or throwable id. */
  weapon?: string; deathBlast?: string; harmless?: boolean
}
const inf = (id: string, name: string, page: number, health: [number, number], [sneak, hit, dodge, grapple]: [number, number, number, number?], attacks: EnemyAttack[], rest: Partial<EnemyType> = {}): EnemyType =>
  ({ id, name, page, faction: 'infected', infected: true, health, sneak, hit, dodge, ...(grapple && { grapple }), attacks, gear: [], ...rest })
const claw = (damage: string, name = 'Attack'): EnemyAttack => ({ name, damage, range: 'melee' })

const RANGED = new Set(['pistol', 'revolver', 'magnum', 'pump-shotgun', 'bow', 'hunting-rifle', 'assault-rifle', 'semi-auto', 'military-sniper', 'tactical-shotgun', 'flamethrower', 'pipeBomb', 'molotov', 'smoke', 'brick'])
/** faction, page, then name | weapon | damage | health | hit | sneak | dodge | counter | gear */
const humans = (faction: string, page: number, rows: string): EnemyType[] => rows.trim().split('\n').map((row) => {
  const [name, weapon, damage, health, hit, sneak, dodge, counter, gear = ''] = row.split('|').map((x) => x.trim())
  const items = gear.split(' ').filter(Boolean) as EnemyType['gear']
  return {
    id: name.toLowerCase().replace(/\s+/g, '-'), name, page, faction, infected: false, health: [Number(health), Number(health)], hit: Number(hit), sneak: Number(sneak), dodge: Number(dodge),
    ...(counter && { counter: Number(counter) }), gear: items, armor: items.includes('bodyArmor'), helmet: items.includes('helmet'),
    ...(weapon && { weapon }), ...(weapon === 'bark' && { harmless: true }),
    attacks: weapon === 'bark' ? [] : [{ name: weapon, damage: damage === '-' ? null : damage, range: RANGED.has(weapon) ? 'ranged' : 'melee', ...((weapon === 'smoke' || weapon === 'brick') && { stun: true }) }],
  }
})

export const ENEMIES: EnemyType[] = [
  inf('runner', 'Runner', 87, [15, 25], [7, 7, 7, 8], [claw('3d8')]),
  inf('stalker', 'Stalker', 88, [25, 35], [9, 8, 9, 7], [claw('3d10')]),
  inf('clicker', 'Clicker', 89, [30, 30], [9, 8, 8], [claw('2d12'), claw('2d12')]),
  inf('shambler', 'Shambler', 90, [75, 100], [9, 8, 9, 11], [{ ...claw('6d8', 'Acid'), grab: true }], { deathBlast: '6d6' }),
  inf('bloater', 'Bloater', 91, [150, 200], [9, 5, 8], [{ name: 'Mycotoxin', damage: '2d10', range: 'ranged' }, claw('5d10')], { slow: true }),
  inf('rat-king', 'Rat King', 92, [300, 500], [13, 3, 10], [claw('2d8', 'Stalker'), claw('2d12', 'Clicker'), claw('2d4', 'Acid'), { name: 'Mycotoxin', damage: '2d6', range: 'ranged' }, claw('2d10', 'Bloater')], { slow: true }),
  ...humans('survivors', 94, `
Survivalist|pump-shotgun|1d20|20|6|7|7||flashlight
Scavenger|revolver|1d12|23|7|7|8||
Scrounger|bow|1d20|18|9|8|8||flashlight
Drifter|hunting-rifle|1d20|25|7|6|7||flashlight gasMask
Remnant|machete|1d20|20|6|7|7|7|`),
  ...humans('fedra', 95, `
Riot Control|baton|2d8|20|8|4|6|8|bodyArmor helmet
Soldier|assault-rifle|3d12|30|8|8|8||helmet bodyArmor flashlight gasMask
Security|pistol|2d10|15|6|8|7||
Patrol|assault-rifle|3d10|20|7|7|7||bodyArmor flashlight
Sniper|military-sniper|3d20|17|9|10|9||
Breacher|tactical-shotgun|2d20|18|6|6|8||bodyArmor helmet
Containment Unit|flamethrower|2d20|10|7|5|7||scanner gasMask`),
  ...humans('fireflies', 96, `
Volunteer|pistol|1d10|15|6|6|7||
Merc|pump-shotgun|2d20|30|8|8|8||bodyArmor
Freedom Fighter|hunting-rifle|1d20|20|7|7|7||
Trooper|assault-rifle|3d10|35|9|8|9||
Saboteur|pipeBomb|4d10|17|6|6|7||
Responder|magnum|2d12|25|8|8|8||bodyArmor
Doctor|switchblade|1d6|10|4|5|3||firstAid medicine`),
  ...humans('henchmen', 97, `
Thug|2x4|1d8|12|5|6|5|6|
Enforcer|revolver|1d12|20|7|6|7||
Ruffian|bat|1d10|15|6|6|6|6|
Crew|pistol|1d10|18|7|6|7||
Brawler||1d6|10|4|5|5|5|`),
  ...humans('bandits', 98, `
Robber|pipe|2d10|25|5|6|7|8|
Marauder|pump-shotgun|2d20|30|8|7|8||
Highwayman|magnum|2d20|28|8|6|7||
Psycho|machete|2d20|33|7|6|8|9|
Pillager|axe|2d20|30|8|6|8|10|bodyArmor
Smoker|smoke|-|15|6|6|9||`),
  ...humans('hunters', 99, `
Hunter|hunting-rifle|1d20|27|8|6|7||
Murderer|machete|2d20|30|9|7|9|8|
Raider|pipe|1d20|20|7|6|8|9|
Brigand|revolver|2d12|25|6|7|7||gasMask
Killer|pump-shotgun|2d20|35|7|6|8||
Pyro|molotov|6d6|20|7|5|6||
Ambusher|brick|1d4|15|6|8|6||`),
  ...humans('slavers', 100, `
Conquistador|machete|3d20|40|8|9|9|10|bodyArmor helmet
Trapper|revolver|3d12|25|7|8|7||helmet
Manhunter|hunting-rifle|2d20|30|9|8|9||bodyArmor helmet
Predator|pump-shotgun|2d20|35|8|6|8||bodyArmor
Enslaver|axe|2d20|30|8|8|8|9|helmet
Guard Dog|bark|-|8|5|13|6||`),
  ...humans('cultists', 101, `
Zealot|axe|1d20|35|7|8|8|9|
Acolyte|revolver|1d12|20|7|8|7||
Savage|axe|1d20|25|6|9|8|8|
Follower|bow|1d20|20|8|9|9||
Disciple|hunting-rifle|2d20|25|7|8|6||
The Devoted|sledgehammer|2d20|40|5|5|9|12|`),
  ...humans('liberation', 102, `
Militia|semi-auto|2d12|25|7|6|8||
Squad Member|assault-rifle|3d8|27|8|7|8||bodyArmor flashlight
Anarchist|pipeBomb|5d10|23|7|5|7||
Revolutionary|hunting-rifle|1d20+1d10|22|9|8|10||
Rioter|crowbar|2d10|20|8|6|9||
Liberator|pump-shotgun|2d20|30|6|6|8||
Resistance|pistol|2d10|20|6|7|7||`),
]

const byId = <T extends { id: string }>(list: T[]) => new Map(list.map((x) => [x.id, x]))
export const GUN = byId(GUNS)
export const MELEE_BY_ID = byId([...MELEE, UNARMED])
export const PERK = byId(PERKS)
export const ENEMY = byId(ENEMIES)
