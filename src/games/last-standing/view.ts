// What the player may see of a saved game, and the names shown for actions.
// Difficulties, enemy values and the game master's plans are removed here.
import type { Change } from '../../lib/journal'
import type { Bilingual } from '../types'
import { CRAFT_NAMES, ENEMY, GEAR_INFO, GUN, MELEE_BY_ID, PERK, THROWABLE_NAMES, WOUNDS } from './data'
import type { Action, Fact, Roll, Step } from './engine'
import type { CombatEnemy, Encounter, Survivor, Zone } from './state'

/** The waiting step: a roll, or an action the player only has to confirm. */
export type Pending =
  | { id: string; kind: 'roll'; roll: Roll; rerolls?: Step['rerolls'] }
  | { id: string; kind: 'action'; action: Action }

/** One saved result. `told` turns true when the story has been written. */
export interface LogEntry {
  /** The id the browser gave the action. Doing the same action again returns this. */
  id: string
  title: Bilingual
  facts: Fact[]
  outcome?: Step['outcome']
  narrate: boolean
  told: boolean
  /** The first steps of something that ended in a later roll, such as the shot before the damage. Told together with it. */
  part?: true
  /** What the step changed in the saved survivor. Missing on older entries. */
  changes?: Change[]
}

export type Condition = 'unhurt' | 'wounded' | 'badly' | 'down'
export type PublicEnemy = Omit<CombatEnemy, 'health' | 'maxHealth' | 'taken' | 'breached'> & { condition: Condition }
export type PublicSurvivor = Omit<Survivor, 'zone' | 'encounter'> & {
  zone: Omit<Zone, 'loot' | 'sneakGranted'> | null
  encounter: (Omit<Encounter, 'enemies' | 'cluster'> & { enemies: PublicEnemy[] }) | null
}
export type PublicPending =
  | { id: string; kind: 'roll'; roll: Omit<Roll, 'purpose'>; rerolls?: Step['rerolls']; optional: boolean }
  | { id: string; kind: 'action'; action: Action; label: Bilingual }
export interface GameView {
  systemId: string
  rulesetVersion: string
  rules: string[]
  version: number
  survivor: PublicSurvivor
  pending: PublicPending | null
  log: LogEntry[]
  /** Results that still wait for their story. */
  untold: boolean
}

const condition = (e: CombatEnemy): Condition => e.health <= 0 ? 'down' : e.health >= e.maxHealth ? 'unhurt' : e.health * 3 > e.maxHealth ? 'wounded' : 'badly'

/** A check the game master asked for can be left. A roll in progress cannot. */
export const canLeave = (pending: Pending): boolean =>
  pending.kind === 'action' || (!pending.roll.rolled && (pending.roll.purpose.t === 'check' || pending.roll.purpose.t === 'boost'))

export function publicSurvivor(s: Survivor): PublicSurvivor {
  const { zone, encounter, ...rest } = s
  return {
    ...rest,
    zone: zone && { name: zone.name, theme: zone.theme, attempts: zone.attempts, dark: zone.dark, spores: zone.spores, safe: zone.safe },
    encounter: encounter && {
      id: encounter.id, awareness: encounter.awareness, round: encounter.round, phase: encounter.phase, coverAvailable: encounter.coverAvailable, cover: encounter.cover,
      incoming: encounter.incoming, moved: encounter.moved, actions: encounter.actions, attack: encounter.attack, used: encounter.used, traps: encounter.traps, distracted: encounter.distracted, brick: encounter.brick,
      enemies: encounter.enemies.map((e) => ({
        uid: e.uid, type: e.type, name: e.name, distance: e.distance, stunned: e.stunned, behind: e.behind, suppressed: e.suppressed, ignited: e.ignited, holding: e.holding, injuredYou: e.injuredYou, condition: condition(e),
      })),
    },
  }
}

export function publicPending(pending: Pending | null, s: Survivor): PublicPending | null {
  if (!pending) return null
  if (pending.kind === 'action') return { ...pending, label: actionLabel(pending.action, s) }
  const { title, skill, dice, keep, bonus, page, critChoice, inspire, previous, rolled } = pending.roll
  return { id: pending.id, kind: 'roll', roll: { title, skill, dice, keep, bonus, page, critChoice, inspire, previous, rolled }, rerolls: pending.rerolls, optional: canLeave(pending) }
}

const both = (name: string): Bilingual => [name, name]

