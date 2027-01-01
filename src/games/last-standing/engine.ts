// The rules of Last Standing as pure functions. No database, no network and
// no model: the same state, action and dice always give the same result.
// Page numbers are the printed ones in the core book.
import { sideRoll, type Throw } from '../dice'
import type { Bilingual } from '../types'
import {
  AMMO, ARMOR_BLOCKS, BACKPACK_LINES, BITE_ON, BITE_PLACES, BITE_TIME, BOOST_DC, CRAFT_NAMES, ENEMY, GEAR_INFO, GROUNDED_SCAVENGE_DC, GUN, LOOT, MAGAZINE, MATERIAL_NAMES, MATERIALS, MAX_THROWABLES,
  MELEE_BY_ID, MELEE_CHART, MOLOTOV_STEPS, PERK, RANGED_CHART, RECIPES, SCAVENGE_DC, SILENCER, SKILL_NAMES, SKILL_PAGES, THROWABLE_DAMAGE, THROWABLE_NAMES, THROWABLES, WOUNDS,
  type AmmoId, type CraftId, type Difficulty, type EnemyAttack, type EnemyType, type GearId, type LootEntry, type LootTheme, type MaterialId, type SkillId, type ThrowableId,
} from './data'
import {
  addGun, addMelee, addThrowable, freeSlot, gunStats, maxHealth, meleeDurability, packLines, perk, RuleError, situational, skillValue, toolLevel, uid,
  type BonusPart, type CombatEnemy, type Encounter, type Incoming, type Offer, type Slot, type Stuff, type Survivor, type Zone,
} from './state'
import { knownThing, MAX_ITEM_COUNT, MAX_ITEM_NAME } from './things'

export type Rng = (sides: number) => number
export const randomDie: Rng = (sides) => Math.floor(Math.random() * sides) + 1

/** One line of the explanation the player can open. */
export interface Fact { text: Bilingual; page: number | null; calc?: string; /** The dice in `calc`, to be shown. */ throws?: Throw[] }

type Purpose =
  | { t: 'check'; skill: SkillId; dc: number; reason: string }
  | { t: 'scavenge' } | { t: 'attempts' } | { t: 'throwable'; want: 'bottle' | 'brick' } | { t: 'kit' } | { t: 'bullet' } | { t: 'endure' } | { t: 'boost'; dc: number; ally: number }
  | { t: 'sneak'; dc: number; target: string | null } | { t: 'stealthKill'; target: string } | { t: 'listen' } | { t: 'distract'; dc: number }
  | { t: 'hide'; step: 1 | 2; dc: number }
  | { t: 'hit'; target: string; weapon: string; barrels?: boolean; arrow?: 'fire' | 'explosive'; hidden?: boolean; bonus?: boolean; suppress?: boolean }
  | { t: 'damage'; target: string; weapon: string; crit: boolean; times: number; flat: number; doubled: number; arrow?: 'fire' | 'explosive'; hidden?: boolean; total10?: boolean }
  | { t: 'throw'; item: ThrowableId | 'bottle' | 'brick'; target: string } | { t: 'blastDamage'; item: ThrowableId; targets: string[]; crit: boolean }
  | { t: 'dodge' | 'grapple' | 'counter'; dc: number } | { t: 'escape'; dc: number } | { t: 'deathBlast'; damage: string; dc: number }

/** A roll the player must make. Saved on the server until it is resolved. */
export interface Roll {
  title: Bilingual
  skill: SkillId | null
  dice: number[]
  /** 'high' and 'low' compare the first two dice. Later dice are always added. */
  keep: 'sum' | 'high' | 'low'
  bonus: BonusPart[]
  page: number
  critChoice?: boolean
  /** Can Inspiration add +3? */
  inspire: boolean
  purpose: Purpose
  /** The better of this and the new roll is used (Fury, Precision). */
  previous?: number[]
  rolled?: number[]
}
export interface RollInput { naturals?: number[]; choice?: 'double' | 'max'; inspiration?: boolean; decision?: 'keep' | 'resilience' | 'fury' | 'precision'; /** The player rolled at the table. Nothing is thrown on the screen. */ own?: boolean }
export interface Step {
  state: Survivor
  roll: Roll | null
  facts: Fact[]
  /** Rerolls the player may use before the result counts. */
  rerolls?: ('resilience' | 'fury' | 'precision')[]
  outcome?: { natural: number | null; naturals: number[]; total: number; success: boolean | null; crit: 'success' | 'failure' | null; /** Only when the app rolled the dice just now. */ cast?: Throw }
  /** The story should now be told. */
  narrate: boolean
}

export type Action =
  | { type: 'scavenge' } | { type: 'findThrowable'; want: 'bottle' | 'brick' } | { type: 'reload'; weapon?: string } | { type: 'draw'; weapon: string } | { type: 'equip'; weapon: string; slot: Slot }
  | { type: 'wear'; gear: GearId; on: boolean } | { type: 'drop'; item: string } | { type: 'add'; item: string; count?: number } | { type: 'useKit' } | { type: 'useMedicine'; wound?: string } | { type: 'endure' } | { type: 'treat'; wound: string }
  | { type: 'craft'; item: CraftId } | { type: 'build'; kind: 'gun' | 'melee' | 'gear' | 'silencer' | 'brassKnuckles' | 'blades'; id: string }
  | { type: 'buyPerk'; perk: string } | { type: 'upgradeGun'; weapon: string; path: string } | { type: 'upgradeMolotov'; path: 'burn' | 'spread' }
  | { type: 'sneak'; target?: string } | { type: 'stealthKill'; target: string } | { type: 'distract' } | { type: 'place'; item: 'nailBomb' | 'trapMine' }
  | { type: 'move'; to: 'engage' | 'cover' | 'away'; target?: string; coverShot?: string } | { type: 'hide' }
  | { type: 'attack'; target: string; weapon?: string; barrels?: boolean; arrow?: 'fire' | 'explosive'; suppress?: boolean } | { type: 'throw'; item: ThrowableId | 'bottle' | 'brick'; target: string } | { type: 'escape' }
  | { type: 'react'; how: 'dodge' | 'grapple' | 'counter' } | { type: 'shiv'; use: boolean } | { type: 'endTurn' }
  | { type: 'loot'; body: string } | { type: 'playGuitar' } | { type: 'acceptOffer' } | { type: 'declineOffer' } | { type: 'journal'; fields: Record<string, string> }

// ── Dice ───────────────────────────────────────────────────
export const parseDice = (notation: string): number[] =>
  notation.split('+').flatMap((part) => {
    const [, count, sides] = part.match(/^(\d+)d(\d+)$/) ?? []
    if (!sides) throw new Error(`Bad dice "${notation}"`)
    return Array<number>(Number(count)).fill(Number(sides))
  })
export const sum = (list: number[]) => list.reduce((a, b) => a + b, 0)
export const rollSum = (rng: Rng, notation: string) => sum(parseDice(notation).map(rng))
export const diceLabel = (dice: number[]): string =>
  [...new Set(dice)].map((d) => `${dice.filter((x) => x === d).length}D${d}`).join(' + ')
export const signed = (n: number) => (n < 0 ? ` − ${-n}` : ` + ${n}`)

const BITE: Bilingual = ['Bett', 'Bite']
const FIND: Bilingual = ['Fynd', 'Find']

// ── The engine ─────────────────────────────────────────────
export class Turn {
  s: Survivor
  rng: Rng
  rules: string[]
  facts: Fact[] = []
  roll: Roll | null = null
  /** What the result of a roll adds to its dice, for the player to see. */
  sum: { parts: BonusPart[]; total?: number; math?: string } = { parts: [] }
  constructor(state: Survivor, rules: string[], rng: Rng) {
    this.s = structuredClone(state)
    this.rules = rules
    this.rng = rng
  }
  on(rule: string) { return this.rules.includes(rule) }
  say(sv: string, en: string, page: number | null, calc?: string, throws?: Throw[]) { this.facts.push({ text: [sv, en], page, ...(calc && { calc }), ...(throws && { throws }) }) }

  // ── Building rolls ───────────────────────────────────────
  ask(skill: SkillId, title: Bilingual, purpose: Purpose, opts: { tags?: string[]; edge?: number; parts?: BonusPart[]; page?: number } = {}) {
    const { modifier, die } = skillValue(this.s, skill)
    const now = situational(this.s, skill, opts.tags)
    const edge = Math.max(-1, Math.min(1, now.edge + (opts.edge ?? 0)))
    const adrenaline = this.s.health <= 10 ? [0, 4, 6, 8][perk(this.s, 'adrenaline')] : 0
    this.roll = {
      title, skill, dice: [die, ...(edge ? [die] : []), ...(adrenaline ? [adrenaline] : [])], keep: edge > 0 ? 'high' : edge < 0 ? 'low' : 'sum',
      bonus: [...(modifier ? [{ label: SKILL_NAMES[skill], value: modifier }] : []), ...now.parts, ...(opts.parts ?? []).filter((p) => p.value)],
      page: opts.page ?? SKILL_PAGES[skill], inspire: true, purpose,
    }
  }
  askDice(title: Bilingual, dice: number[], page: number, purpose: Purpose, more: Partial<Roll> = {}) {
    this.roll = { title, skill: null, dice, keep: 'sum', bonus: [], page, inspire: false, purpose, ...more }
  }

  // ── Shared lookups ───────────────────────────────────────
  get e(): Encounter {
    if (!this.s.encounter) throw new RuleError('Ingen motståndare är här.', 'No opponent is here.')
    return this.s.encounter
  }
  get fighting() { return this.s.encounter?.awareness === 'detected' }
  enemy(id: string): CombatEnemy {
    const found = this.e.enemies.find((x) => x.uid === id && x.health > 0)
    if (!found) throw new RuleError('Målet finns inte kvar.', 'That target is gone.')
    return found
  }
  type(enemy: { type: string }): EnemyType { return ENEMY.get(enemy.type)! }
  alive() { return this.e.enemies.filter((x) => x.health > 0) }
  calm(sv = 'Det går inte mitt i en strid.', en = 'You cannot do that in the middle of a fight.', page: number | null = null) { if (this.fighting) throw new RuleError(sv, en, page) }
  room(lines = 1) { if (packLines(this.s) + lines > BACKPACK_LINES) throw new RuleError('Ryggsäcken är full. Lämna något först.', 'The backpack is full. Leave something first.', 25) }

  /** One action per turn in combat, p. 78. Outside combat nothing is spent. */
  act() {
    if (!this.fighting) return
    if (this.e.phase !== 'player') throw new RuleError('Svara på attacken först.', 'Answer the attack first.', 77)
    if (this.e.attack) this.e.attack = null
    if (this.e.actions < 1) throw new RuleError('Du har redan använt din handling den här rundan.', 'You have already used your action this round.', 78)
    this.e.actions--
  }

  // ── Damage to the survivor ───────────────────────────────
  hurt(amount: number, by: EnemyType, attack: EnemyAttack | null, double: boolean) {
    const s = this.s
    let damage = amount
    const steps = [`${amount}`]
    if (double) { damage *= 2; steps.push('× 2') }
    if (this.on('grounded')) { damage *= 2; steps.push('× 2 (Grounded)') }
    const shield = s.melee.find((m) => m.uid === s.active && m.id === 'riot-shield')
    if (attack && shield) {
      const less = this.rng(attack.range === 'ranged' ? 12 : 20)
      damage -= less
      steps.push(`− ${less}`)
      shield.durability!--
      if (shield.durability! <= 0) { this.breakMelee(shield.uid) }
    }
    if (s.worn.includes('bodyArmor')) { const less = this.rng(8); damage -= less; steps.push(`− ${less}`) }
    if (s.worn.includes('helmet')) { const less = this.rng(4); damage -= less; steps.push(`− ${less}`) }
    damage = Math.max(0, damage)
    if (this.on('groundedClickers') && by.id === 'clicker' && damage > 0) {
      damage = Math.max(damage, s.health)
      this.say('En Clicker som skadar dig tar all hälsa.', 'A Clicker that hurts you takes all health.', 37)
    }
    this.say(`${by.name} gör ${damage} skada på dig.`, `${by.name} deals ${damage} damage to you.`, by.page, steps.length > 1 ? `${steps.join(' ')} = ${damage}` : undefined)
    if (damage > 0) this.loseHealth(damage, by)
    if (!s.dead && !by.infected && damage >= 30 && attack) this.wound(attack.range)
  }

