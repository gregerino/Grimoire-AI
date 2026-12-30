// Companions in D&D 2024. Each has a profile of their own, taken from a stat
// block or a sheet: bonuses are stored ready to use and never added up again.
// Pure functions: a scene in, a new scene and what happened out.
import { RuleError } from '../rule-error'
import type { PartyFact } from '../party/types'
import type { Throw } from '../dice'
import type { Bilingual } from '../types'

export type Rng = (sides: number) => number
export const ABILITIES = ['str', 'dex', 'con', 'int', 'wis', 'cha'] as const
export type Ability = (typeof ABILITIES)[number]
export const modifier = (score: number) => Math.floor((score - 10) / 2)

export interface Attack { name: string; bonus: number; dice: string; flat: number; damageType: string; range: 'melee' | 'ranged'; feet: number; ammo?: string }
export interface Spell {
  name: string; level: number; time: 'action' | 'bonus'; feet: number; verbal: boolean; sight: boolean; concentration: boolean
  /** Healing: dice at the spell's own level, and more for each level above. */
  heal?: { dice: string; more: string; bonus: number }
  attack?: { bonus: number; dice: string; more: string; damageType: string }
  save?: { ability: Ability; dc: number; dice: string; more: string; damageType: string; half: boolean }
  /** A stat block that can do this a number of times each day has no slot for it. */
  perDay?: { current: number; max: number }
}
export interface Pool { current: number; max: number }
export type Recharge = 'short' | 'long' | 'dawn'
export interface Adventurer {
  name: string
  /** The stat block or sheet the numbers come from. */
  source: string
  hp: number; maxHp: number; tempHp: number; ac: number; speed: number; initiative: number
  abilities: Record<Ability, number>
  /** Final bonuses for what the person is trained in. */
  saves: Partial<Record<Ability, number>>; skills: Record<string, number>; tools: string[]
  senses: string[]; languages: string[]
  resist: string[]; immune: string[]; vulnerable: string[]
  attacks: Attack[]; spells: Spell[]; slots: Record<string, Pool>
  resources: Record<string, Pool & { recharge: Recharge }>
  hitDice: { die: number; current: number; max: number } | null
  items: { name: string; count: number }[]
  conditions: string[]; concentration: string | null
  /** Decided by the game master before it is needed. */
  zeroHp: 'death' | 'saves'
  zero: { state: 'dying' | 'stable' | 'knocked-out'; successes: number; failures: number; wakes?: number } | null
  dead: boolean
  /** Does the player know the numbers? */
  known: boolean
  turn: { action: boolean; bonus: boolean; reaction: boolean; slot: boolean } | null
}
export interface Foe { id: string; name: string; ac: number; hp: number; maxHp: number }
/** Someone's Help, spent on the first roll it fits or gone when the helper's next turn begins. */
export interface Help { from: string; to: string; kind: 'check' | 'attack'; skill?: string; foe?: string }
export interface Scene {
  player: { name: string; hp: number; maxHp: number }
  people: Record<string, Adventurer>
  fight: { round: number; order: { id: string; initiative: number }[]; foes: Foe[]; turnOf: string | null } | null
  helps: Help[]
  /** When an approach that failed may be tried again, in story minutes. */
  refused: Record<string, number>
  now: number
}
export interface Happening { kind: string; actor: string | null; target: string | null; title: Bilingual; facts: PartyFact[]; success: boolean | null; secret?: Record<string, unknown> }
export interface Outcome { scene: Scene; events: Happening[] }

/** What the game master says about the situation. The rules decide what follows. */
export interface Reach { feet: number; sees?: boolean; speaks?: boolean }
export type Edge = -1 | 0 | 1
export type DndAction =
  | ({ type: 'attack'; attack: string; target: string; edge?: Edge; nonlethal?: boolean } & Reach)
  | ({ type: 'cast'; spell: string; target: string; slot?: number; edge?: Edge; foeSave?: number } & Reach)
  | ({ type: 'helpCheck'; target: string; skill: string } & Reach) | ({ type: 'helpAttack'; foe: string } & Reach)
  | ({ type: 'stabilize'; target: string } & Reach)
  | { type: 'check'; skill: string; dc: number; edge?: Edge; reason: string } | { type: 'give'; target: string; item: string; count?: number; feet: number }
  | { type: 'use'; what: 'dodge' | 'dash' | 'disengage' | 'hide' | 'search' | 'study' | 'ready' }

export const parseDice = (notation: string): number[] => notation.split('+').flatMap((part) => {
  const [, count, sides] = part.trim().match(/^(\d*)d(\d+)$/i) ?? []
  if (!sides) throw new Error(`Bad dice "${notation}"`)
  return Array<number>(Number(count || 1)).fill(Number(sides))
})
const sum = (list: number[]) => list.reduce((a, b) => a + b, 0)
const signed = (n: number) => (n < 0 ? ` − ${-n}` : ` + ${n}`)
const same = (text: string): Bilingual => [text, text]