/** What the player does, for buttons and for their line in the story. */
export function actionLabel(action: Action, s: Pick<Survivor, 'guns' | 'melee' | 'bodies' | 'active'> & { encounter: { enemies: { uid: string; name: string }[] } | null }): Bilingual {
  const weapon = (id = s.active): Bilingual => {
    const gun = s.guns.find((x) => x.uid === id)
    const melee = s.melee.find((x) => x.uid === id)
    return gun ? both(GUN.get(gun.id)!.name) : melee ? both(MELEE_BY_ID.get(melee.id)!.name) : ['händerna', 'your hands']
  }
  const target = (id?: string) => s.encounter?.enemies.find((x) => x.uid === id)?.name ?? ''
  const item = (id: string): Bilingual => id === 'bottle' ? ['flaska', 'bottle'] : id === 'brick' ? ['tegelsten', 'brick'] : THROWABLE_NAMES[id as keyof typeof THROWABLE_NAMES] ?? both(id)
  const w = (sv: (n: Bilingual) => string, en: (n: Bilingual) => string, n: Bilingual): Bilingual => [sv(n), en(n)]
  switch (action.type) {
    case 'scavenge': return ['Leta igenom platsen', 'Search the place']
    case 'findThrowable': return action.want === 'bottle' ? ['Leta efter en flaska', 'Look for a bottle'] : ['Leta efter en tegelsten', 'Look for a brick']
    case 'reload': return w((n) => `Ladda om ${n[0]}`, (n) => `Reload the ${n[1]}`, weapon(action.weapon))
    case 'draw': return w((n) => `Ta fram ${n[0]}`, (n) => `Draw ${n[1]}`, action.weapon === 'unarmed' ? ['händerna', 'your hands'] : weapon(action.weapon))
    case 'equip': return w((n) => `Flytta ${n[0]}`, (n) => `Move the ${n[1]}`, weapon(action.weapon))
    case 'wear': return w((n) => `${action.on ? 'Ta på' : 'Ta av'} ${n[0]}`, (n) => `${action.on ? 'Put on' : 'Take off'} ${n[1]}`, GEAR_INFO[action.gear]?.name ?? both(action.gear))
    case 'add': return [`Lägg till: ${action.item}`, `Add: ${action.item}`]
    case 'drop': return ['Lämna ett föremål', 'Leave something behind']
    case 'useKit': return ['Använd förbandslåda', 'Use a first aid kit']
    case 'useMedicine': return ['Använd medicin', 'Use medicine']
    case 'endure': return ['Bit ihop', 'Endure the pain']
    case 'treat': return w((n) => `Behandla ${n[0]}`, (n) => `Treat ${n[1]}`, WOUNDS[action.wound]?.name ?? both(action.wound))
    case 'craft': return w((n) => `Tillverka ${n[0]}`, (n) => `Craft ${n[1]}`, CRAFT_NAMES[action.item] ?? both(action.item))
    case 'build': return ['Bygg vid arbetsbänken', 'Build at the workbench']
    case 'buyPerk': return w((n) => `Lär dig ${n[0]}`, (n) => `Learn ${n[1]}`, both(PERK.get(action.perk)?.name ?? action.perk))
    case 'upgradeGun': return w((n) => `Uppgradera ${n[0]}`, (n) => `Upgrade the ${n[1]}`, weapon(action.weapon))
    case 'upgradeMolotov': return ['Uppgradera molotov', 'Upgrade molotovs']
    case 'sneak': return ['Smyg', 'Sneak']
    case 'stealthKill': return [`Smyg fram och döda ${target(action.target)}`, `Sneak up and kill ${target(action.target)}`]
    case 'distract': return ['Avled dem', 'Distract them']
    case 'place': return w((n) => `Placera ut ${n[0]}`, (n) => `Place ${n[1]}`, item(action.item))
    case 'move': return action.to === 'engage' ? [`Närma dig ${target(action.target)}`, `Close in on ${target(action.target)}`] : action.to === 'cover' ? ['Ta skydd', 'Take cover'] : ['Backa undan', 'Move away']
    case 'hide': return ['Göm dig', 'Hide']
    case 'attack': return w((n) => `Anfall ${target(action.target)} med ${n[0]}`, (n) => `Attack ${target(action.target)} with ${n[1]}`, weapon(action.weapon))
    case 'throw': return w((n) => `Kasta ${n[0]} mot ${target(action.target)}`, (n) => `Throw a ${n[1]} at ${target(action.target)}`, item(action.item))
    case 'escape': return ['Fly', 'Escape']
    case 'react': return action.how === 'dodge' ? ['Undvik', 'Dodge'] : action.how === 'grapple' ? ['Brottas', 'Grapple'] : ['Kontra', 'Counter']
    case 'shiv': return action.use ? ['Använd en shiv', 'Use a shiv'] : ['Spara shiven', 'Keep the shiv']
    case 'endTurn': return ['Avsluta din tur', 'End your turn']
    case 'loot': return [`Sök igenom ${ENEMY.get(s.bodies.find((b) => b.uid === action.body)?.type ?? '')?.name ?? 'kroppen'}`, `Search the ${ENEMY.get(s.bodies.find((b) => b.uid === action.body)?.type ?? '')?.name ?? 'body'}`]
    case 'playGuitar': return ['Spela gitarr', 'Play the guitar']
    case 'acceptOffer': return ['Ta emot det som erbjuds', 'Accept what is offered']
    case 'declineOffer': return ['Tacka nej', 'Decline']
    case 'journal': return ['Skriv i journalen', 'Write in the journal']
  }
}