  loseHealth(damage: number, by: EnemyType | null) {
    const s = this.s
    if (s.health === 0) return this.die()
    s.health = Math.max(0, s.health - damage)
    if (s.health > 0) return
    if (perk(s, 'lastChance') && this.s.encounter && !this.e.used.includes('lastChance')) {
      this.e.used.push('lastChance')
      s.health = 1
      this.say('Last Chance: du stannar på 1 hälsa.', 'Last Chance: you stay at 1 health.', 34)
      return
    }
    s.zeroHits++
    this.say('Du är nere på 0 hälsa. Nästa skada dödar dig om du inte får vård.', 'You are down to 0 health. The next damage kills you unless you are treated.', 86)
    if (this.on('trauma') && s.zeroHits > 3) this.shake()
    if (by && BITE_ON[by.id]) this.bite(by)
  }

  bite(by: EnemyType) {
    const s = this.s
    const d6 = this.rng(6)
    if (d6 > BITE_ON[by.id]) return this.say('Du blev inte biten.', 'You were not bitten.', 85, `T6 = ${d6}`, sideRoll(BITE, [[6, d6]]))
    if (s.immune) return this.say('Du blev biten, men du är immun.', 'You were bitten, but you are immune.', 85)
    const d10 = this.rng(10)
    const spot = BITE_PLACES[d10 - 1]
    if (!spot.tier) {
      s.immune = true
      return this.say('Du blev biten. Ingenting händer. Du är immun.', 'You were bitten. Nothing happens. You are immune.', 85, `T10 = ${d10}`, sideRoll(BITE, [[6, d6], [10, d10]]))
    }
    if (!s.infection || s.infection.tier > spot.tier) s.infection = { tier: spot.tier, place: spot.place, day: s.day }
    this.say(`Du är biten i ${spot.place[0]}. Infektionen tar över inom ${BITE_TIME[spot.tier][0]}.`, `You are bitten in the ${spot.place[1]}. The infection takes over within ${BITE_TIME[spot.tier][1]}.`, 85, `T6 = ${d6}, T10 = ${d10}`, sideRoll(BITE, [[6, d6], [10, d10]]))
  }

  die() {
    const s = this.s
    if (this.on('soloRescue') && !s.rescued) {
      Object.assign(s, { rescued: true, health: 1, parts: 0, pills: 0 })
      this.leave()
      return this.say('Husregeln Soloräddning: du vaknar senare med 1 hälsa. Dina delar och piller är borta.', 'House rule Solo rescue: you wake later with 1 health. Your parts and pills are gone.', null)
    }
    s.dead = true
    this.leave()
    this.say('Du dör.', 'You die.', 86)
  }

  wound(range: 'melee' | 'ranged') {
    const s = this.s
    const roll = this.rng(8)
    const result = (range === 'melee' ? MELEE_CHART : RANGED_CHART)[roll - 1]
    const calc = `T8 = ${roll}`
    const shown = sideRoll(['Allvarlig skada', 'Serious wound'], [[8, roll]])
    const blocks = ARMOR_BLOCKS[range]
    if ((s.worn.includes('bodyArmor') && (blocks.bodyArmor as number[]).includes(roll)) || (s.worn.includes('helmet') && (blocks.helmet as number[]).includes(roll))) {
      return this.say('Skyddet räddar dig från en allvarlig skada.', 'Your protection saves you from a serious wound.', 111, calc, shown)
    }
    if (!result.startsWith('!')) {
      if (!s.wounds.includes(result)) s.wounds.push(result)
      const { name } = WOUNDS[result]
      return this.say(`Allvarlig skada: ${name[0]}.`, `Serious wound: ${name[1]}.`, 84, calc, shown)
    }
    const [kind, dice] = result.slice(1).split(':')
    if (kind === 'damage') {
      const extra = rollSum(this.rng, dice)
      this.say(`Ytterligare ${extra} skada.`, `Another ${extra} damage.`, 84, calc, shown)
      this.loseHealth(extra, null)
    } else if (kind === 'drop') {
      s.active = 'unarmed'
      this.say('Handen krossas och du tappar vapnet.', 'Your hand is smashed and you drop the weapon.', 84, calc, shown)
    } else if (kind === 'breakWeapon') {
      s.guns = s.guns.filter((g) => g.uid !== s.active)
      if (s.active !== 'unarmed') s.melee = s.melee.filter((m) => m.uid !== s.active)
      s.active = 'unarmed'
      this.say('Kulan förstör vapnet du håller i.', 'The bullet breaks the weapon in your hands.', 84, calc, shown)
    } else if (kind === 'stun') {
      if (s.encounter) this.e.used.push('stunned')
      this.say('Hjärnskakning: du missar nästa runda.', 'Concussion: you miss the next round.', 84, calc, shown)
    } else {
      this.leave()
      this.say('Träff i huvudet: du är medvetslös tills striden är över.', 'Headshot: you are unconscious until the encounter ends.', 84, calc, shown)
    }
  }

  shake() {
    if (this.s.trauma < 3) this.s.trauma++
    const stage = ([['Skakad', 'Shaken'], ['Traumatiserad', 'Traumatized'], ['Bruten', 'Broken']] as Bilingual[])[this.s.trauma - 1]
    this.say(`Trauma, steg ${this.s.trauma}: ${stage[0]}.`, `Trauma, stage ${this.s.trauma}: ${stage[1]}.`, 35)
  }

  breakMelee(id: string) {
    const weapon = this.s.melee.find((m) => m.uid === id)
    if (!weapon) return
    this.s.melee = this.s.melee.filter((m) => m.uid !== id)
    if (this.s.active === id) this.s.active = 'unarmed'
    const name = MELEE_BY_ID.get(weapon.id)!
    this.say(`${name.name} går sönder.`, `The ${name.name} breaks.`, name.page)
  }

  // ── Damage to enemies ────────────────────────────────────
  strike(target: CombatEnemy, damage: number, ap: number | null, calc: string, page: number, blade = true) {
    const type = this.type(target)
    let dealt = damage
    const armored = blade && (type.armor || type.helmet) && ap !== 0 && !(ap != null && target.breached >= ap)
    if (armored) {
      const less = (type.armor ? this.rng(8) : 0) + (type.helmet ? this.rng(4) : 0)
      dealt = Math.max(0, damage - less)
      calc += ` − ${less} = ${dealt}`
    }
    if (type.armor || type.helmet) target.breached++
    const before = target.taken
    target.taken += dealt
    target.health = Math.max(0, target.health - dealt)
    this.say(`${target.name} tar ${dealt} skada.`, `${target.name} takes ${dealt} damage.`, page, calc)
    if (target.type === 'rat-king' && target.health > 0) {
      for (let i = Math.floor(before / 50); i < Math.floor(target.taken / 50); i++) {
        const id = this.rng(2) === 1 ? 'stalker' : 'clicker'
        this.e.enemies.push(spawn(this.s, id, this.e.enemies.length + 1, 'near', this.rng))
        this.say(`En ${ENEMY.get(id)!.name} sliter sig loss ur massan.`, `A ${ENEMY.get(id)!.name} tears loose from the mass.`, 92)
      }
    }
    if (target.health === 0) this.fall(target)
  }

  fall(target: CombatEnemy) {
    const type = this.type(target)
    this.say(`${target.name} dör.`, `${target.name} dies.`, 86)
    this.e.incoming = this.e.incoming.map((i) => ({ ...i, enemies: i.enemies.filter((x) => x !== target.uid) })).filter((i) => i.enemies.length > 0)
    if (!type.infected) this.s.bodies.push({ uid: target.uid, type: target.type })
    if (type.deathBlast && target.distance === 'engaged' && this.fighting) this.e.used.push(`blast:${target.type}`)
  }

  /** Ends the encounter when nobody is left. */
  settle() {
    if (!this.s.encounter || this.roll) return
    const blast = this.e.used.find((x) => x.startsWith('blast:'))
    if (blast) {
      this.e.used = this.e.used.filter((x) => x !== blast)
      const type = ENEMY.get(blast.slice(6))!
      this.ask('elusive', ['Undvik sporexplosionen', 'Avoid the spore explosion'], { t: 'deathBlast', damage: type.deathBlast!, dc: type.dodge }, { tags: ['dodge'], page: 90 })
      return
    }
    if (this.alive().length > 0) return
    this.leave()
    this.say('Faran är över.', 'The danger is over.', null)
  }
  leave() {
    if (this.s.encounter?.brick) this.s.bottleBrick = null
    this.s.encounter = null
  }

  // ── Combat rounds, p. 77–78 ──────────────────────────────
  detect(playerFirst: boolean) {
    const e = this.e
    e.awareness = 'detected'
    e.round = 1
    Object.assign(e, { phase: 'player', actions: 1, moved: false, attack: null, incoming: [] })
    this.say('Du är upptäckt. Striden börjar.', 'You are detected. The fight begins.', 81)
    if (this.on('trauma') && this.s.trauma === 1) {
      this.say('Du fryser under första rundan.', 'You freeze during the first round.', 35)
      playerFirst = false
    }
    if (!playerFirst) this.enemyTurn()
  }

  enemyTurn() {
    const e = this.e
    e.attack = null
    const melee: { enemy: CombatEnemy; attacks: EnemyAttack[] }[] = []
    const incoming: Incoming[] = []
    // Attacks on companions are answered by them, outside this turn.
    const others: NonNullable<Encounter['others']> = []
    if (this.s.health === 0 && e.guard) for (const x of this.alive()) x.prey ??= e.guard
    for (const enemy of this.alive()) {
      const type = this.type(enemy)
      if (enemy.stunned) {
        enemy.stunned = false
        this.say(`${enemy.name} är omtöcknad och missar sin tur.`, `${enemy.name} is stunned and misses the turn.`, 77)
        continue
      }
      if (type.harmless) { this.say(`${enemy.name} skäller och avslöjar var du är.`, `${enemy.name} barks and gives away where you are.`, type.page); continue }
      if (enemy.prey) {
        for (const attack of type.attacks) others.push({ prey: enemy.prey, enemies: [enemy.uid], attack })
        continue
      }
      for (const attack of type.attacks) if (attack.range === 'ranged') incoming.push({ enemies: [enemy.uid], attack })
      const close = type.attacks.filter((a) => a.range === 'melee')
      if (close.length === 0) continue
      if (enemy.distance !== 'engaged') {
        const trap = e.traps.shift()
        if (trap) {
          const damage = rollSum(this.rng, THROWABLE_DAMAGE[trap]!)
          this.say(`${enemy.name} utlöser din ${THROWABLE_NAMES[trap][0].toLowerCase()}.`, `${enemy.name} sets off your ${THROWABLE_NAMES[trap][1].toLowerCase()}.`, trap === 'trapMine' ? 76 : 73)
          this.strike(enemy, damage, 0, `${damage}`, trap === 'trapMine' ? 76 : 73, false)
          if (enemy.health === 0) continue
        }
        if (enemy.distance === 'far' && type.slow) { enemy.distance = 'near'; this.say(`${enemy.name} kommer närmare.`, `${enemy.name} comes closer.`, type.page); continue }
        enemy.distance = 'engaged'
      }
      melee.push({ enemy, attacks: close })
    }
    // Everyone who attacks in melee at the same time is avoided with one roll.
    for (let wave = 0; ; wave++) {
      const group = melee.filter((m) => m.attacks[wave])
      if (group.length === 0) break
      incoming.push({ enemies: group.map((m) => m.enemy.uid), attack: group[0].attacks[wave] })
    }
    e.incoming = incoming
    if (others.length > 0) e.others = [...(e.others ?? []), ...others]
    this.nextAttack()
  }

  nextAttack() {
    if (!this.s.encounter || this.s.dead) return
    const e = this.e
    if (this.roll) return
    if (this.alive().length === 0) return this.settle()
    if (this.s.health === 0 && e.guard && e.incoming.length > 0) {
      const prey = e.guard
      e.others = [...(e.others ?? []), ...e.incoming.map((i) => ({ prey, enemies: i.enemies, attack: i.attack }))]
      e.incoming = []
      this.say('Dina följeslagare drar till sig dem.', 'Your companions draw them away.', null)
    }
    if (e.incoming.length === 0) return this.newRound()
    e.phase = 'react'
    const names = e.incoming[0].enemies.map((id) => this.enemy(id).name)
    this.say(`${names.join(' och ')} attackerar dig.`, `${names.join(' and ')} attack${names.length > 1 ? '' : 's'} you.`, 77)
  }