export const SKILLS: Record<string, { ability: Ability; name: Bilingual }> = Object.fromEntries(([
  ['Acrobatics', 'dex', 'Akrobatik'], ['Animal Handling', 'wis', 'Djurhantering'], ['Arcana', 'int', 'Arkana'], ['Athletics', 'str', 'Atletik'], ['Deception', 'cha', 'Bedrägeri'], ['History', 'int', 'Historia'],
  ['Insight', 'wis', 'Insikt'], ['Intimidation', 'cha', 'Skrämma'], ['Investigation', 'int', 'Undersöka'], ['Medicine', 'wis', 'Medicin'], ['Nature', 'int', 'Natur'], ['Perception', 'wis', 'Varseblivning'],
  ['Performance', 'cha', 'Uppträda'], ['Persuasion', 'cha', 'Övertala'], ['Religion', 'int', 'Religion'], ['Sleight of Hand', 'dex', 'Fingerfärdighet'], ['Stealth', 'dex', 'Smyga'], ['Survival', 'wis', 'Överlevnad'],
] as [string, Ability, string][]).map(([en, ability, sv]) => [en, { ability, name: [sv, en] as Bilingual }]))
export const skillId = (name: string) => Object.keys(SKILLS).find((s) => s.toLowerCase() === name.trim().toLowerCase()) ?? null
const checkBonus = (p: Adventurer, skill: string) => p.skills[skill] ?? modifier(p.abilities[SKILLS[skill].ability])

const OUT = ['incapacitated', 'paralyzed', 'petrified', 'stunned', 'unconscious']
export const able = (p: Adventurer) => !p.dead && p.hp > 0 && !p.zero && !p.conditions.some((c) => OUT.includes(c))
const freshTurn = () => ({ action: false, bonus: false, reaction: false, slot: false })

/** Advantage and disadvantage from any number of sources: one of each makes an ordinary roll. */
export const edgeOf = (...sources: (Edge | undefined)[]): Edge => ((sources.includes(1) ? 1 : 0) + (sources.includes(-1) ? -1 : 0)) as Edge
function d20(rng: Rng, edge: Edge, bonus: number) {
  const dice = Array.from({ length: edge ? 2 : 1 }, () => rng(20))
  const natural = edge < 0 ? Math.min(...dice) : Math.max(...dice)
  const total = natural + bonus
  const at = dice.indexOf(natural)
  /** For the player to see. The difficulty and an enemy's armor class are never among it. */
  const throws = (title: Bilingual, success: boolean, crit: boolean | null = null): Throw[] => [{
    title, dice: dice.map((value, i) => ({ sides: 20, value, counts: i === at })), bonus: bonus ? [{ label: ['Bonus', 'Bonus'], value: bonus }] : [], total, success, crit: crit ? 'success' : null, auto: true,
  }]
  return { natural, total, throws, calc: `T20: ${edge ? `${edge > 0 ? 'max' : 'min'}(${dice.join(', ')})` : natural}${signed(bonus)} = ${total}` }
}
/** Damage or healing. `math` when more is done to the sum than adding the bonus. */
export const amount = (title: Bilingual, sides: number[], rolled: number[], bonus: number, total: number, math?: string): Throw[] => [{
  title, dice: rolled.map((value, i) => ({ sides: sides[i], value, counts: true })), bonus: bonus ? [{ label: ['Bonus', 'Bonus'], value: bonus }] : [], total, ...(math && { math }), success: null, crit: null, auto: true,
}]
const DAMAGE: Bilingual = ['Skada', 'Damage']
export const HEALING: Bilingual = ['Läkning', 'Healing']
export const concentrationDc = (damage: number) => Math.min(30, Math.max(10, Math.floor(damage / 2)))

class Play {
  sc: Scene
  rng: Rng
  events: Happening[] = []
  constructor(scene: Scene, rng: Rng) { this.sc = structuredClone(scene); this.rng = rng }

  begin(kind: string, actor: string | null, target: string | null, title: Bilingual) {
    const person = (id: string | null) => (id && Object.hasOwn(this.sc.people, id) ? id : null)
    this.events.push({ kind, actor: person(actor), target: person(target), title, facts: [], success: null })
  }
  say(sv: string, en: string, calc?: string, throws?: Throw[]) { this.events.at(-1)!.facts.push({ text: [sv, en], page: null, ...(calc && { calc }), ...(throws && { throws }) }) }
  title() { return this.events.at(-1)!.title }
  result(ok: boolean) { this.events.at(-1)!.success = ok; return ok }

  person(id: string): Adventurer {
    const p = Object.hasOwn(this.sc.people, id) ? this.sc.people[id] : null
    if (!p) throw new RuleError('Personen är inte här.', 'That person is not here.')
    return p
  }
  foe(id: string): Foe {
    const f = this.sc.fight?.foes.find((x) => x.id === id && x.hp > 0)
    if (!f) throw new RuleError('Målet finns inte kvar.', 'That target is gone.')
    return f
  }
  name(id: string) { return id === 'player' ? this.sc.player.name : this.sc.fight?.foes.find((x) => x.id === id)?.name ?? this.person(id).name }

  // ── Turns ────────────────────────────────────────────────
  startTurn(id: string) {
    this.sc.helps = this.sc.helps.filter((h) => h.from !== id)
    if (this.sc.fight) this.sc.fight.turnOf = id
    const p = Object.hasOwn(this.sc.people, id) ? this.sc.people[id] : null
    if (!p || p.dead) return
    p.turn = freshTurn()
    if (p.zero?.state === 'dying') this.deathSave(p, id)
  }
  spend(p: Adventurer, what: 'action' | 'bonus') {
    if (!this.sc.fight) return
    p.turn ??= freshTurn()
    if (p.turn[what]) throw new RuleError(what === 'action' ? `${p.name} har redan använt sin handling.` : `${p.name} har redan använt sin bonushandling.`, what === 'action' ? `${p.name} has already used their action.` : `${p.name} has already used their bonus action.`)
    p.turn[what] = true
  }
  deathSave(p: Adventurer, id: string) {
    const zero = p.zero!
    this.begin('death-save', id, null, [`${p.name} kämpar för livet`, `${p.name} fights for life`])
    const roll = this.rng(20)
    const calc = `T20 = ${roll}`
    const dice: Throw[] = [{ title: this.title(), dice: [{ sides: 20, value: roll, counts: true }], bonus: [], total: roll, success: roll >= 10, crit: null, auto: true }]
    if (roll === 20) { this.wake(p, 1); this.say(`${p.name} vaknar med 1 HP.`, `${p.name} wakes with 1 HP.`, calc, dice); return void this.result(true) }
    if (roll >= 10) zero.successes++
    else this.fail(p, roll === 1 ? 2 : 1)
    this.result(roll >= 10)
    if (p.dead) return this.say(`${p.name} dör.`, `${p.name} dies.`, calc, dice)
    this.say(`${zero.successes} lyckade och ${zero.failures} misslyckade dödsslag.`, `${zero.successes} successes and ${zero.failures} failures.`, calc, dice)
    if (zero.successes >= 3) this.stable(p)
  }
  fail(p: Adventurer, count: number) {
    p.zero!.failures = Math.min(3, p.zero!.failures + count)
    if (p.zero!.failures >= 3) this.kill(p)
  }
  stable(p: Adventurer) {
    // Wakes with 1 HP after 1d4 hours. Rolled now, so it never changes.
    p.zero = { state: 'stable', successes: 0, failures: 0, wakes: this.sc.now + this.rng(4) * 60 }
    this.say(`${p.name} är stabil men medvetslös på ${p.hp} HP.`, `${p.name} is stable but unconscious at ${p.hp} HP.`)
  }
  wake(p: Adventurer, hp: number) {
    p.hp = Math.min(p.maxHp, hp)
    p.zero = null
    p.conditions = p.conditions.filter((c) => c !== 'unconscious')
  }
  kill(p: Adventurer) {
    this.stop(p, ['döden', 'death'])
    Object.assign(p, { dead: true, hp: 0, zero: null, turn: null })
  }
  stop(p: Adventurer, why: Bilingual) {
    if (!p.concentration) return
    this.say(`Koncentrationen på ${p.concentration} bryts: ${why[0]}.`, `Concentration on ${p.concentration} ends: ${why[1]}.`)
    p.concentration = null
  }