  newRound() {
    const e = this.e
    if (e.awareness !== 'detected') return
    e.round++
    Object.assign(e, { phase: 'player', actions: 1 + e.used.filter((x) => x === 'freeAction').length, moved: false, attack: null })
    e.used = e.used.filter((x) => x !== 'freeAction')
    for (const enemy of this.alive()) {
      enemy.suppressed = false
      if (enemy.ignited) { const burn = rollSum(this.rng, enemy.ignited); this.strike(enemy, burn, 0, `${burn}`, 55, false) }
    }
    if (this.s.wounds.includes('bleeding')) {
      const lost = this.rng(6)
      this.say(`Du blöder och förlorar ${lost} hälsa.`, `You bleed and lose ${lost} health.`, 84, `T6 = ${lost}`, sideRoll(['Blödning', 'Bleeding'], [[6, lost]]))
      this.loseHealth(lost, null)
    }
    if (!this.s.encounter) return
    this.settle()
    if (!this.s.encounter) return
    if (e.used.includes('stunned')) {
      e.used = e.used.filter((x) => x !== 'stunned')
      this.say('Du är omtöcknad och missar rundan.', 'You are stunned and miss the round.', 84)
      this.enemyTurn()
    }
  }

  /** The attack at the front of the queue lands. */
  takeHit(double: boolean, single?: string) {
    const attack = this.e.incoming.shift()!
    for (const id of single ? [single] : attack.enemies) {
      if (this.s.dead || !this.s.encounter) return
      const enemy = this.enemy(id)
      const type = this.type(enemy)
      // In a group, each enemy uses its own matching attack.
      const own = type.attacks.find((a) => a.name === attack.attack.name && a.range === attack.attack.range) ?? type.attacks.find((a) => a.range === attack.attack.range) ?? attack.attack
      enemy.injuredYou = true
      if (own.grab) enemy.holding = true
      if (own.stun) { this.e.used.push('stunned'); this.say('Du är omtöcknad och missar nästa runda.', 'You are stunned and miss the next round.', 77) }
      if (own.damage) this.hurt(rollSum(this.rng, own.damage), type, own, double)
    }
  }

  // ── Loot, p. 104–107 ─────────────────────────────────────
  find(entry: LootEntry, page: number) {
    const s = this.s
    const crow = this.on('grounded') ? 0 : perk(s, 'crow')
    const more = [0, 0, 1, 3][crow]
    if (entry.kind === 'parts' || entry.kind === 'pills') {
      const d = this.rng(entry.amounts.length)
      const got = entry.amounts[d - 1] * (crow >= 1 ? 2 : 1)
      s[entry.kind] += got
      const name: Bilingual = entry.kind === 'parts' ? ['delar', 'parts'] : ['piller', 'pills']
      return this.say(`Du hittar ${got} ${name[0]}.`, `You find ${got} ${name[1]}.`, page, `T${entry.amounts.length} = ${d}`, sideRoll(FIND, [[entry.amounts.length, d]]))
    }
    if (entry.kind === 'ammo') {
      const d = this.rng(entry.options.length)
      const { ammo, count } = entry.options[d - 1]
      const got = (count === 'magazine' ? MAGAZINE[ammo]! : count) + more
      s.ammo[ammo] += got
      return this.say(`Du hittar ammunition: ${got} × ${ammo}.`, `You find ammunition: ${got} × ${ammo}.`, page, `T${entry.options.length} = ${d}`, sideRoll(FIND, [[entry.options.length, d]]))
    }
    if (entry.kind === 'item') return this.give(entry.id, 1 + more, page)
    const d = this.rng(entry.options.length)
    const id = entry.options[d - 1]
    if (entry.kind === 'throwable') return this.give(id as ThrowableId, 1 + more, page)
    if (entry.kind === 'gear') return this.give(id as GearId, 1, page)
    this.giveWeapon(entry.kind, id, page)
  }
  give(id: string, count: number, page: number) {
    const s = this.s
    if ((MATERIALS as readonly string[]).includes(id)) {
      s.materials[id as MaterialId] += count
      return this.say(`Du hittar ${count} × ${MATERIAL_NAMES[id as MaterialId][0].toLowerCase()}.`, `You find ${count} × ${MATERIAL_NAMES[id as MaterialId][1].toLowerCase()}.`, page)
    }
    if (id === 'firstAid') { s.kits += count; return this.say(`Du hittar ${count} förbandslåda.`, `You find ${count} first aid kit.`, page) }
    if (id === 'medicine') { s.medicine += count; return this.say(`Du hittar ${count} medicin.`, `You find ${count} medicine.`, page) }
    if ((THROWABLES as readonly string[]).includes(id)) {
      const got = addThrowable(s, id as ThrowableId, count)
      const name = THROWABLE_NAMES[id as ThrowableId]
      return got ? this.say(`Du hittar ${got} × ${name[0].toLowerCase()}.`, `You find ${got} × ${name[1].toLowerCase()}.`, page)
        : this.say(`Du hittar ${name[0].toLowerCase()} men kan bara bära ${MAX_THROWABLES}.`, `You find a ${name[1].toLowerCase()} but can only carry ${MAX_THROWABLES}.`, 25)
    }
    const gear = id as GearId
    const { name } = GEAR_INFO[gear]
    if (s.gear.includes(gear)) return this.say(`Du hittar ${name[0].toLowerCase()}, men har redan en.`, `You find a ${name[1].toLowerCase()}, but already have one.`, page)
    if (packLines(s) >= BACKPACK_LINES) return this.say(`Du hittar ${name[0].toLowerCase()} men ryggsäcken är full.`, `You find a ${name[1].toLowerCase()} but the backpack is full.`, 25)
    s.gear.push(gear)
    this.say(`Du hittar ${name[0].toLowerCase()}.`, `You find a ${name[1].toLowerCase()}.`, page)
  }
  /** Something picked up outside the loot tables: by the player's own word or in the story. */
  collect(item: string, wanted = 1) {
    const s = this.s
    const text = item.trim().replace(/\s+/g, ' ').slice(0, MAX_ITEM_NAME)
    if (!text) throw new RuleError('Skriv vad du vill lägga till.', 'Write what you want to add.')
    const count = Math.max(1, Math.min(MAX_ITEM_COUNT, Math.round(Number(wanted)) || 1))
    const known = knownThing(text)
    const got = (n: number, name: Bilingual) => this.say(`Du har nu med dig ${n > 1 ? `${n} × ` : ''}${name[0]}.`, `You now carry ${n > 1 ? `${n} × ` : ''}${name[1]}.`, null)
    if (!known) {
      this.room()
      const line = count > 1 ? `${text} × ${count}` : text
      s.pack.push(line)
      return got(1, [line, line])
    }
    switch (known.kind) {
      case 'gun': case 'melee':
        if (freeSlot(s, known.kind === 'gun' ? GUN.get(known.id)!.size : 'melee') === 'pack') this.room()
        if (known.kind === 'gun') addGun(s, known.id)
        else addMelee(s, known.id)
        return got(1, known.name)
      case 'gear':
        if (s.gear.includes(known.id)) throw new RuleError(`Du har redan: ${known.name[0]}.`, `You already have: ${known.name[1]}.`)
        if (!known.id.endsWith('Holster')) this.room()
        s.gear.push(known.id)
        return got(1, known.name)
      case 'throwable': {
        const added = addThrowable(s, known.id, count)
        if (!added) throw new RuleError(`Du kan bara bära ${MAX_THROWABLES} av samma sort.`, `You can only carry ${MAX_THROWABLES} of a kind.`, 25)
        return got(added, known.name)
      }
      case 'carried':
        if (s.bottleBrick) throw new RuleError('Du bär redan en flaska eller tegelsten.', 'You already carry a bottle or brick.')
        s.bottleBrick = known.id
        return got(1, known.name)
      case 'ammo': s.ammo[known.id] += count; break
      case 'material': s.materials[known.id] += count; break
      case 'amount': s[known.id] += count
    }
    got(count, known.name)
  }
  giveWeapon(kind: 'gun' | 'melee', id: string, page: number) {
    const s = this.s
    const name = (kind === 'gun' ? GUN.get(id) : MELEE_BY_ID.get(id))?.name ?? 'Shiv'
    const slot = id === 'shiv' ? null : freeSlot(s, kind === 'gun' ? GUN.get(id)!.size : 'melee')
    if (slot === 'pack' && packLines(s) >= BACKPACK_LINES) return this.say(`Du hittar ${name} men ryggsäcken är full.`, `You find a ${name} but the backpack is full.`, 25)
    if (kind === 'gun') addGun(s, id)
    else addMelee(s, id)
    this.say(`Du hittar ${name}.${kind === 'gun' ? ' Den är oladdad.' : ''}`, `You find a ${name}.${kind === 'gun' ? ' It is empty.' : ''}`, page)
  }