  // ── Damage and healing ───────────────────────────────────
  hurt(id: string, amount: number, type: string, more: { crit?: boolean; nonlethal?: boolean } = {}) {
    const p = this.person(id)
    if (p.dead) return
    const has = (list: string[]) => list.some((x) => x.toLowerCase() === type.toLowerCase())
    let damage = has(p.immune) ? 0 : amount
    if (has(p.resist)) damage = Math.floor(damage / 2)
    if (has(p.vulnerable)) damage *= 2
    const changed = damage !== amount ? `${amount} → ${damage}` : undefined
    this.say(`${p.name} tar ${damage} skada.`, `${p.name} takes ${damage} damage.`, changed)
    if (damage <= 0) return
    const soaked = Math.min(p.tempHp, damage)
    p.tempHp -= soaked
    const left = damage - soaked
    if (p.hp === 0) {
      if (left <= 0) return
      if (left >= p.maxHp || !p.zero) { this.kill(p); return this.say(`${p.name} dör.`, `${p.name} dies.`) }
      if (p.zero.state === 'stable') p.zero = { state: 'dying', successes: 0, failures: 0 }
      this.fail(p, more.crit ? 2 : 1)
      return p.dead ? this.say(`${p.name} dör.`, `${p.name} dies.`) : this.say(`${p.zero.failures} misslyckade dödsslag.`, `${p.zero.failures} failed death saves.`)
    }
    const over = left - p.hp
    p.hp = Math.max(0, p.hp - left)
    if (p.hp > 0) {
      // Already knocked out at 1 HP: being hurt does not wake anyone.
      if (!p.concentration) return
      const dc = concentrationDc(damage)
      const roll = d20(this.rng, 0, p.saves.con ?? modifier(p.abilities.con))
      this.say(`Koncentration mot svårighet ${dc}.`, `Concentration against DC ${dc}.`, roll.calc, roll.throws(['Koncentration', 'Concentration'], roll.total >= dc))
      if (roll.total < dc) this.stop(p, ['skada', 'damage'])
      return
    }
    if (more.nonlethal) {
      p.hp = 1
      p.zero = { state: 'knocked-out', successes: 0, failures: 0 }
      p.conditions = [...new Set([...p.conditions, 'unconscious'])]
      this.stop(p, ['medvetslöshet', 'unconsciousness'])
      return this.say(`${p.name} slås medvetslös och har 1 HP.`, `${p.name} is knocked unconscious with 1 HP.`)
    }
    if (p.zeroHp === 'death' || over >= p.maxHp) { this.kill(p); return this.say(`${p.name} dör.`, `${p.name} dies.`) }
    p.zero = { state: 'dying', successes: 0, failures: 0 }
    p.conditions = [...new Set([...p.conditions, 'unconscious'])]
    this.stop(p, ['medvetslöshet', 'unconsciousness'])
    this.say(`${p.name} är nere på 0 HP, medvetslös och döende.`, `${p.name} is at 0 HP, unconscious and dying.`)
  }
  heal(id: string, amount: number, calc: string, throws?: Throw[]) {
    if (id === 'player') {
      const p = this.sc.player
      const before = p.hp
      p.hp = Math.min(p.maxHp, p.hp + amount)
      return this.say(`${p.name} får tillbaka ${p.hp - before} HP: ${p.hp} av ${p.maxHp}.`, `${p.name} regains ${p.hp - before} HP: ${p.hp} of ${p.maxHp}.`, calc, throws)
    }
    const p = this.person(id)
    if (p.dead) throw new RuleError('Personen är död.', 'That person is dead.')
    const before = p.hp
    p.hp = Math.min(p.maxHp, p.hp + amount)
    if (p.hp > before && p.zero) this.wake(p, p.hp)
    this.say(`${p.name} får tillbaka ${p.hp - before} HP.`, `${p.name} regains ${p.hp - before} HP.`, calc, throws)
  }
  strikeFoe(foe: Foe, damage: number, calc: string, throws?: Throw[]) {
    foe.hp = Math.max(0, foe.hp - damage)
    this.say(`${foe.name} tar ${damage} skada.`, `${foe.name} takes ${damage} damage.`, calc, throws)
    if (foe.hp === 0) this.say(`${foe.name} faller.`, `${foe.name} falls.`)
  }