  // ── Actions ──────────────────────────────────────────────
  perform(a: Action): boolean {
    const s = this.s
    if (s.dead) throw new RuleError('Överlevaren är död.', 'The survivor is dead.', 86)
    if (s.encounter?.phase === 'react' && a.type !== 'react') throw new RuleError('Svara på attacken först.', 'Answer the attack first.', 77)
    if (s.encounter?.phase === 'shiv' && a.type !== 'shiv') throw new RuleError('Välj först om du använder din shiv.', 'First choose whether to use your shiv.', 65)

    switch (a.type) {
      case 'journal': {
        for (const [key, value] of Object.entries(a.fields)) if (key in s.journal) s.journal[key as 'name'] = String(value).slice(0, 4000)
        if (!s.journal.name?.trim()) throw new RuleError('Överlevaren behöver ett namn.', 'The survivor needs a name.', 26)
        return false
      }
      // ── Searching ──
      case 'scavenge': {
        this.calm('Du kan bara söka när du inte strider.', 'You can only search when you are not fighting.', 104)
        if (!s.zone) throw new RuleError('Spelledaren har inte beskrivit något att söka igenom här.', 'The game master has not described anything to search here.', 104)
        if (this.on('lootAttempts') && s.zone.attempts == null) {
          this.askDice(['Hur många gånger kan området genomsökas?', 'How many times can the area be searched?'], [10], 104, { t: 'attempts' })
          return false
        }
        if (s.zone.attempts != null && s.zone.attempts < 1) throw new RuleError('Här finns inget mer att hitta.', 'There is nothing more to find here.', 104)
        this.ask('scavenging', ['Söka förråd', 'Scavenging'], { t: 'scavenge' }, { page: 104 })
        return false
      }
      case 'findThrowable':
        if (s.bottleBrick) throw new RuleError('Du kan bara bära en flaska eller tegelsten.', 'You can only carry one bottle or brick.', 25)
        this.act()
        this.ask('scavenging', ['Leta efter något att kasta', 'Look for something to throw'], { t: 'throwable', want: a.want }, { page: 71 })
        return false
      case 'loot': {
        this.calm()
        const body = s.bodies.find((b) => b.uid === a.body)
        if (!body) throw new RuleError('Den kroppen är redan genomsökt.', 'That body has already been searched.', 105)
        s.bodies = s.bodies.filter((b) => b !== body)
        const type = ENEMY.get(body.type)!
        const grounded = this.on('grounded')
        if (!grounded) {
          if (type.weapon && GUN.has(type.weapon)) this.giveWeapon('gun', type.weapon, 105)
          else if (type.weapon && MELEE_BY_ID.has(type.weapon)) this.giveWeapon('melee', type.weapon, 105)
          else if (type.weapon && (THROWABLES as readonly string[]).includes(type.weapon)) this.give(type.weapon, 1, 105)
          for (const gear of type.gear) this.give(gear, 1, 105)
        }
        const d = this.rng(grounded ? 8 : 6)
        const calc = `T${grounded ? 8 : 6} = ${d}`
        const page = grounded ? 36 : 105
        const ammo = type.weapon && GUN.get(type.weapon)?.ammo
        const get = (what: 'parts' | 'pills', sides: number) => { const n = this.rng(sides); s[what] += n; this.say(`${type.name} har ${n} ${what === 'parts' ? 'delar' : 'piller'}.`, `${type.name} carries ${n} ${what}.`, page, `${calc}, T${sides} = ${n}`, sideRoll(FIND, [[grounded ? 8 : 6, d], [sides, n]])) }
        if (d === 2 && ammo) { const n = this.rng(4); s.ammo[ammo] += n; this.say(`${type.name} har ${n} × ${ammo}.`, `${type.name} carries ${n} × ${ammo}.`, page, `${calc}, T4 = ${n}`, sideRoll(FIND, [[grounded ? 8 : 6, d], [4, n]])) }
        else if (d === 4) get(grounded ? 'pills' : 'parts', grounded ? 4 : 10)
        else if (grounded && d === 5) get('parts', 6)
        else if (d === 6 && !grounded) get('pills', 10)
        else if (d === 8) get('parts', 8)
        else this.say(`${type.name} har inget mer.`, `${type.name} carries nothing more.`, page, calc)
        return true
      }

      // ── Weapons and gear ──
      case 'reload': {
        const gun = s.guns.find((g) => g.uid === (a.weapon ?? s.active))
        if (!gun) throw new RuleError('Välj ett skjutvapen att ladda.', 'Choose a gun to reload.')
        const base = GUN.get(gun.id)!
        const stats = gunStats(gun)
        if (gun.loaded >= stats.capacity) throw new RuleError('Vapnet är redan fulladdat.', 'The weapon is already full.', base.page)
        const reserve = s.ammo[base.ammo]
        if (reserve < 1) throw new RuleError(`Du har ingen reservammunition av typen ${base.ammo}.`, `You have no spare ${base.ammo} ammunition.`, base.page)
        const free = this.fighting && stats.freeReload && gun.loaded === 0
        if (!free) this.act()
        // Outside combat there is time to load round after round.
        const size = !this.fighting || stats.reload === 'full' ? stats.capacity : stats.reload
        const count = Math.min(size, stats.capacity - gun.loaded, reserve)
        const before = gun.loaded
        gun.loaded += count
        s.ammo[base.ammo] -= count
        if (this.fighting && stats.reloadAndFire) this.e.actions++
        this.say(`Du laddar ${count} × ${base.ammo} i ${base.name}.`, `You load ${count} × ${base.ammo} into the ${base.name}.`, base.page, `${before} + ${count} = ${gun.loaded}/${stats.capacity}. ${reserve} − ${count} = ${s.ammo[base.ammo]}`)
        return this.fighting
      }
      case 'draw': {
        const weapon = [...s.guns, ...s.melee].find((x) => x.uid === a.weapon)
        if (a.weapon !== 'unarmed' && !weapon) throw new RuleError('Du har inte det vapnet.', 'You do not have that weapon.')
        if (weapon?.slot === 'pack') throw new RuleError('Vapnet ligger i ryggsäcken. Utrusta det först.', 'The weapon is in the backpack. Equip it first.', 39)
        this.canHold(a.weapon)
        s.active = a.weapon
        return false
      }
      case 'equip': {
        const gun = s.guns.find((g) => g.uid === a.weapon)
        const weapon = gun ?? s.melee.find((m) => m.uid === a.weapon)
        if (!weapon) throw new RuleError('Du har inte det vapnet.', 'You do not have that weapon.')
        const size = gun ? GUN.get(gun.id)!.size : 'melee'
        if (a.slot !== 'pack' && a.slot !== size && a.slot !== `${size}Holster`) throw new RuleError('Vapnet passar inte där.', 'The weapon does not fit there.', 25)
        if (a.slot.endsWith('Holster') && !s.gear.includes(a.slot as GearId)) throw new RuleError('Du behöver ett hölster.', 'You need a holster.', 39)
        if (this.fighting) this.act()
        const other = a.slot === 'pack' ? undefined : [...s.guns, ...s.melee].find((x) => x.slot === a.slot && x !== weapon)
        if (other) other.slot = weapon.slot
        weapon.slot = a.slot
        if (packLines(s) > BACKPACK_LINES) this.room(0)
        for (const x of [weapon, other]) if (x?.slot === 'pack' && s.active === x.uid) s.active = 'unarmed'
        return this.fighting
      }
      case 'wear': {
        if (!s.gear.includes(a.gear) || !['flashlight', 'gasMask', 'bodyArmor', 'helmet'].includes(a.gear)) throw new RuleError('Du kan inte bära det.', 'You cannot wear that.')
        if (this.fighting) this.act()
        s.worn = s.worn.filter((g) => g !== a.gear)
        if (a.on) s.worn.push(a.gear)
        else if (packLines(s) > BACKPACK_LINES) this.room(0)
        return this.fighting
      }
      case 'add':
        this.collect(String(a.item ?? ''), a.count)
        return false
      case 'drop': {
        const at = s.pack.indexOf(a.item)
        if (at >= 0) s.pack.splice(at, 1)
        else if (s.gear.includes(a.item as GearId)) { s.gear = s.gear.filter((g) => g !== a.item); s.worn = s.worn.filter((g) => g !== a.item) }
        else {
          s.guns = s.guns.filter((g) => g.uid !== a.item)
          s.melee = s.melee.filter((m) => m.uid !== a.item)
          if (s.active === a.item) s.active = 'unarmed'
        }
        return false
      }

      // ── Health ──
      case 'useKit':
        if (s.kits < 1) throw new RuleError('Du har ingen förbandslåda.', 'You have no first aid kit.', 110)
        if (s.health >= maxHealth(s) && !s.wounds.some((w) => WOUNDS[w].cure.kit)) throw new RuleError('Du behöver ingen vård nu.', 'You need no treatment now.', 110)
        this.act()
        this.ask('medicine', ['Använd förbandslåda', 'Use a first aid kit'], { t: 'kit' }, { page: 110 })
        return false
      case 'useMedicine': {
        if (s.medicine < 1) throw new RuleError('Du har ingen medicin.', 'You have no medicine.', 110)
        const wound = s.wounds.find((w) => WOUNDS[w].cure.medicine && (!a.wound || a.wound === w))
        if (!wound) throw new RuleError('Du har inget sår som medicin hjälper mot.', 'You have no wound that medicine helps.', 110)
        this.act()
        s.medicine--
        s.wounds = s.wounds.filter((w) => w !== wound)
        this.say(`Medicinen botar: ${WOUNDS[wound].name[0]}.`, `The medicine cures: ${WOUNDS[wound].name[1]}.`, 110)
        return true
      }
      case 'treat': {
        const wound = WOUNDS[a.wound]
        if (!wound || !s.wounds.includes(a.wound)) throw new RuleError('Du har inte den skadan.', 'You do not have that wound.')
        this.calm()
        if (a.wound === 'penetrating') { this.ask('medicine', ['Ta ut kulan', 'Remove the bullet'], { t: 'bullet' }, { page: 84 }); return false }
        const skill = skillValue(s, 'medicine').modifier
        if (!wound.cure.skill || skill < wound.cure.skill) throw new RuleError(wound.cure.skill ? `Det kräver +${wound.cure.skill} i Medicin.` : 'Skadan kräver annan vård.', wound.cure.skill ? `That takes +${wound.cure.skill} in Medicine.` : 'The wound needs other treatment.', 84)
        s.wounds = s.wounds.filter((w) => w !== a.wound)
        this.say(`Du behandlar: ${wound.name[0]}.`, `You treat: ${wound.name[1]}.`, 84)
        return true
      }
      case 'endure': {
        const tier = perk(s, 'endureAndSurvive')
        if (!tier || !this.fighting) throw new RuleError('Det kräver Endure and Survive och en pågående strid.', 'That takes Endure and Survive and a fight in progress.', 33)
        if (s.kits > 0) throw new RuleError('Förmågan gäller bara utan förbandslåda.', 'The ability only works without a first aid kit.', 33)
        if (this.e.used.includes('endure')) throw new RuleError('Redan använd i den här striden.', 'Already used in this fight.', 33)
        this.act()
        this.e.used.push('endure')
        this.askDice(['Endure and Survive', 'Endure and Survive'], [[6, 12, 20][tier - 1]], 33, { t: 'endure' })
        return false
      }

      // ── Making and improving ──
      case 'craft': {
        const recipe = RECIPES[a.item]
        if (!recipe) throw new RuleError('Okänt recept.', 'Unknown recipe.', 108)
        if ((THROWABLES as readonly string[]).includes(a.item) && s.throwables[a.item as ThrowableId] >= MAX_THROWABLES) throw new RuleError(`Du kan bara bära ${MAX_THROWABLES} av varje.`, `You can only carry ${MAX_THROWABLES} of each.`, 25)
        const have = (k: string) => (k === 'arrow' ? s.ammo.arrow : s.materials[k as MaterialId])
        const missing = Object.entries(recipe).filter(([k, n]) => have(k) < n!)
        if (missing.length > 0) {
          const list = (i: 0 | 1) => missing.map(([k]) => (k === 'arrow' ? CRAFT_NAMES.arrow : MATERIAL_NAMES[k as MaterialId])[i].toLowerCase()).join(', ')
          throw new RuleError(`Det saknas: ${list(0)}.`, `Missing: ${list(1)}.`, 108)
        }
        this.act()
        for (const [k, n] of Object.entries(recipe)) { if (k === 'arrow') s.ammo.arrow -= n!; else s.materials[k as MaterialId] -= n! }
        if (a.item === 'shiv') s.shivs++
        else if (a.item === 'arrow') s.ammo.arrow++
        else if (a.item === 'fireArrow') s.specialArrows.fire++
        else if (a.item === 'explosiveArrow') s.specialArrows.explosive++
        else if (a.item === 'firstAid') s.kits++
        else s.throwables[a.item]++
        const name = CRAFT_NAMES[a.item]
        this.say(`Du tillverkar: ${name[0].toLowerCase()}.`, `You craft: ${name[1].toLowerCase()}.`, 108)
        return this.fighting
      }
      case 'build': {
        this.calm()
        const pay = (cost: number | null | undefined, page: number) => {
          if (cost == null) throw new RuleError('Det går inte att tillverka.', 'That cannot be crafted.', page)
          this.pay('parts', cost, page)
        }
        if (a.kind === 'gun') {
          const gun = GUN.get(a.id)
          if (freeSlot(s, gun?.size ?? 'long') === 'pack') this.room()
          pay(gun?.craft, gun?.page ?? 39)
          addGun(s, a.id)
        } else if (a.kind === 'melee') {
          const weapon = MELEE_BY_ID.get(a.id)
          if (freeSlot(s, 'melee') === 'pack') this.room()
          pay(weapon?.craft, weapon?.page ?? 56)
          addMelee(s, a.id)
        } else if (a.kind === 'gear') {
          const gear = GEAR_INFO[a.id as GearId]
          if (!gear || s.gear.includes(a.id as GearId)) throw new RuleError('Du har redan en.', 'You already have one.', gear?.page ?? 111)
          if (!a.id.endsWith('Holster')) this.room()
          pay(gear.craft, gear.page)
          s.gear.push(a.id as GearId)
        } else if (a.kind === 'brassKnuckles') {
          if (s.brassKnuckles) throw new RuleError('Du har redan knogjärn.', 'You already have brass knuckles.', 56)
          pay(15, 56)
          s.brassKnuckles = true
        } else if (a.kind === 'silencer') {
          const gun = s.guns.find((g) => g.uid === a.id)
          if (gun?.id !== 'pistol') throw new RuleError('Ljuddämpare är gjorda för pistoler.', 'Silencers are made for pistols.', 70)
          pay(SILENCER.craft, 70)
          gun.silencer = SILENCER.shots[perk(s, 'assassin')]
        } else {
          const weapon = s.melee.find((m) => m.uid === a.id)
          if (!weapon || !MELEE_BY_ID.get(weapon.id)!.bladeable || weapon.bladed) throw new RuleError('Det går inte att fästa blad där.', 'You cannot attach blades there.', 60)
          if (s.materials.blade < 1) throw new RuleError('Du behöver ett blad.', 'You need a blade.', 60)
          s.materials.blade--
          weapon.bladed = true
        }
        this.say('Klart.', 'Done.', null)
        return false
      }
      case 'buyPerk': {
        this.calm('Uppgraderingar kan inte köpas under strid.', 'Upgrades cannot be bought during combat.', 31)
        const info = PERK.get(a.perk)
        if (!info) throw new RuleError('Okänd uppgradering.', 'Unknown upgrade.', 31)
        if (a.perk === 'crow' && this.on('grounded')) throw new RuleError('Crow är avstängd i Grounded.', 'Crow is disabled in Grounded.', 36)
        const tier = perk(s, a.perk)
        if (tier >= info.costs.length) throw new RuleError('Uppgraderingen är redan på högsta nivå.', 'The upgrade is already at its highest tier.', info.page)
        this.pay('pills', info.costs[tier], info.page)
        s.perks[a.perk] = tier + 1
        if (a.perk === 'durable') for (const m of s.melee) if (m.durability != null && m.id !== 'riot-shield') m.durability++
        this.say(`${info.name}, steg ${tier + 1}: ${info.effect[0]}.`, `${info.name}, tier ${tier + 1}: ${info.effect[1]}.`, info.page)
        return false
      }
      case 'upgradeGun': {
        this.calm()
        const gun = s.guns.find((g) => g.uid === a.weapon)
        const base = gun && GUN.get(gun.id)
        const path = base?.upgrades.find((p) => p.id === a.path)
        if (!gun || !path) throw new RuleError('Uppgraderingen finns inte för det vapnet.', 'That weapon has no such upgrade.')
        const tier = gun.upgrades[a.path] ?? 0
        const step = path.steps[tier]
        if (!step) throw new RuleError('Uppgraderingen är redan på högsta nivå.', 'The upgrade is already at its highest tier.', base!.page)
        this.needTool(step.tool, base!.page)
        this.pay('parts', step.parts, base!.page)
        gun.upgrades[a.path] = tier + 1
        this.say(`${base!.name}: ${path.name[0].toLowerCase()} uppgraderad.`, `${base!.name}: ${path.name[1].toLowerCase()} upgraded.`, base!.page)
        return false
      }
      case 'upgradeMolotov': {
        this.calm()
        const step = a.path === 'spread' ? (s.molotov.spread ? null : { tool: 1, parts: 30 }) : MOLOTOV_STEPS[s.molotov.burn]
        if (!step) throw new RuleError('Uppgraderingen är redan på högsta nivå.', 'The upgrade is already at its highest tier.', 72)
        this.needTool(step.tool, 72)
        this.pay('parts', step.parts, 72)
        if (a.path === 'spread') s.molotov.spread = true
        else s.molotov.burn++
        this.say('Molotov uppgraderad.', 'Molotov upgraded.', 72)
        return false
      }

      // ── Stealth, p. 81 ──
      case 'sneak': {
        const e = this.e
        if (e.awareness === 'detected') throw new RuleError('Du är upptäckt. Göm dig först.', 'You are detected. Hide first.', 81)
        const target = a.target ? this.enemy(a.target) : null
        if (s.zone?.sneakGranted) { this.sneakPast(target); return true }
        const dc = Math.max(...this.alive().map((x) => this.type(x).sneak))
        this.ask('elusive', target ? ['Smyga upp bakom', 'Sneak up behind'] : ['Smyga förbi', 'Sneak past'], { t: 'sneak', dc, target: target?.uid ?? null }, { tags: ['stealth'], edge: e.distracted ? 1 : 0, page: 81 })
        return false
      }
      case 'stealthKill': {
        const target = this.enemy(a.target)
        if (this.fighting || !target.behind) throw new RuleError('Du måste först smyga upp bakom målet.', 'You must first sneak up behind the target.', 81)
        const blade = s.melee.find((m) => m.id === 'switchblade' && m.slot === 'melee')
        if (s.shivs > 0 || blade) {
          if (!blade) this.wearShiv()
          target.health = 0
          this.say('En ljudlös stöt. Målet dör direkt.', 'A silent strike. The target dies at once.', blade ? 66 : 65)
          this.fall(target)
          this.settle()
          return true
        }
        this.ask('brutality', ['Ljudlöst dråp', 'Stealth kill'], { t: 'stealthKill', target: target.uid }, { page: 81 })
        return false
      }
      case 'distract': {
        const e = this.e
        if (this.fighting) throw new RuleError('De vet redan var du är.', 'They already know where you are.', 71)
        if (!s.bottleBrick) throw new RuleError('Du har inget att kasta.', 'You have nothing to throw.', 71)
        s.bottleBrick = null
        this.ask('aiming', ['Avled med ett kast', 'Distract with a throw'], { t: 'distract', dc: Math.max(...e.enemies.map((x) => this.type(x).hit)) }, { page: 71 })
        return false
      }
      case 'place': {
        if (s.throwables[a.item] < 1) throw new RuleError('Du har ingen sådan.', 'You have none of those.', 73)
        if (s.encounter && s.encounter.awareness !== 'undetected' && a.item === 'trapMine') throw new RuleError('Minan måste placeras medan du är oupptäckt.', 'The mine must be placed while you are undetected.', 76)
        if (!s.encounter) throw new RuleError('Vänta tills du vet varifrån de kommer.', 'Wait until you know where they will come from.', 73)
        this.act()
        s.throwables[a.item]--
        this.e.traps.push(a.item)
        this.say(`Du gillrar: ${THROWABLE_NAMES[a.item][0].toLowerCase()}.`, `You set: ${THROWABLE_NAMES[a.item][1].toLowerCase()}.`, a.item === 'trapMine' ? 76 : 73)
        return true
      }

      // ── Combat ──
      case 'move': {
        const e = this.e
        if (!this.fighting || e.phase !== 'player') throw new RuleError('Du kan bara förflytta dig så i din tur i strid.', 'You can only move like this on your turn in a fight.', 78)
        if (e.moved) throw new RuleError('Du har redan förflyttat dig.', 'You have already moved.', 78)
        if (s.wounds.includes('artery')) throw new RuleError('Du kan inte röra dig förrän blödningen är stoppad.', 'You cannot move until the bleeding is stopped.', 84)
        const target = a.to === 'engage' ? this.enemy(a.target ?? '') : null
        const cover = a.to === 'cover' ? e.coverAvailable : 0
        if (a.to === 'cover' && !cover) throw new RuleError('Här finns inget skydd.', 'There is no cover here.', 82)
        e.moved = true
        const held = this.alive().filter((x) => x.holding)
        if (held.length) throw new RuleError('Du hålls fast. Slit dig loss först.', 'You are held. Break free first.', 90)
        // Leaving an arm's length gives a free attack, p. 77.
        const free = this.alive().filter((x) => x.distance === 'engaged' && x !== target && !x.stunned && this.type(x).attacks.some((t) => t.range === 'melee'))
        e.cover = cover as 0 | 1 | 2 | 3
        if (target) target.distance = 'engaged'
        else for (const x of this.alive()) if (x.distance === 'engaged') x.distance = 'near'
        if (free.length) {
          e.incoming = [{ enemies: free.map((x) => x.uid), attack: this.type(free[0]).attacks.find((t) => t.range === 'melee')!, opportunity: true }]
          this.say('Du lämnar en fiende inom armlängd. Den får en gratis attack.', 'You leave an enemy within arm\'s length. It gets a free attack.', 77)
          e.phase = 'react'
          return false
        }
        if (cover) this.say(`Du tar skydd: +${cover} när du undviker skott.`, `You take cover: +${cover} when dodging shots.`, 82)
        if (cover && a.coverShot && perk(s, 'coverFire')) { this.shoot(a.coverShot, { bonus: true }); return false }
        return false
      }
      case 'attack': {
        const e = this.e
        if (a.weapon && a.weapon !== s.active) this.perform({ type: 'draw', weapon: a.weapon })
        const gun = s.guns.find((g) => g.uid === s.active)
        const target = this.enemy(a.target)
        if (!this.fighting) {
          if (!gun) throw new RuleError('Smyg upp bakom målet eller börja striden på avstånd.', 'Sneak up behind the target or open fire from a distance.', 81)
          this.shoot(a.target, { hidden: true, arrow: a.arrow, barrels: a.barrels })
          return false
        }
        if (e.phase !== 'player') throw new RuleError('Svara på attacken först.', 'Answer the attack first.', 77)
        if (this.alive().some((x) => x.holding)) throw new RuleError('Du hålls fast. Slit dig loss först.', 'You are held. Break free first.', 90)
        const more = e.attack && e.attack.uid === s.active && e.attack.left > 0
        if (gun) {
          const stats = gunStats(gun)
          if (!more) { this.checkShot(gun, a); this.act(); e.attack = { uid: gun.uid, left: stats.rate, swing: 0 } }
          this.shoot(a.target, { arrow: a.arrow, barrels: a.barrels, suppress: a.suppress })
          e.attack!.left--
          e.attack!.swing++
          return false
        }
        if (target.distance !== 'engaged') throw new RuleError('Du måste vara inom armlängd. Gå i närkamp först.', 'You must be within arm\'s length. Engage first.', 79)
        if (!more) { this.act(); e.attack = { uid: s.active, left: Math.min(3, 1 + perk(s, 'fighter')), swing: 0 } }
        e.attack!.left--
        e.attack!.swing++
        this.ask('brutality', ['Närstridsattack', 'Melee attack'], { t: 'hit', target: target.uid, weapon: s.active }, { tags: target.injuredYou ? ['injurer'] : [], page: 77 })
        return false
      }
      case 'throw': {
        const target = this.enemy(a.target)
        if (a.item === 'bottle' || a.item === 'brick') {
          if (s.bottleBrick !== a.item) throw new RuleError('Du har inget sådant att kasta.', 'You have nothing like that to throw.', 71)
          // Throwing a bottle or brick is a free action, p. 71.
          if (this.fighting && this.e.phase !== 'player') throw new RuleError('Svara på attacken först.', 'Answer the attack first.', 77)
          s.bottleBrick = null
          if (s.encounter) this.e.brick = 0
        } else {
          if (s.throwables[a.item] < 1) throw new RuleError('Du har ingen sådan.', 'You have none of those.', 25)
          if (a.item === 'trapMine') throw new RuleError('Minan ska placeras, inte kastas.', 'The mine is placed, not thrown.', 76)
          this.act()
          s.throwables[a.item]--
        }
        this.ask('aiming', ['Kasta', 'Throw'], { t: 'throw', item: a.item, target: target.uid }, { page: 71 })
        return false
      }
      case 'escape': {
        const holder = this.alive().find((x) => x.holding)
        if (!holder) throw new RuleError('Ingen håller fast dig.', 'Nobody is holding you.', 90)
        this.act()
        this.ask('brutality', ['Slita dig loss', 'Break free'], { t: 'escape', dc: this.type(holder).grapple! }, { page: 90 })
        return false
      }
      case 'hide': {
        if (!this.fighting) throw new RuleError('Du är inte upptäckt.', 'You are not detected.', 81)
        this.act()
        this.ask('elusive', ['Bryt siktlinjen', 'Break line of sight'], { t: 'hide', step: 1, dc: Math.max(...this.alive().map((x) => this.type(x).sneak)) }, { tags: ['fleeing'], page: 81 })
        return false
      }
      case 'react': {
        const e = this.e
        const attack = e.incoming[0]
        if (e.phase !== 'react' || !attack) throw new RuleError('Ingen attackerar dig just nu.', 'Nobody is attacking you right now.', 77)
        const attackers = attack.enemies.map((id) => this.enemy(id))
        const types = attackers.map((x) => this.type(x))
        const tags = attackers.some((x) => x.injuredYou) ? ['injurer'] : []
        if (a.how === 'dodge') {
          const ranged = attack.attack.range === 'ranged'
          const dc = Math.max(...types.map((t) => t.dodge)) + attackers.length - 1
          this.ask('elusive', ['Undvik attacken', 'Dodge the attack'], { t: 'dodge', dc }, {
            tags: ['dodge', ...tags], page: attackers.length > 1 ? 77 : types[0].page, edge: ranged && attackers[0].suppressed ? 1 : 0,
            parts: ranged ? [{ label: ['Skydd', 'Cover'], value: e.cover }] : [],
          })
          return false
        }
        if (attackers.length > 1) throw new RuleError('Flera fiender på en gång måste undvikas.', 'Several enemies at once must be dodged.', 77)
        const dc = a.how === 'grapple' ? types[0].grapple : types[0].counter
        if (!dc || attack.attack.range !== 'melee') throw new RuleError(a.how === 'grapple' ? 'Den fienden går inte att hålla fast.' : 'Den attacken går inte att kontra.', a.how === 'grapple' ? 'That enemy cannot be grappled.' : 'That attack cannot be countered.', 77)
        if (a.how === 'counter' && s.guns.some((g) => g.uid === s.active)) throw new RuleError('Du behöver ett närstridsvapen i handen.', 'You need a melee weapon in hand.', 77)
        this.ask('brutality', a.how === 'grapple' ? ['Håll emot', 'Grapple'] : ['Kontra', 'Counter'], { t: a.how, dc }, { tags, page: 77 })
        return false
      }
      case 'shiv': {
        const e = this.e
        if (e.phase !== 'shiv') throw new RuleError('Det går inte nu.', 'That is not possible now.', 65)
        e.phase = 'react'
        const free = e.incoming[0].opportunity
        if (a.use) {
          const target = this.enemy(e.incoming[0].enemies[0])
          this.wearShiv()
          target.health = 0
          this.say(`Shiven stoppar ${target.name} innan den når dig.`, `The shiv stops the ${target.name} before it reaches you.`, 65)
          this.fall(target)
          this.settle()
        } else this.takeHit(false)
        if (free && this.s.encounter && !this.roll) e.phase = 'player'
        else this.nextAttack()
        return true
      }
      case 'endTurn':
        if (!this.fighting || this.e.phase !== 'player') throw new RuleError('Det är inte din tur.', 'It is not your turn.', 78)
        this.holdDamage()
        if (this.s.encounter) this.enemyTurn()
        return true

      case 'playGuitar':
        this.calm()
        if (!s.gear.includes('guitar')) throw new RuleError('Du har ingen gitarr.', 'You have no guitar.', 111)
        if (s.inspiration && !s.trauma) throw new RuleError('Du kan bara ha en inspirationspoäng åt gången.', 'You can only hold one inspiration point at a time.', 111)
        s.inspiration = true
        if (s.trauma) s.trauma--
        this.say('Musiken ger dig inspiration: +3 på ett slag.', 'The music gives you inspiration: +3 on one roll.', 111)
        return true
      case 'acceptOffer': {
        if (!s.offer) throw new RuleError('Det finns inget erbjudande.', 'There is no offer.')
        const { gives, costs } = s.offer
        for (const key of ['parts', 'pills', 'kits', 'medicine'] as const) if ((costs[key] ?? 0) > s[key]) throw new RuleError('Du har inte råd.', 'You cannot afford that.')
        for (const id of AMMO) if ((costs.ammo?.[id] ?? 0) > s.ammo[id]) throw new RuleError('Du har inte råd.', 'You cannot afford that.')
        for (const id of MATERIALS) if ((costs.materials?.[id] ?? 0) > s.materials[id]) throw new RuleError('Du har inte råd.', 'You cannot afford that.')
        this.move(costs, -1)
        this.move(gives, 1)
        s.offer = null
        if (packLines(s) > BACKPACK_LINES) this.room(0)
        this.say('Ni kommer överens.', 'You have a deal.', null)
        return true
      }
      case 'declineOffer':
        s.offer = null
        return false
    }
  }