  // ── Actions ──────────────────────────────────────────────
  near(feet: number, most: number) {
    if (!(feet >= 0)) throw new RuleError('Avståndet är inte känt.', 'The distance is not known.')
    if (feet > most) throw new RuleError(`Målet är ${feet} fot bort. Räckvidden är ${most} fot.`, `The target is ${feet} feet away. The range is ${most} feet.`)
  }
  act(id: string, a: DndAction) {
    const p = this.person(id)
    if (p.dead) throw new RuleError(`${p.name} är död.`, `${p.name} is dead.`)
    if (!able(p)) throw new RuleError(`${p.name} kan inte handla nu.`, `${p.name} cannot act now.`)
    switch (a.type) {
      case 'attack': {
        const attack = p.attacks.find((x) => x.name.toLowerCase() === a.attack.toLowerCase())
        if (!attack) throw new RuleError(`${p.name} har ingen sådan attack.`, `${p.name} has no such attack.`)
        return this.attack(id, attack, a, p.items)
      }
      case 'cast': return this.cast(id, p, a)
      case 'helpCheck': {
        const skill = skillId(a.skill)
        const trained = (skill && skill in p.skills) || p.tools.some((t) => t.toLowerCase() === a.skill.toLowerCase())
        if (!trained) throw new RuleError(`${p.name} är inte tränad i det.`, `${p.name} is not trained in that.`)
        if (a.target === id) throw new RuleError('Man kan inte hjälpa sig själv.', 'Nobody can help themselves.')
        this.name(a.target)
        this.spend(p, 'action')
        this.sc.helps.push({ from: id, to: a.target, kind: 'check', skill: skill ?? a.skill })
        this.begin('help', id, a.target, [`${p.name} hjälper till`, `${p.name} helps`])
        const name = skill ? SKILLS[skill].name : same(a.skill)
        return this.say(`Fördel på ${this.name(a.target)}s nästa slag för ${name[0]}.`, `Advantage on ${this.name(a.target)}'s next ${name[1]} check.`)
      }
      case 'helpAttack': {
        const foe = this.foe(a.foe)
        this.near(a.feet, 5)
        this.spend(p, 'action')
        this.sc.helps.push({ from: id, to: '*', kind: 'attack', foe: foe.id })
        this.begin('help', id, null, [`${p.name} distraherar ${foe.name}`, `${p.name} distracts ${foe.name}`])
        return this.say(`Fördel på nästa attack från en allierad mot ${foe.name}.`, `Advantage on the next attack by an ally against ${foe.name}.`)
      }
      case 'stabilize': return this.stabilize(id, a.target, checkBonus(p, 'Medicine'), a.feet)
      case 'check': {
        const skill = skillId(a.skill)
        if (!skill) throw new RuleError('Okänd färdighet.', 'Unknown skill.')
        this.spend(p, 'action')
        this.begin('check', id, null, [`${p.name}: ${SKILLS[skill].name[0]}`, `${p.name}: ${skill}`])
        const roll = d20(this.rng, edgeOf(a.edge, this.useHelp(id, 'check', skill)), checkBonus(p, skill))
        // A natural 1 or 20 decides nothing by itself in a check.
        const ok = this.result(roll.total >= a.dc)
        return this.say(ok ? 'Det lyckas.' : 'Det misslyckas.', ok ? 'It works.' : 'It fails.', roll.calc, roll.throws(this.title(), ok))
      }
      case 'give': {
        this.near(a.feet, 5)
        const taker = a.target === 'player' ? null : this.person(a.target)
        const count = Math.max(1, Math.round(a.count ?? 1))
        const thing = p.items.find((x) => x.name.toLowerCase() === a.item.trim().toLowerCase())
        if (!thing || thing.count < count) throw new RuleError('Den saken finns inte att ge.', 'There is no such thing to give.')
        thing.count -= count
        p.items = p.items.filter((x) => x.count > 0)
        if (taker) addItem(taker, thing.name, count)
        this.begin('give', id, a.target, [`${p.name} ger ${this.name(a.target)}: ${thing.name}`, `${p.name} gives ${this.name(a.target)}: ${thing.name}`])
        this.events.at(-1)!.secret = { item: thing.name, count }
        return this.say(`${count} × ${thing.name} byter ägare.`, `${count} × ${thing.name} changes hands.`)
      }
      case 'use': {
        this.spend(p, 'action')
        const names: Record<typeof a.what, Bilingual> = { dodge: ['Undvika', 'Dodge'], dash: ['Rusa', 'Dash'], disengage: ['Dra sig undan', 'Disengage'], hide: ['Gömma sig', 'Hide'], search: ['Leta', 'Search'], study: ['Studera', 'Study'], ready: ['Avvakta', 'Ready'] }
        return this.begin('use', id, null, [`${p.name}: ${names[a.what][0]}`, `${p.name}: ${names[a.what][1]}`])
      }
    }
  }
  /** The first roll that fits uses the help, whether it succeeds or not. */
  useHelp(who: string, kind: Help['kind'], what: string): Edge {
    const at = this.sc.helps.findIndex((h) => h.kind === kind && h.from !== who && (h.to === who || h.to === '*') && (kind === 'check' ? h.skill : h.foe) === what)
    if (at < 0) return 0
    this.sc.helps.splice(at, 1)
    return 1
  }
  /** `who` may be the player, a companion, or anyone else on their side. */
  attack(who: string, attack: Attack, a: { target: string; edge?: Edge } & Reach, items: { name: string; count: number }[]) {
    const foe = this.foe(a.target)
    this.near(a.feet, attack.feet)
    const ammo = attack.ammo ? items.find((x) => x.name.toLowerCase() === attack.ammo!.toLowerCase()) : null
    if (attack.ammo && !ammo?.count) throw new RuleError('Ammunitionen är slut.', 'There is no ammunition left.')
    if (who !== 'player') this.spend(this.person(who), 'action')
    if (ammo) ammo.count--
    this.begin('attack', who, null, [`${this.name(who)} anfaller ${foe.name} med ${attack.name}`, `${this.name(who)} attacks ${foe.name} with ${attack.name}`])
    const roll = d20(this.rng, edgeOf(a.edge, a.sees === false ? -1 : 0, this.useHelp(who, 'attack', foe.id)), attack.bonus)
    const crit = roll.natural === 20
    const ok = this.result(crit || (roll.natural !== 1 && roll.total >= foe.ac))
    this.say(ok ? (crit ? 'Kritisk träff.' : 'Attacken träffar.') : 'Attacken missar.', ok ? (crit ? 'Critical hit.' : 'The attack hits.') : 'The attack misses.', roll.calc, roll.throws(this.title(), ok, crit))
    if (ok) this.damageFoe(foe, attack.dice, attack.flat, crit)
  }
  damageFoe(foe: Foe, notation: string, flat: number, crit: boolean) {
    const once = parseDice(notation)
    const dice = [...once, ...(crit ? once : [])]
    const rolled = dice.map(this.rng)
    const damage = Math.max(0, sum(rolled) + flat)
    this.strikeFoe(foe, damage, `${rolled.join(' + ')}${flat ? signed(flat) : ''} = ${damage}`, amount(DAMAGE, dice, rolled, flat, damage))
  }

  cast(id: string, p: Adventurer, a: Extract<DndAction, { type: 'cast' }>) {
    const spell = p.spells.find((x) => x.name.toLowerCase() === a.spell.toLowerCase())
    if (!spell) throw new RuleError(`${p.name} kan inte den besvärjelsen.`, `${p.name} does not have that spell.`)
    if (spell.verbal && a.speaks === false) throw new RuleError(`${p.name} kan inte tala.`, `${p.name} cannot speak.`)
    if (spell.sight && a.sees === false) throw new RuleError(`${p.name} ser inte målet.`, `${p.name} cannot see the target.`)
    this.near(a.feet, spell.feet)
    const foe = this.sc.fight?.foes.find((x) => x.id === a.target && x.hp > 0) ?? null
    if (spell.heal && foe) throw new RuleError('Målet är en fiende.', 'The target is an enemy.')
    if (!spell.heal && (spell.attack || spell.save)) this.foe(a.target)
    else if (a.target !== 'player' && !foe && this.person(a.target).dead) throw new RuleError('Personen är död.', 'That person is dead.')
    if (spell.save && foe && a.foeSave === undefined) throw new RuleError('Spelledaren måste först ange fiendens räddningsslag.', 'The game master has to state the enemy\'s saving throw first.')
    // Everything is checked before anything is spent.
    let level = spell.level
    let pool: Pool | null = null
    if (spell.perDay) pool = spell.perDay
    else if (spell.level > 0) {
      level = Math.max(spell.level, a.slot ?? spell.level)
      pool = p.slots[level] ?? { current: 0, max: 0 }
      if (this.sc.fight && p.turn?.slot) throw new RuleError('Bara en spell slot får användas per tur.', 'Only one spell slot may be used each turn.')
    }
    if (pool && pool.current < 1) throw new RuleError(spell.perDay ? 'Den går inte att använda mer i dag.' : 'Ingen spell slot kvar på den nivån.', spell.perDay ? 'It cannot be used again today.' : 'No spell slot left at that level.')
    this.spend(p, spell.time)
    if (pool) pool.current--
    if (pool && !spell.perDay && p.turn) p.turn.slot = true
    this.begin('cast', id, a.target, [`${p.name} kastar ${spell.name}`, `${p.name} casts ${spell.name}`])
    if (spell.concentration) { this.stop(p, ['en ny besvärjelse', 'a new spell']); p.concentration = spell.name }
    if (pool && !spell.perDay) this.say(`${pool.current} av ${pool.max} spell slots kvar på nivå ${level}.`, `${pool.current} of ${pool.max} level ${level} spell slots left.`)
    const extra = (dice: string, more: string) => [dice, ...(more ? Array<string>(level - spell.level).fill(more) : [])].join('+')
    if (spell.heal) {
      const dice = parseDice(extra(spell.heal.dice, spell.heal.more))
      const rolled = dice.map(this.rng)
      const total = sum(rolled) + spell.heal.bonus
      this.heal(a.target, total, `${rolled.join(' + ')}${signed(spell.heal.bonus)} = ${total}`, amount(HEALING, dice, rolled, spell.heal.bonus, total))
      this.result(true)
    } else if (spell.attack && foe) {
      const roll = d20(this.rng, edgeOf(a.edge, a.sees === false ? -1 : 0, this.useHelp(id, 'attack', foe.id)), spell.attack.bonus)
      const crit = roll.natural === 20
      const ok = this.result(crit || (roll.natural !== 1 && roll.total >= foe.ac))
      this.say(ok ? 'Attacken träffar.' : 'Attacken missar.', ok ? 'The attack hits.' : 'The attack misses.', roll.calc, roll.throws(this.title(), ok, crit))
      if (ok) this.damageFoe(foe, extra(spell.attack.dice, spell.attack.more), 0, crit)
    } else if (spell.save && foe) {
      const saved = d20(this.rng, 0, a.foeSave!).total >= spell.save.dc
      this.say(saved ? `${foe.name} klarar räddningsslaget.` : `${foe.name} klarar inte räddningsslaget.`, saved ? `${foe.name} makes the save.` : `${foe.name} fails the save.`)
      const dice = parseDice(extra(spell.save.dice, spell.save.more))
      const rolled = dice.map(this.rng)
      const damage = saved ? (spell.save.half ? Math.floor(sum(rolled) / 2) : 0) : sum(rolled)
      this.result(!saved)
      const math = `${rolled.join(' + ')}${saved && spell.save.half ? ' / 2' : ''} = ${damage}`
      this.strikeFoe(foe, damage, math, amount(DAMAGE, dice, rolled, 0, damage, saved ? math : undefined))
    }
  }