  move(stuff: Stuff, sign: 1 | -1) {
    const s = this.s
    for (const key of ['parts', 'pills', 'kits', 'medicine'] as const) s[key] += sign * (stuff[key] ?? 0)
    for (const id of AMMO) s.ammo[id] += sign * (stuff.ammo?.[id] ?? 0)
    for (const id of MATERIALS) s.materials[id] += sign * (stuff.materials?.[id] ?? 0)
    if (sign < 0) { for (const name of stuff.items ?? []) { const at = s.pack.indexOf(name); if (at < 0) throw new RuleError(`Du har inte: ${name}.`, `You do not have: ${name}.`); s.pack.splice(at, 1) } return }
    s.pack.push(...(stuff.items ?? []))
    if (stuff.gun) addGun(s, stuff.gun)
    if (stuff.melee) addMelee(s, stuff.melee)
    if (stuff.gear && !s.gear.includes(stuff.gear)) s.gear.push(stuff.gear)
  }

  pay(what: 'parts' | 'pills', cost: number, page: number) {
    if (this.s[what] < cost) throw new RuleError(`Det kostar ${cost} ${what === 'parts' ? 'delar' : 'piller'}. Du har ${this.s[what]}.`, `That costs ${cost} ${what}. You have ${this.s[what]}.`, page)
    this.s[what] -= cost
  }
  needTool(level: number, page: number) {
    if (toolLevel(this.s) < level) throw new RuleError(`Det kräver verktygsnivå ${level}. Du har ${toolLevel(this.s)}.`, `That takes tool level ${level}. You have ${toolLevel(this.s)}.`, page)
  }
  canHold(id: string) {
    const gun = this.s.guns.find((g) => g.uid === id)
    if (gun && GUN.get(gun.id)!.size === 'long') {
      if (this.s.wounds.some((w) => WOUNDS[w].noLongGuns)) throw new RuleError('Du kan inte hålla ett långt vapen med bruten arm.', 'You cannot hold a long gun with a broken arm.', 84)
    }
  }
  wearShiv() {
    const s = this.s
    s.shivWear++
    if (s.shivWear >= (perk(s, 'shanks') ? 2 : 1)) { s.shivs--; s.shivWear = 0 }
  }
  /** An enemy that holds you hurts you again if you did not break free, p. 90. */
  holdDamage() {
    for (const x of this.alive().filter((y) => y.holding)) {
      if (this.s.dead || !this.s.encounter) return
      const type = this.type(x)
      const attack = type.attacks.find((t) => t.grab)!
      this.say(`${x.name} håller dig fortfarande fast.`, `${x.name} still holds you.`, type.page)
      this.hurt(rollSum(this.rng, attack.damage!), type, attack, false)
      x.stunned = true // It has used its attack for this round.
    }
  }

  checkShot(gun: { id: string; loaded: number; uid: string }, a: { arrow?: 'fire' | 'explosive'; suppress?: boolean; barrels?: boolean }) {
    this.canHold(gun.uid)
    const base = GUN.get(gun.id)!
    if (this.s.melee.some((m) => m.id === 'riot-shield' && m.uid === this.s.active) && base.size === 'long') throw new RuleError('Du kan inte använda långa vapen med sköld.', 'You cannot use long guns with a shield.', 64)
    if (a.arrow) {
      if (gun.id !== 'bow' || this.s.specialArrows[a.arrow] < 1) throw new RuleError('Du har ingen sådan pil.', 'You have no such arrow.', 47)
      return
    }
    const need = (base.perShot ?? 1) * (a.suppress ? 2 : 1) * (a.barrels ? 2 : 1)
    if (gun.loaded < need) throw new RuleError('Vapnet är tomt. Ladda om först.', 'The weapon is empty. Reload first.', base.page)
  }

  shoot(targetId: string, o: { hidden?: boolean; bonus?: boolean; arrow?: 'fire' | 'explosive'; barrels?: boolean; suppress?: boolean }) {
    const s = this.s
    const gun = s.guns.find((g) => g.uid === s.active)
    if (!gun) throw new RuleError('Du håller inget skjutvapen.', 'You are not holding a gun.')
    const target = this.enemy(targetId)
    const base = GUN.get(gun.id)!
    const stats = gunStats(gun)
    if (o.barrels && !stats.allBarrels) throw new RuleError('Det kräver uppgraderingen Dubbel avtryckare.', 'That takes the Double trigger upgrade.', base.page)
    if (o.suppress && !perk(s, 'suppressingFire')) throw new RuleError('Det kräver Suppressing Fire.', 'That takes Suppressing Fire.', 34)
    this.checkShot(gun, o)
    if (o.arrow) s.specialArrows[o.arrow]--
    else gun.loaded -= (base.perShot ?? 1) * (o.suppress ? 2 : 1) * (o.barrels ? 2 : 1)
    const silent = base.silent || gun.silencer > 0
    if (gun.silencer > 0) gun.silencer--
    if (o.suppress) target.suppressed = true
    this.ask('aiming', [`Skjut med ${base.name}`, `Fire the ${base.name}`], { t: 'hit', target: target.uid, weapon: gun.uid, barrels: o.barrels, arrow: o.arrow, hidden: o.hidden && silent, bonus: o.bonus }, {
      parts: [{ label: ['Riktmedel', 'Sights'], value: stats.aim ?? 0 }], tags: target.injuredYou ? ['injurer'] : [], edge: o.bonus ? -1 : 0, page: base.page,
    })
    if (o.hidden && !silent) this.roll!.purpose = { ...this.roll!.purpose, hidden: false } as Purpose
  }

  sneakPast(target: CombatEnemy | null) {
    if (target) { target.behind = true; return this.say(`Du är bakom ${target.name}.`, `You are behind the ${target.name}.`, 81) }
    this.leave()
    this.say('Du tar dig förbi utan att märkas.', 'You get past without being noticed.', 81)
  }
  spotted() {
    const e = this.e
    if (e.awareness === 'alert' || this.alive().some((x) => this.type(x).infected)) return this.detect(false)
    e.awareness = 'alert'
    this.say('De anar att någon är här och börjar leta.', 'They sense that someone is here and start to search.', 81)
  }