  /** Help and Wisdom (Medicine) against 10. No training is needed for this. */
  stabilize(who: string, target: string, bonus: number, feet: number) {
    const p = this.person(target)
    if (p.dead || p.zero?.state !== 'dying') throw new RuleError('Personen är inte döende.', 'That person is not dying.')
    this.near(feet, 5)
    if (who !== 'player') this.spend(this.person(who), 'action')
    this.begin('stabilize', who, target, [`${this.name(who)} försöker stabilisera ${p.name}`, `${this.name(who)} tries to stabilize ${p.name}`])
    const roll = d20(this.rng, this.useHelp(who, 'check', 'Medicine'), bonus)
    const ok = this.result(roll.total >= 10)
    this.say(ok ? 'Det lyckas.' : 'Det misslyckas.', ok ? 'It works.' : 'It fails.', roll.calc, roll.throws(this.title(), ok))
    if (ok) this.stable(p)
  }

  // ── Rest and time ────────────────────────────────────────
  rest(kind: 'short' | 'long') {
    for (const [id, p] of Object.entries(this.sc.people)) {
      if (p.dead || p.hp < 1) continue
      this.begin('rest', id, null, [`${p.name} vilar`, `${p.name} rests`])
      if (kind === 'long') {
        this.wake(p, p.maxHp)
        p.tempHp = 0
        if (p.hitDice) p.hitDice.current = p.hitDice.max
        for (const slot of Object.values(p.slots)) slot.current = slot.max
        for (const s of p.spells) if (s.perDay) s.perDay.current = s.perDay.max
      } else if (p.hitDice) {
        // One at a time, as long as a whole die is not wasted.
        const con = modifier(p.abilities.con)
        while (p.hitDice.current > 0 && p.maxHp - p.hp > p.hitDice.die / 2 + con) {
          p.hitDice.current--
          const roll = this.rng(p.hitDice.die)
          this.heal(id, Math.max(1, roll + con), `T${p.hitDice.die}: ${roll}${signed(con)}`, amount(HEALING, [p.hitDice.die], [roll], con, Math.max(1, roll + con)))
        }
        if (p.zero?.state === 'knocked-out') this.wake(p, p.hp)
      }
      for (const r of Object.values(p.resources)) if (r.recharge === 'short' || (kind === 'long' && r.recharge === 'long')) r.current = r.max
      this.say(`${p.hp} av ${p.maxHp} HP efter vilan.`, `${p.hp} of ${p.maxHp} HP after the rest.`)
    }
  }
  time() {
    for (const [id, p] of Object.entries(this.sc.people)) {
      if (p.zero?.state !== 'stable' || p.zero.wakes == null || p.zero.wakes > this.sc.now) continue
      this.wake(p, 1)
      this.begin('wake', id, null, [`${p.name} vaknar`, `${p.name} wakes`])
      this.say(`${p.name} har 1 HP.`, `${p.name} has 1 HP.`)
    }
  }
}

export function addItem(p: { items: { name: string; count: number }[] }, name: string, count: number) {
  const mine = p.items.find((x) => x.name.toLowerCase() === name.toLowerCase())
  if (mine) mine.count += count
  else p.items.push({ name, count })
}

const run = (scene: Scene, rng: Rng, work: (p: Play) => void): Outcome => { const p = new Play(scene, rng); work(p); return { scene: p.sc, events: p.events } }
export const companionAct = (sc: Scene, id: string, a: DndAction, rng: Rng): Outcome => run(sc, rng, (p) => p.act(id, a))
/** An attack by the player or someone else on the player's side, so that Help and damage count the same way. */
export const allyAttack = (sc: Scene, who: string, attack: Attack, a: { target: string; edge?: Edge; items: { name: string; count: number }[] } & Reach, rng: Rng): Outcome & { items: { name: string; count: number }[] } => {
  const items = structuredClone(a.items)
  return { ...run(sc, rng, (p) => p.attack(who, attack, a, items)), items }
}
export const startTurn = (sc: Scene, id: string, rng: Rng): Outcome => run(sc, rng, (p) => p.startTurn(id))
export const stabilizeBy = (sc: Scene, who: string, target: string, bonus: number, feet: number, rng: Rng): Outcome => run(sc, rng, (p) => p.stabilize(who, target, bonus, feet))
export const rest = (sc: Scene, kind: 'short' | 'long', rng: Rng): Outcome => run(sc, rng, (p) => p.rest(kind))
export const passTime = (sc: Scene, rng: Rng): Outcome => run(sc, rng, (p) => p.time())
export const harm = (sc: Scene, id: string, amount: number, type: string, why: Bilingual, rng: Rng, more: { crit?: boolean; nonlethal?: boolean } = {}): Outcome =>
  run(sc, rng, (p) => { p.begin('harm', null, id, why); p.hurt(id, amount, type, more) })