  // ── Results ──────────────────────────────────────────────
  resolve(roll: Roll, total: number, crit: 'success' | 'failure' | null, choice: 'double' | 'max' | undefined, naturals: number[], calc: string): boolean {
    const s = this.s
    const p = roll.purpose
    const passes = (dc: number) => crit !== 'failure' && (crit === 'success' || total >= dc)
    const verdict = (ok: boolean, page = roll.page) => {
      this.say(crit === 'success' ? 'Naturligt högsta värde: automatiskt lyckat.' : crit === 'failure' ? 'Naturlig etta: automatiskt misslyckat.' : ok ? 'Slaget lyckas.' : 'Slaget misslyckas.',
        crit === 'success' ? 'Natural maximum: automatic success.' : crit === 'failure' ? 'Natural one: automatic failure.' : ok ? 'The roll succeeds.' : 'The roll fails.', crit ? 83 : page, calc)
      return ok
    }
    switch (p.t) {
      case 'check': {
        const ok = verdict(passes(p.dc))
        if (!ok && p.skill === 'maintenance' && crit === 'failure') this.say('Föremålet går sönder och kan inte lagas.', 'The object breaks and cannot be repaired.', 83)
        return ok
      }
      case 'attempts': {
        const count = crit === 'success' ? 5 : total >= 10 ? 3 : total >= 7 ? 2 : total >= 4 ? 1 : 0
        s.zone!.attempts = count
        this.say(`Området kan genomsökas ${count} gånger.`, `The area can be searched ${count} times.`, 104, calc)
        return count > 0
      }
      case 'scavenge': {
        const zone = s.zone!
        if (zone.attempts != null) zone.attempts--
        const ok = verdict(passes((this.on('grounded') ? GROUNDED_SCAVENGE_DC : SCAVENGE_DC)[zone.loot]), this.on('grounded') ? 36 : 104)
        if (ok) for (let i = 0; i < (crit === 'success' ? 2 : 1); i++) {
          const table = LOOT[zone.theme]
          const d = this.rng(table.length)
          this.find(table[d - 1], zone.theme === 'general' ? 106 : 107)
        }
        return ok
      }
      case 'throwable': {
        const ok = verdict(passes(5))
        if (ok) s.bottleBrick = p.want
        return ok
      }
      case 'kit': {
        s.kits--
        if (crit === 'failure') { this.say('Förbandet hjälper inte.', 'The treatment does not help.', 83, calc); return false }
        const base = [10, 20, 35, 50][perk(s, 'medic')]
        const healed = (base + total) * (crit === 'success' ? 2 : 1)
        this.sum = { parts: [{ label: ['Förband', 'First aid'], value: base }], total: healed, ...(crit === 'success' && { math: `(${total} + ${base}) × 2 = ${healed}` }) }
        const before = s.health
        s.health = Math.min(maxHealth(s), s.health + healed)
        const cured = s.wounds.filter((w) => WOUNDS[w].cure.kit)
        s.wounds = s.wounds.filter((w) => !cured.includes(w))
        this.say(`Du får tillbaka ${s.health - before} hälsa.`, `You regain ${s.health - before} health.`, 110, `${base} + (${calc})${crit === 'success' ? ' × 2' : ''} = ${healed}`)
        return true
      }
      case 'bullet': {
        const ok = verdict(passes(12), 84)
        s.wounds = s.wounds.filter((w) => w !== 'penetrating')
        if (!ok) { s.wounds.push('infectedWound'); this.say('Såret infekteras och kräver medicin.', 'The wound becomes infected and needs medicine.', 84) }
        return ok
      }
      case 'endure':
        s.health = Math.min(maxHealth(s), s.health + total)
        this.say(`Du får tillbaka ${total} hälsa.`, `You regain ${total} health.`, 33, calc)
        return true
      case 'boost': {
        const both = total + p.ally
        const ok = both >= p.dc
        this.sum = { parts: [{ label: ['Partner', 'Partner'], value: p.ally }], total: both }
        this.say(ok ? 'Tillsammans når ni upp.' : 'Ni når inte upp.', ok ? 'Together you reach it.' : 'You do not reach it.', 80, `${calc}, partner ${p.ally}: ${both}`)
        return ok
      }

      case 'sneak': {
        const ok = verdict(passes(p.dc), 81)
        if (ok) {
          if (crit === 'success' && s.zone) s.zone.sneakGranted = true
          this.sneakPast(p.target ? this.enemy(p.target) : null)
        } else if (crit === 'failure') this.detect(false)
        else this.spotted()
        return ok
      }
      case 'stealthKill': {
        const target = this.enemy(p.target)
        const ok = verdict(passes(this.type(target).hit), 81)
        if (ok) { target.health = 0; this.fall(target); this.settle() } else this.detect(false)
        return ok
      }
      case 'distract': {
        const ok = verdict(passes(p.dc), 71)
        this.e.distracted = ok
        if (ok) this.say('De går mot ljudet. Du har fördel när du smyger förbi.', 'They walk toward the sound. You have advantage when sneaking past.', 71)
        return ok
      }
      case 'listen': {
        const ok = verdict(passes(10), 88)
        this.detect(ok)
        return ok
      }
      case 'hide': {
        const ok = verdict(passes(p.dc), 81)
        if (!ok) { this.enemyTurn(); return false }
        if (p.step === 1) {
          this.ask('elusive', ['Smyg undan medan de letar', 'Slip away while they search'], { ...p, step: 2 }, { tags: ['stealth', 'fleeing'], page: 81 })
          return true
        }
        Object.assign(this.e, { awareness: 'alert', phase: 'player', incoming: [], attack: null, cover: 0 })
        for (const x of this.alive()) { x.distance = 'near'; x.holding = false; x.behind = false }
        this.say('Du är utom synhåll. De letar fortfarande.', 'You are out of sight. They are still searching.', 81)
        return true
      }

      case 'hit': return this.hit(p, passes, verdict, total, crit)
      case 'damage': {
        const target = this.enemy(p.target)
        const dice = choice === 'max' ? roll.dice : naturals
        const plain = sum(dice) + sum(dice.slice(0, p.doubled))
        const times = p.times * (p.crit && choice !== 'max' ? 2 : 1)
        const damage = (plain + p.flat) * times
        const gun = s.guns.find((g) => g.uid === p.weapon)
        const melee = s.melee.find((m) => m.uid === p.weapon)
        const math = `${dice.join(' + ')}${p.doubled ? ` (+ ${sum(dice.slice(0, p.doubled))})` : ''}${p.flat ? ` + ${p.flat}` : ''}${times !== 1 ? ` × ${String(times).replace('.', ',')}` : ''} = ${Math.floor(damage)}`
        this.sum = { parts: p.flat ? [{ label: ['Bonus', 'Bonus'], value: p.flat }] : [], total: Math.floor(damage), ...((p.doubled || times !== 1) && { math }) }
        const page = gun ? GUN.get(gun.id)!.page : melee ? MELEE_BY_ID.get(melee.id)!.page : 56
        if (gun?.id === 'flamethrower') target.ignited = gunStats(gun).ignite
        this.strike(target, Math.floor(damage), gun ? gunStats(gun).ap : melee ? MELEE_BY_ID.get(melee.id)!.ap : null, math, page)
        if (gun?.id === 'bow' && !p.arrow) {
          const recover = gunStats(gun).recoverArrow
          if ((recover === 'aim10' && p.total10) || (recover && target.health === 0)) { s.ammo.arrow++; this.say('Du kan ta tillbaka pilen.', 'You can recover the arrow.', 47) }
        }
        if (target.health === 0 && !gun && this.s.encounter && this.fighting && perk(s, 'momentum') && this.alive().length > 0) {
          if (this.e.attack) this.e.attack.left++
          this.say('Momentum: du får en extra attack.', 'Momentum: you get an extra attack.', 34)
        }
        if (!this.fighting) this.afterSilentShot(target, !!p.hidden)
        if (this.e.phase === 'react') { this.settle(); if (this.s.encounter) this.nextAttack() }
        this.settle()
        return true
      }
      case 'throw': {
        const target = this.enemy(p.target)
        const ok = verdict(passes(this.type(target).hit), 71)
        if (crit === 'failure') this.selfHarm(p.item)
        if (ok && (p.item === 'bottle' || p.item === 'brick')) {
          target.stunned = true
          this.say(`${target.name} är omtöcknad.`, `${target.name} is stunned.`, 71)
        } else if (ok) {
          const item = p.item as ThrowableId
          const reach = item === 'molotov' && !s.molotov.spread ? 0 : this.e.cluster
          const targets = [target, ...this.alive().filter((x) => x !== target).slice(0, reach)]
          if (item === 'smoke') {
            for (const x of targets) x.stunned = true
            this.say('Röken gör dem omtöcknade en runda.', 'The smoke stuns them for a round.', 74)
          } else {
            const damage = item === 'molotov' ? ['5d6', '6d6', '8d6'][s.molotov.burn] : THROWABLE_DAMAGE[item]!
            this.askDice(['Skada', 'Damage'], parseDice(damage), { molotov: 72, nailBomb: 73, pipeBomb: 75, smoke: 74, trapMine: 76 }[item], { t: 'blastDamage', item, targets: targets.map((x) => x.uid), crit: crit === 'success' }, { critChoice: crit === 'success' })
            return true
          }
        }
        if (this.s.encounter && !this.fighting) this.detect(true)
        this.settle()
        return ok
      }
      case 'blastDamage': {
        const dice = choice === 'max' ? roll.dice : naturals
        // What each target takes can differ. The player sees the dice, and the double of a critical throw.
        if (p.crit && choice !== 'max') this.sum = { parts: [], total: sum(dice) * 2, math: `(${dice.join(' + ')}) × 2 = ${sum(dice) * 2}` }
        for (const id of p.targets) {
          const target = this.e.enemies.find((x) => x.uid === id && x.health > 0)
          if (!target) continue
          const times = (p.crit && choice !== 'max' ? 2 : 1) * (p.item === 'molotov' && this.type(target).infected ? 2 : 1)
          this.strike(target, sum(dice) * times, 0, `${dice.join(' + ')}${times > 1 ? ` × ${times}` : ''} = ${sum(dice) * times}`, roll.page, false)
        }
        if (this.alive().length > 0 && !this.fighting) this.detect(true)
        this.settle()
        return true
      }

      case 'dodge': case 'grapple': case 'counter': {
        const attack = this.e.incoming[0]
        const ok = verdict(passes(p.dc), 77)
        if (ok) {
          this.e.incoming.shift()
          if (crit === 'success' && p.t !== 'counter') { this.e.used.push('freeAction'); this.say('Du får en extra handling.', 'You get a free action.', 83) }
          if (p.t === 'counter') {
            this.e.phase = attack.opportunity ? 'player' : 'react'
            this.meleeDamage(this.enemy(attack.enemies[0]), crit === 'success', 1)
            return true
          }
        } else {
          const single = attack.enemies.length === 1 ? this.type(this.enemy(attack.enemies[0])) : null
          if (p.t === 'dodge' && s.shivs > 0 && single?.infected && !['bloater', 'rat-king'].includes(single.id)) {
            this.e.phase = 'shiv'
            this.say('Din shiv kan stoppa attacken.', 'Your shiv can stop the attack.', 65)
            return false
          }
          this.takeHit(crit === 'failure')
        }
        if (attack.opportunity && this.s.encounter && !this.roll) this.e.phase = 'player'
        else this.nextAttack()
        return ok
      }
      case 'escape': {
        const ok = verdict(passes(p.dc), 90)
        if (ok) for (const x of this.alive()) x.holding = false
        return ok
      }
      case 'deathBlast': {
        const ok = verdict(passes(p.dc), 90)
        if (!ok) this.hurt(rollSum(this.rng, p.damage), ENEMY.get('shambler')!, null, crit === 'failure')
        this.settle()
        if (this.s.encounter && this.e.phase === 'react') this.nextAttack()
        return ok
      }
    }
  }

  hit(p: Extract<Purpose, { t: 'hit' }>, passes: (dc: number) => boolean, verdict: (ok: boolean, page?: number) => boolean, total: number, crit: 'success' | 'failure' | null): boolean {
    const s = this.s
    const target = this.enemy(p.target)
    const type = this.type(target)
    const gun = s.guns.find((g) => g.uid === p.weapon)
    const ok = verdict(passes(type.hit))
    const fumble = !ok && (crit === 'failure' || (this.on('trauma') && s.trauma === 2))
    if (!ok) {
      if (fumble && gun) this.selfHarm(gun.id)
      if (fumble && !gun) this.breakMelee(p.weapon)
      // A missed swing does not wear the weapon. The book counts attacks that strike.
      if (!this.fighting && this.s.encounter) this.detect(true)
      return false
    }
    if (!gun) {
      this.meleeDamage(target, crit === 'success', this.e.attack?.swing ?? 1)
      return true
    }
    const base = GUN.get(gun.id)!
    const stats = gunStats(gun)
    const dice = parseDice(stats.damage)
    if (p.arrow) dice.push(...(p.arrow === 'fire' ? [6, 6] : [8, 8]))
    let times = 1
    if (base.close && !stats.anyRange && target.distance !== 'engaged') times *= 0.5
    if (p.barrels) times *= 2
    if (base.fire && type.infected) times *= 2
    if (p.hidden) times *= 2
    this.askDice(['Skada', 'Damage'], dice, base.page, {
      t: 'damage', target: target.uid, weapon: gun.uid, crit: crit === 'success', times, doubled: stats.doubleDamage ? parseDice(stats.damage).length : 0,
      flat: this.kick('aiming'), arrow: p.arrow, hidden: p.hidden, total10: total >= 10,
    }, { critChoice: crit === 'success' })
    return true
  }

  kick(skill: SkillId) { return skillValue(this.s, skill).modifier * perk(this.s, 'extraKick') }

  meleeDamage(target: CombatEnemy, crit: boolean, swing: number) {
    const s = this.s
    const held = s.melee.find((m) => m.uid === s.active)
    const base = MELEE_BY_ID.get(held?.id ?? 'unarmed')!
    if (held?.id === 'golf-club' && crit) {
      this.breakMelee(held.uid)
      target.health = 0
      this.say('Golfklubban dödar målet direkt.', 'The golf club kills the target at once.', 63)
      this.fall(target)
      this.settle()
      return
    }
    const dice = held ? parseDice(base.damage) : [[6, 8, 10, 12][perk(s, 'bloodyKnuckles')]]
    if (held?.bladed) dice.push(6)
    if (!held && s.brassKnuckles) dice.push(4)
    if (!held && s.bottleBrick) {
      dice.push(4)
      this.e.brick++
      if (s.bottleBrick === 'bottle' || this.e.brick >= 3) { s.bottleBrick = null; this.e.brick = 0 }
    }
    let times = 1
    if (target.stunned) { times *= 2; target.stunned = false }
    if (s.trauma === 3) times *= 2
    if (swing === 3 && perk(s, 'fighter') >= 3) times *= 2
    const flat = this.kick('brutality')
    const weapon = held?.uid ?? 'unarmed'
    if (held && held.durability != null && held.id !== 'riot-shield') held.durability--
    this.askDice(['Skada', 'Damage'], dice, base.page, { t: 'damage', target: target.uid, weapon, crit, times, flat, doubled: 0 }, { critChoice: crit })
    // Worn out, but this last strike still counts.
    if (held?.durability === 0) this.e.used.push(`worn:${weapon}`)
  }

  afterSilentShot(target: CombatEnemy, hidden: boolean) {
    if (this.alive().length === 0) return
    if (hidden && target.health === 0) return this.say('Ingen märkte skottet.', 'Nobody noticed the shot.', 81)
    this.detect(true)
  }

  selfHarm(id: string) {
    // "Hazardous accuracy harms either the player or an ally", p. 83. Alone, it is the player.
    const damage = GUN.has(id) ? parseDice(GUN.get(id)!.damage)[0] : id === 'bottle' || id === 'brick' ? 4 : 6
    const lost = this.rng(damage)
    this.say(`Skottet går fel och du skadas själv: ${lost}.`, `It goes wrong and you hurt yourself: ${lost}.`, 83, `T${damage} = ${lost}`, sideRoll(['Skada på dig själv', 'Damage to yourself'], [[damage, lost]]))
    this.loseHealth(lost, null)
  }
}

export function spawn(state: Survivor, id: string, number: number, distance: 'near' | 'far' | 'engaged', rng: Rng): CombatEnemy {
  const type = ENEMY.get(id)
  if (!type) throw new RuleError('Okänd motståndare.', 'Unknown opponent.')
  const [low, high] = type.health
  const health = low + rng(high - low + 1) - 1
  return { uid: uid(state), type: id, name: number > 1 ? `${type.name} ${number}` : type.name, health, maxHealth: health, distance, breached: 0, taken: 0 }
}