/** An enemy attacks a companion. Its bonus and damage come from its stat block. */
export const foeAttack = (sc: Scene, foe: string, id: string, a: { name: string; bonus: number; dice: string; flat: number; damageType: string; edge?: Edge; nonlethal?: boolean }, rng: Rng): Outcome => run(sc, rng, (p) => {
  const target = p.person(id)
  const enemy = p.foe(foe)
  p.begin('attacked', null, id, [`${enemy.name} anfaller ${target.name}`, `${enemy.name} attacks ${target.name}`])
  // Someone who lies unconscious is easy to hit, and up close the hit is critical.
  const helpless = target.conditions.includes('unconscious')
  const roll = d20(rng, edgeOf(a.edge, helpless ? 1 : 0), a.bonus)
  const hit = roll.natural === 20 || (roll.natural !== 1 && roll.total >= target.ac)
  const crit = roll.natural === 20 || (hit && helpless)
  p.result(!hit)
  p.say(hit ? (crit ? 'Kritisk träff.' : 'Attacken träffar.') : 'Attacken missar.', hit ? (crit ? 'Critical hit.' : 'The attack hits.') : 'The attack misses.')
  if (!hit) return
  const dice = parseDice(a.dice)
  p.hurt(id, sum([...dice, ...(crit ? dice : [])].map(rng)) + a.flat, a.damageType, { crit, nonlethal: a.nonlethal })
})

// ── Asking someone to do something ─────────────────────────
export interface Influence { target: string; approach: string; attitude: 'friendly' | 'indifferent' | 'hostile'; willing: 'willing' | 'unwilling' | 'hesitant'; intelligence: number; bonus: number; edge?: Edge }
/** Only someone who hesitates needs a roll. No roll can move someone who is unwilling. */
export function influence(sc: Scene, a: Influence, rng: Rng): Outcome & { agrees: boolean } {
  if (a.willing !== 'hesitant') return { scene: sc, events: [], agrees: a.willing === 'willing' }
  const key = `${a.target}:${a.approach.trim().toLowerCase()}`
  if ((sc.refused[key] ?? 0) > sc.now) throw new RuleError('Samma sätt fungerar inte så snart igen.', 'The same approach will not work again so soon.')
  let agrees = false
  const out = run(sc, rng, (p) => {
    p.begin('influence', 'player', a.target, [`Övertala: ${a.approach}`, `Influence: ${a.approach}`])
    const dc = Math.max(15, a.intelligence)
    const roll = d20(rng, edgeOf(a.edge, a.attitude === 'friendly' ? 1 : a.attitude === 'hostile' ? -1 : 0, p.useHelp('player', 'check', a.approach)), a.bonus)
    agrees = p.result(roll.total >= dc)
    p.say(agrees ? 'Personen går med på just det.' : 'Personen låter sig inte övertygas.', agrees ? 'They agree to this one thing.' : 'They are not convinced.', roll.calc, roll.throws(p.title(), agrees))
    if (!agrees) p.sc.refused[key] = sc.now + 24 * 60
  })
  return { ...out, agrees }
}

/** Dexterity, or the stat block's own bonus. Surprise gives disadvantage. Ties go to the player's side. */
export function startFight(sc: Scene, input: { foes: (Foe & { initiative: number })[]; playerInitiative: number; surprised?: string[] }, rng: Rng): Scene {
  const order = [
    { id: 'player', initiative: input.playerInitiative },
    ...Object.entries(sc.people).filter(([, p]) => !p.dead).map(([id, p]) => ({ id, initiative: d20(rng, input.surprised?.includes(id) ? -1 : 0, p.initiative).total })),
    ...input.foes.map((f) => ({ id: f.id, initiative: f.initiative })),
  ]
  const next = structuredClone(sc)
  next.fight = { round: 1, order: order.sort((a, b) => b.initiative - a.initiative), foes: input.foes.map(({ id, name, ac, hp, maxHp }) => ({ id, name, ac, hp, maxHp })), turnOf: null }
  next.helps = []
  for (const p of Object.values(next.people)) p.turn = p.dead ? null : freshTurn()
  return next
}
export function endFight(sc: Scene): Scene {
  const next = structuredClone(sc)
  Object.assign(next, { fight: null, helps: [] })
  for (const p of Object.values(next.people)) p.turn = null
  return next
}
/** For someone whose numbers the player has not learned. */
export const look = (p: Adventurer): Bilingual =>
  p.dead ? ['död', 'dead'] : p.hp === 0 ? ['nere', 'down'] : p.hp >= p.maxHp ? ['oskadd', 'unhurt'] : p.hp * 2 > p.maxHp ? ['synligt skadad', 'visibly hurt'] : ['svårt skadad', 'badly hurt']