const finish = (turn: Turn, narrate: boolean, outcome?: Step['outcome']): Step => {
  const e = turn.s.encounter
  if (e && !turn.roll) {
    for (const mark of e.used.filter((x) => x.startsWith('worn:'))) { turn.breakMelee(mark.slice(5)) }
    e.used = e.used.filter((x) => !x.startsWith('worn:'))
  }
  if (!e) turn.s.melee = turn.s.melee.filter((m) => m.durability !== 0)
  if (turn.s.active !== 'unarmed' && ![...turn.s.guns, ...turn.s.melee].some((x) => x.uid === turn.s.active)) turn.s.active = 'unarmed'
  return { state: turn.s, roll: turn.roll, facts: turn.facts, narrate: narrate && !turn.roll, ...(outcome && { outcome }) }
}

/** A clear choice by the player. Throws RuleError when the rules say no. */
export function perform(state: Survivor, action: Action, rules: string[], rng: Rng = randomDie): Step {
  const turn = new Turn(state, rules, rng)
  return finish(turn, turn.perform(action))
}

/** Rolls the dice for the player. */
export const rollFor = (roll: Roll, rng: Rng = randomDie): number[] => roll.dice.map(rng)

export function resolveRoll(state: Survivor, saved: Roll, input: RollInput, rules: string[], rng: Rng = randomDie): Step {
  const roll = structuredClone(saved)
  const turn = new Turn(state, rules, rng)
  const s = turn.s

  if (input.decision && input.decision !== 'keep') {
    if (!roll.rolled || !rerollOptions(s, roll).includes(input.decision)) throw new RuleError('Du kan inte slå om nu.', 'You cannot reroll now.', 33)
    if (input.decision === 'resilience') s.rerolls = { day: s.day, used: (s.rerolls.day === s.day ? s.rerolls.used : 0) + 1 }
    else { s.encounter!.used.push(input.decision); roll.previous = roll.rolled }
    delete roll.rolled
    turn.roll = roll
    return finish(turn, false)
  }

  const naturals = roll.rolled ?? input.naturals ?? (roll.critChoice && input.choice === 'max' ? roll.dice : null)
  if (!naturals) throw new RuleError('Ange tärningarnas värden.', 'Enter the dice values.')
  if (naturals.length !== roll.dice.length || naturals.some((n, i) => !Number.isInteger(n) || n < 1 || n > roll.dice[i])) {
    throw new RuleError(`Värdena måste passa ${roll.dice.map((d) => `T${d}`).join(', ')}.`, `The values must fit ${roll.dice.map((d) => `d${d}`).join(', ')}.`)
  }
  if (roll.critChoice && !input.choice) throw new RuleError('Välj dubbel skada eller högsta skada.', 'Choose double damage or maximum damage.', 83)
  if (input.inspiration) {
    if (!roll.inspire || !s.inspiration) throw new RuleError('Du har ingen inspiration att använda.', 'You have no inspiration to use.', 111)
    s.inspiration = false
    roll.bonus.push({ label: ['Inspiration', 'Inspiration'], value: 3 })
  }

  const read = (n: number[]) => {
    const pair = roll.keep !== 'sum'
    const main = pair ? Math[roll.keep === 'high' ? 'max' : 'min'](n[0], n[1]) : n[0]
    return { main, extra: roll.skill || pair ? n.slice(pair ? 2 : 1) : n.slice(1) }
  }
  let used = naturals
  if (roll.previous && read(roll.previous).main > read(naturals).main) used = roll.previous
  const { main, extra } = read(used)
  const bonus = sum(roll.bonus.map((b) => b.value))
  const total = main + sum(extra) + bonus
  const isCheck = roll.skill != null || roll.purpose.t === 'attempts'
  const crit = isCheck ? (main === roll.dice[0] ? 'success' : main === 1 ? 'failure' : null) : null
  const calc = `${roll.keep === 'sum' ? main : `${roll.keep === 'high' ? 'max' : 'min'}(${used[0]}, ${used[1]})`}${extra.map((x) => ` + ${x}`).join('')}${roll.bonus.map((b) => signed(b.value)).join('')} = ${total}`

  // The player sees every die that was compared, and which one the rules chose.
  const thrown = !roll.rolled && !input.own && !(roll.critChoice && input.choice === 'max')
  const castOf = (success: boolean | null, more: Turn['sum']): { cast?: Throw } => {
    if (!thrown) return {}
    const pair = roll.keep !== 'sum'
    const shown = (values: number[], chosen: boolean, earlier: boolean) => {
      const at = pair && values[1] === read(values).main && values[0] !== values[1] ? 1 : 0
      return values.map((value, i) => ({ sides: roll.dice[i], value, counts: chosen && (!pair || i > 1 || i === at), ...(earlier && { earlier }) }))
    }
    return { cast: {
      title: roll.title, dice: [...shown(naturals, used === naturals, false), ...(roll.previous ? shown(roll.previous, used !== naturals, true) : [])],
      bonus: [...roll.bonus, ...more.parts], total: more.total ?? total, ...(more.math && { math: more.math }), success, crit,
    } }
  }

  // Offer a reroll before a failure counts.
  if (!input.decision && roll.skill && crit !== 'success') {
    const trial = new Turn(s, rules, () => 1)
    const ok = trial.resolve(roll, total, crit, input.choice, naturals, calc)
    const options = ok ? [] : rerollOptions(s, roll)
    if (options.length > 0) {
      roll.rolled = used
      return { state: s, roll, facts: [{ text: ['Slaget misslyckas. Du kan slå om.', 'The roll fails. You may reroll.'], page: 33, calc }], rerolls: options, narrate: false, outcome: { natural: main, naturals: used, total, success: false, crit, ...castOf(false, { parts: [] }) } }
    }
  }
  const success = turn.resolve(roll, total, crit, input.choice, naturals, calc)
  return finish(turn, true, { natural: isCheck ? main : null, naturals: used, total, success: isCheck ? success : null, crit, ...castOf(isCheck ? success : null, turn.sum) })
}

export function rerollOptions(s: Survivor, roll: Roll): ('resilience' | 'fury' | 'precision')[] {
  const list: ('resilience' | 'fury' | 'precision')[] = []
  const used = s.rerolls.day === s.day ? s.rerolls.used : 0
  if (used < perk(s, 'resilience')) list.push('resilience')
  if (s.encounter && !roll.previous && roll.keep === 'sum') {
    if (roll.skill === 'brutality' && perk(s, 'fury') && !s.encounter.used.includes('fury')) list.push('fury')
    if (roll.skill === 'aiming' && perk(s, 'precision') && !s.encounter.used.includes('precision')) list.push('precision')
  }
  return list
}

// ── What the game master may decide ────────────────────────
// The model suggests. These functions check and store the decision before any
// dice are rolled. Nothing here can change health, ammunition or equipment.

export interface GmCheck { skill: SkillId; difficulty: Difficulty; reason: string; edge?: number; stealth?: boolean; fleeing?: boolean }
/** The book leaves the difficulty to the game master. The scale is the one on p. 104. */
export function gmCheck(state: Survivor, check: GmCheck, rules: string[]): Step {
  const turn = new Turn(state, rules, randomDie)
  const tags = [...(check.stealth ? ['stealth'] : []), ...(check.fleeing ? ['fleeing'] : [])]
  turn.ask(check.skill, SKILL_NAMES[check.skill], { t: 'check', skill: check.skill, dc: SCAVENGE_DC[check.difficulty], reason: check.reason }, { tags, edge: check.edge })
  return finish(turn, false)
}

export function gmBoost(state: Survivor, input: { difficulty: Difficulty; lift: boolean; ally: boolean; partner?: number }, rules: string[], rng: Rng = randomDie): Step {
  if (!input.ally && !rules.includes('soloHelper')) throw new RuleError('Att lyfta någon kräver två. Du behöver sällskap, eller husregeln Hjälpande hand.', 'Boosting takes two. You need company, or the house rule Helping hand.', 80)
  const turn = new Turn(state, rules, rng)
  turn.ask(input.lift ? 'brutality' : 'elusive', input.lift ? ['Lyft din partner', 'Boost your partner'] : ['Hoppa från händerna', 'Jump from the boost'], { t: 'boost', dc: BOOST_DC[input.difficulty], ally: input.partner ?? rng(10) }, { page: 80 })
  return finish(turn, false)
}

/** Entering a new place. The difficulty is fixed from now on. */
export function gmZone(state: Survivor, zone: Pick<Zone, 'name' | 'loot' | 'theme' | 'dark' | 'spores' | 'safe'> & { attempts: number | null }, rules: string[]): Survivor {
  if (state.zone?.name === zone.name) return state
  return { ...structuredClone(state), zone: { ...zone, attempts: rules.includes('lootAttempts') ? null : Math.max(0, Math.min(5, zone.attempts ?? 1)), sneakGranted: false } }
}

export interface GmEncounter { enemies: { type: string; count: number }[]; awareness: Encounter['awareness']; distance: 'near' | 'far'; initiator: 'player' | 'enemy'; cover: 0 | 1 | 2 | 3; cluster: number }
export function gmEncounter(state: Survivor, input: GmEncounter, rules: string[], rng: Rng = randomDie): Step {
  if (state.encounter) throw new RuleError('En konfrontation pågår redan.', 'An encounter is already in progress.')
  const turn = new Turn(state, rules, rng)
  const s = turn.s
  const enemies = input.enemies.flatMap(({ type, count }) => Array.from({ length: Math.max(1, Math.min(6, count)) }, (_, i) => spawn(s, type, i + 1, input.distance, rng))).slice(0, 8)
  if (enemies.length === 0) throw new RuleError('Ingen motståndare angavs.', 'No opponent was given.')
  s.encounter = {
    id: uid(s), awareness: rules.includes('groundedClickers') && input.awareness === 'undetected' && enemies.some((x) => x.type === 'clicker') ? 'alert' : input.awareness,
    round: 0, phase: 'player', enemies, coverAvailable: input.cover, cover: 0, cluster: Math.max(0, Math.min(3, input.cluster)), incoming: [], moved: false, actions: 1, attack: null, used: [], traps: [], distracted: false, brick: 0,
  }
  if (input.awareness === 'detected') {
    // Stalkers lunge from the dark. A DC 10 Instinct roll finds them first, p. 88.
    if (input.initiator === 'enemy' && enemies.some((x) => x.type === 'stalker')) turn.ask('instinct', ['Hör varifrån ljudet kommer', 'Place the sound'], { t: 'listen' }, { page: 88 })
    else turn.detect(input.initiator === 'player')
  }
  return finish(turn, true)
}

export function gmOffer(state: Survivor, offer: Offer): Survivor {
  if (state.encounter) return state
  return { ...structuredClone(state), offer }
}

/** Something the survivor picked up in the story. */
export function gmFound(state: Survivor, item: string, count: number, rules: string[]): Step {
  const turn = new Turn(state, rules, randomDie)
  turn.collect(item, count)
  return finish(turn, false)
}

/** Story events with fixed consequences. */
export function gmEvent(state: Survivor, event: 'trauma' | 'shelter', rules: string[]): Step {
  const turn = new Turn(state, rules, randomDie)
  if (event === 'trauma' && turn.on('trauma')) turn.shake()
  if (event === 'shelter' && turn.s.trauma && turn.s.zone?.safe) { turn.s.trauma--; turn.say('Vilan i skyddet lättar på traumat.', 'Rest in the shelter eases the trauma.', 35) }
  return finish(turn, false)
}

/** Once for every told turn, and once per round in a fight: spores and the calendar. */
export function passTurn(state: Survivor, day: number): { state: Survivor; facts: Fact[] } {
  const turn = new Turn(state, [], randomDie)
  const s = turn.s
  s.day = Math.max(s.day, day)
  const fight = s.encounter?.awareness === 'detected' ? s.encounter : null
  if (fight && fight.breathed === fight.round) return { state: s, facts: turn.facts }
  if (fight) fight.breathed = fight.round
  if (s.zone?.spores && !s.worn.includes('gasMask') && !s.immune) {
    s.sporeTurns++
    if (s.sporeTurns > 3 && !s.infection) {
      s.infection = { tier: 1, place: ['lungorna', 'lungs'], day: s.day }
      turn.say('Du har andats sporer för länge. Du är infekterad.', 'You have breathed spores for too long. You are infected.', 111)
    } else if (!s.infection) turn.say(`Du andas in sporer utan gasmask (${s.sporeTurns} av 3).`, `You breathe spores without a gas mask (${s.sporeTurns} of 3).`, 111)
  } else s.sporeTurns = 0
  return { state: s, facts: turn.facts }
}

export const isTheme = (value: unknown): value is LootTheme => typeof value === 'string' && value in LOOT
export const isAmmo = (value: unknown): value is AmmoId => (AMMO as readonly unknown[]).includes(value)
export { meleeDurability }
