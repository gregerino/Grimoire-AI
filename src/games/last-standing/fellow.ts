// Companions in Last Standing. The book gives rules for survivors and enemies,
// and a companion follows the same ones with their own skills, health and gear.
// What the book leaves open for solo play is marked "solo rule" below.
//
// Pure functions: a scene in, a new scene and what happened out. Everything in
// `facts` may be read by the player. A bite goes to `secrets` and nowhere else.
import { RuleError } from '../rule-error'
import type { PartyFact } from '../party/types'
import { sideRoll, type Throw } from '../dice'
import type { Bilingual } from '../types'
import {
  AMMO, BACKPACK_LINES, BITE_ON, BITE_PLACES, BOOST_DC, ENEMY, GROUNDED_SCAVENGE_DC, GUN, LOOT, MATERIAL_NAMES, MAX_THROWABLES, MELEE_BY_ID, SCAVENGE_DC, SKILL_NAMES, SKILL_PAGES, SKILLS, THROWABLE_NAMES, WOUNDS,
  type Difficulty, type EnemyAttack, type EnemyType, type SkillId,
} from './data'
import { parseDice, rollSum, signed, sum, Turn, type Rng, type Roll } from './engine'
import {
  createSurvivor, freeSlot, gunStats, maxHealth, packLines, perk, situational, skillValue, uid, type BonusPart, type CreationInput, type SkillValue, type Survivor,
} from './state'
import { knownThing } from './things'

export interface Fellow {
  name: string
  skills: Record<SkillId, SkillValue>
  maxHealth: number
  /** Wounds, weapons and bag, in the same form as the player's. Never holds a bite. */
  body: Survivor
  /** Knocked out until the fight is over. */
  out: boolean
  cover: 0 | 1 | 2 | 3
  /** The enemy within arm's length. */
  close: string | null
  /** What this round has cost. */
  spent: { encounter: string; round: number; move: boolean; action: boolean } | null
  /** Extra actions earned by a perfect dodge, p. 83. */
  free: number
  /** The group of enemies already sneaked past. */
  sneaked: string | null
}
/** Known to the server only. */
export interface Secret { bite?: { place: Bilingual; tier: 1 | 2 | 3; due: number }; immune?: boolean }

export interface Scene {
  player: Survivor
  /** A roll the player must make because of what a companion did. */
  roll: Roll | null
  /** Only those who are here. Nobody else can be reached. */
  fellows: Record<string, Fellow>
  secrets: Record<string, Secret>
  rules: string[]
  /** Story time in minutes. */
  now: number
}
export interface Happening {
  kind: string; actor: string | null; target: string | null
  title: Bilingual; facts: PartyFact[]; success: boolean | null
  /** Only for the server. */
  secret?: Record<string, unknown>
}
export interface Outcome { scene: Scene; events: Happening[] }

/** 'player' or a person's id. */
export type Who = string
export type FellowAction =
  | { type: 'attack'; target: string; weapon?: string } | { type: 'reload'; weapon?: string } | { type: 'move'; to: 'cover' | 'away' | 'engage'; target?: string }
  | { type: 'treat'; target: Who; kit?: 'own' | 'theirs' } | { type: 'medicine'; target: Who } | { type: 'check'; skill: SkillId; difficulty: Difficulty; reason: string }
  | { type: 'search' } | { type: 'sneak' } | { type: 'give'; target: Who; item: string; count?: number } | { type: 'examine'; target: Who }

// ── Making a profile ───────────────────────────────────────
export interface FellowInput {
  name: string; creation: CreationInput
  /** What the game master already knows about the person. Everything else comes from the creation choices. */
  known?: { health?: number; maxHealth?: number; skills?: Partial<Record<SkillId, Partial<SkillValue>>>; gear?: { item: string; count?: number; loaded?: number }[] }
}
/** Done once per person. Joining gives nothing: only what the game master has shown them carry. */
export function createFellow(input: FellowInput, rules: string[]): Fellow {
  const body = createSurvivor({ ...input.creation, tier: 'novice' }, rules)
  Object.assign(body, { guns: [], melee: [], gear: [], worn: [], pills: 0, parts: 0, active: 'unarmed' })
  const { known } = input
  const skills = Object.fromEntries(SKILLS.map((id) => [id, { ...skillValue(body, id), ...known?.skills?.[id] }])) as Record<SkillId, SkillValue>
  const max = known?.maxHealth ?? maxHealth(body)
  body.health = Math.max(0, Math.min(max, known?.health ?? max))
  const turn = new Turn(body, rules, () => 1)
  for (const { item, count, loaded } of known?.gear ?? []) {
    try { turn.collect(item, count) } catch (err) { if (!(err instanceof RuleError)) throw err; continue }
    const gun = turn.s.guns.at(-1)
    if (gun && knownThing(item)?.kind === 'gun') {
      gun.loaded = Math.max(0, Math.min(gunStats(gun).capacity, loaded ?? 0))
      if (gun.slot !== 'pack' && turn.s.active === 'unarmed') turn.s.active = gun.uid
    }
    const light = knownThing(item)
    if (light?.kind === 'gear' && light.id === 'flashlight') turn.s.worn.push('flashlight')
  }
  if (turn.s.active === 'unarmed') turn.s.active = turn.s.melee.find((m) => m.slot !== 'pack')?.uid ?? 'unarmed'
  return { name: input.name, skills, maxHealth: max, body: turn.s, out: false, cover: 0, close: null, spent: null, free: 0, sneaked: null }
}

export const able = (f: Fellow) => !f.body.dead && f.body.health > 0 && !f.out
const genitive = (name: string): Bilingual => [/[sxz]$/i.test(name) ? name : `${name}s`, `${name}'s`]

// ── One thing at a time ────────────────────────────────────
class Play {
  sc: Scene
  rng: Rng
  events: Happening[] = []
  private open: Happening | null = null
  constructor(scene: Scene, rng: Rng) { this.sc = structuredClone(scene); this.rng = rng }

  on(rule: string) { return this.sc.rules.includes(rule) }
  get e() { return this.sc.player.encounter }
  get fighting() { return this.e?.awareness === 'detected' }
  begin(kind: string, actor: Who | null, target: Who | null, title: Bilingual) {
    const id = (w: Who | null) => (w === 'player' ? null : w)
    this.open = { kind, actor: id(actor), target: id(target), title, facts: [], success: null }
    this.events.push(this.open)
  }
  say(sv: string, en: string, page: number | null, calc?: string, throws?: Throw[]) { this.open!.facts.push({ text: [sv, en], page, ...(calc && { calc }), ...(throws && { throws }) }) }
  result(ok: boolean) { this.open!.success = ok; return ok }

  fellow(id: string): Fellow {
    const f = Object.hasOwn(this.sc.fellows, id) ? this.sc.fellows[id] : null
    if (!f) throw new RuleError('Personen är inte här.', 'That person is not here.')
    return f
  }
  body(who: Who) { return who === 'player' ? this.sc.player : this.fellow(who).body }
  max(who: Who) { return who === 'player' ? maxHealth(this.sc.player) : this.fellow(who).maxHealth }
  name(who: Who): Bilingual {
    if (who !== 'player') { const { name } = this.fellow(who); return [name, name] }
    return ['Du', 'You']
  }
  enemy(id: string) {
    const found = this.e?.enemies.find((x) => x.uid === id && x.health > 0)
    if (!found) throw new RuleError('Målet finns inte kvar.', 'That target is gone.')
    return found
  }

  /** The player's side of the engine, for what happens to enemies and the encounter. */
  asPlayer(run: (turn: Turn) => void) {
    const turn = new Turn(this.sc.player, this.sc.rules, this.rng)
    turn.roll = this.sc.roll
    run(turn)
    this.sc.player = turn.s
    this.sc.roll = turn.roll
    this.open!.facts.push(...turn.facts)
  }

  /** Movement and one action each round, p. 78. Outside a fight nothing is spent. */
  spend(who: Who, what: 'move' | 'action') {
    if (!this.fighting) return
    const e = this.e!
    if (e.phase !== 'player' || this.sc.roll) throw new RuleError('Motståndarnas attack måste avgöras först.', 'The enemies\' attack has to be settled first.', 77)
    if (who === 'player') {
      if (what === 'action') { if (e.actions < 1) throw new RuleError('Du har redan använt din handling den här rundan.', 'You have already used your action this round.', 78); e.actions-- }
      return
    }
    const f = this.fellow(who)
    if (f.spent?.encounter !== e.id || f.spent.round !== e.round) f.spent = { encounter: e.id, round: e.round, move: false, action: false }
    if (f.spent[what] && what === 'action' && f.free > 0) return void f.free--
    if (f.spent[what]) throw new RuleError(`${f.name} har redan gjort sitt den här rundan.`, `${f.name} has already acted this round.`, 78)
    f.spent[what] = true
  }

  /** The dice of a check as the player may see them. The difficulty is never among them. */
  check(who: Who, skill: SkillId, more: { tags?: string[]; edge?: number; parts?: BonusPart[] } = {}) {
    const f = who === 'player' ? null : this.fellow(who)
    const body = this.body(who)
    const { modifier, die } = f ? f.skills[skill] : skillValue(body, skill)
    const now = situational({ ...body, zone: this.sc.player.zone }, skill, more.tags)
    const edge = Math.max(-1, Math.min(1, now.edge + (more.edge ?? 0)))
    const dice = Array.from({ length: edge ? 2 : 1 }, () => this.rng(die))
    const natural = edge < 0 ? Math.min(...dice) : Math.max(...dice)
    const parts = [...now.parts, ...(more.parts ?? []).filter((p) => p.value)]
    const total = natural + modifier + sum(parts.map((p) => p.value))
    const crit = natural === die ? 'success' as const : natural === 1 ? 'failure' as const : null
    const calc = `T${die}: ${edge ? `${edge > 0 ? 'max' : 'min'}(${dice.join(', ')})` : natural}${signed(modifier)}${parts.map((p) => signed(p.value)).join('')} = ${total}`
    // Equal to the difficulty is enough, as in the rest of the engine.
    const at = dice.indexOf(natural)
    const throws = (success: boolean, sum: Partial<Throw> = {}): Throw[] => [{
      title: this.open!.title, dice: dice.map((value, i) => ({ sides: die, value, counts: i === at })),
      bonus: [...(modifier ? [{ label: SKILL_NAMES[skill], value: modifier }] : []), ...parts], total, success, crit, auto: true, ...sum,
    }]
    return { natural, total, crit, calc, throws, passes: (dc: number) => crit !== 'failure' && (crit === 'success' || total >= dc) }
  }

  // ── Damage to a companion ────────────────────────────────
  hurt(id: string, amount: number, by: EnemyType | null, attack: EnemyAttack | null, double = false) {
    const f = this.fellow(id)
    const s = f.body
    if (s.dead) return
    let damage = amount
    const steps = [`${amount}`]
    if (double) { damage *= 2; steps.push('× 2') }
    if (by && this.on('grounded')) { damage *= 2; steps.push('× 2 (Grounded)') }
    for (const [gear, die] of [['bodyArmor', 8], ['helmet', 4]] as const) if (s.worn.includes(gear)) { const less = this.rng(die); damage -= less; steps.push(`− ${less}`) }
    damage = Math.max(0, damage)
    if (by?.id === 'clicker' && damage > 0 && this.on('groundedClickers')) damage = Math.max(damage, s.health)
    this.say(`${f.name} tar ${damage} skada${by ? ` av ${by.name}` : ''}.`, `${f.name} takes ${damage} damage${by ? ` from the ${by.name}` : ''}.`, by?.page ?? null, steps.length > 1 ? `${steps.join(' ')} = ${damage}` : undefined)
    if (damage === 0) return
    this.lose(id, damage, by)
    if (!s.dead && by && !by.infected && attack && damage >= 30) this.wound(f, attack.range)
  }
  lose(id: string, damage: number, by: EnemyType | null) {
    const f = this.fellow(id)
    const s = f.body
    if (s.health === 0) return this.die(f)
    s.health = Math.max(0, s.health - damage)
    if (s.health > 0) return
    const mark = `lastChance:${id}`
    if (perk(s, 'lastChance') && this.e && !this.e.used.includes(mark)) {
      this.e.used.push(mark)
      s.health = 1
      return this.say(`Last Chance: ${f.name} stannar på 1 hälsa.`, `Last Chance: ${f.name} stays at 1 health.`, 34)
    }
    s.zeroHits++
    f.close = null
    for (const x of this.e?.enemies ?? []) if (x.prey === id) delete x.prey
    this.say(`${f.name} är nere på 0 hälsa och kan inte handla. Nästa skada dödar utan vård.`, `${f.name} is down at 0 health and cannot act. The next damage kills without treatment.`, 86)
    if (this.on('trauma') && s.zeroHits > 3 && s.trauma < 3) { s.trauma++; this.say(`${f.name} är märkt av det som hänt.`, `${f.name} is marked by what has happened.`, 35) }
    if (by && BITE_ON[by.id]) this.bite(id, by)
  }
  /** Same words to the player whatever the dice say: that there was a roll is a secret too. */
  bite(id: string, by: EnemyType) {
    const d6 = this.rng(6)
    const roll: Record<string, unknown> = { d6 }
    this.open!.secret = { ...this.open!.secret, bite: roll }
    const secret = (this.sc.secrets[id] ??= {})
    if (d6 > BITE_ON[by.id] || secret.immune || this.fellow(id).body.immune) return
    const d10 = this.rng(10)
    const spot = BITE_PLACES[d10 - 1]
    Object.assign(roll, { d10, place: spot.place[1] })
    if (!spot.tier) { secret.immune = true; return }
    // Decided once, in story time. Treatment, sleep and reloading do not move it.
    const [low, high] = ({ 1: [5, 15], 2: [120, 360], 3: [720, 1440] } as const)[spot.tier]
    const due = this.sc.now + low + this.rng(high - low + 1) - 1
    if (!secret.bite || secret.bite.due > due) secret.bite = { place: spot.place, tier: spot.tier, due }
    roll.due = secret.bite.due
  }
  die(f: Fellow) {
    f.body.dead = true
    f.close = null
    this.say(`${f.name} dör.`, `${f.name} dies.`, 86)
  }
  /** The wound chart, p. 84. Read from what changed, since its words are written for the player. */
  wound(f: Fellow, range: 'melee' | 'ranged') {
    const turn = new Turn({ ...f.body, encounter: this.e }, this.sc.rules, this.rng)
    turn.wound(range)
    const after = turn.s
    for (const w of after.wounds) if (!f.body.wounds.includes(w)) this.say(`Allvarlig skada: ${WOUNDS[w].name[0]}.`, `Serious wound: ${WOUNDS[w].name[1]}.`, 84)
    if (after.active !== f.body.active) this.say(`${f.name} förlorar det hen höll i handen.`, `${f.name} loses what they held.`, 84)
    if (this.e && !after.encounter) { f.out = true; this.say(`${f.name} är medvetslös tills striden är över.`, `${f.name} is unconscious until the fight is over.`, 84) }
    if (this.e && after.encounter?.used.includes('stunned') && !this.e.used.includes('stunned')) {
      f.spent = { encounter: this.e.id, round: this.e.round + 1, move: true, action: true }
      this.say(`${f.name} är omtöcknad och missar nästa runda.`, `${f.name} is stunned and misses the next round.`, 84)
    }
    const lost = f.body.health - after.health
    Object.assign(f.body, { wounds: after.wounds, active: after.active, guns: after.guns, melee: after.melee })
    if (lost > 0 || after.dead) this.lose(this.idOf(f), Math.max(1, lost), null)
  }
  idOf(f: Fellow) { return Object.keys(this.sc.fellows).find((id) => this.sc.fellows[id] === f)! }

  // ── Enemies going for a companion ────────────────────────
  /** Simultaneous melee attacks are avoided with one roll, p. 77. */
  answer() {
    const e = this.e
    if (!e) return
    const waiting = e.others ?? []
    delete e.others
    const groups: { prey: string; enemies: string[]; attack: EnemyAttack; wave: number }[] = []
    for (const one of waiting) {
      const wave = groups.filter((g) => g.prey === one.prey && one.enemies.every((x) => g.enemies.includes(x)) && g.attack.range === one.attack.range).length
      const same = one.attack.range === 'melee' && groups.find((g) => g.prey === one.prey && g.attack.range === 'melee' && g.wave === wave && !one.enemies.some((x) => g.enemies.includes(x)))
      if (same) same.enemies.push(...one.enemies)
      else groups.push({ ...one, enemies: [...one.enemies], wave })
    }
    for (const g of groups) {
      const f = Object.hasOwn(this.sc.fellows, g.prey) ? this.sc.fellows[g.prey] : null
      const attackers = g.enemies.flatMap((id) => this.e?.enemies.find((x) => x.uid === id && x.health > 0) ?? [])
      // Solo rule: enemies leave someone who has just fallen and turn to whoever still stands.
      if (!f || !able(f) || attackers.length === 0) continue
      this.attacked(g.prey, attackers, g.attack)
    }
  }
  attacked(id: string, attackers: { uid: string; name: string; type: string; suppressed?: boolean }[], attack: EnemyAttack) {
    const f = this.fellow(id)
    const types = attackers.map((x) => ENEMY.get(x.type)!)
    const names = attackers.map((x) => x.name)
    this.begin('dodge', id, null, [`${names.join(' och ')} attackerar ${f.name}`, `${names.join(' and ')} attack${names.length > 1 ? '' : 's'} ${f.name}`])
    const ranged = attack.range === 'ranged'
    if (!ranged) f.close = attackers[0].uid
    const roll = this.check(id, 'elusive', { tags: ['dodge'], edge: ranged && attackers[0].suppressed ? 1 : 0, parts: ranged ? [{ label: ['Skydd', 'Cover'], value: f.cover }] : [] })
    // Different difficulties in one group: the highest counts, as for the player.
    const ok = this.result(roll.passes(Math.max(...types.map((t) => t.dodge)) + attackers.length - 1))
    if (ok) {
      this.say(`${f.name} undviker attacken.`, `${f.name} dodges the attack.`, 77, roll.calc, roll.throws(true))
      if (roll.crit === 'success') { f.free++; this.say(`${f.name} får en fri handling.`, `${f.name} gets a free action.`, 83) }
      return
    }
    this.say(`${f.name} hinner inte undan.`, `${f.name} does not get away.`, 77, roll.calc, roll.throws(false))
    for (const type of types) {
      if (!able(f)) break
      const own = type.attacks.find((a) => a.name === attack.name && a.range === attack.range) ?? type.attacks.find((a) => a.range === attack.range) ?? attack
      if (own.damage) this.hurt(id, rollSum(this.rng, own.damage), type, own, roll.crit === 'failure')
    }
  }

  // ── What a companion can do ──────────────────────────────
  act(who: Who, a: FellowAction) {
    if (who === 'player') { if (this.sc.player.dead || this.sc.player.health === 0) throw new RuleError('Du är nere och kan inte hjälpa.', 'You are down and cannot help.', 86) }
    else {
      const f = this.fellow(who)
      if (f.body.dead) throw new RuleError(`${f.name} är död.`, `${f.name} is dead.`, 86)
      if (!able(f)) throw new RuleError(`${f.name} är nere och kan inte handla.`, `${f.name} is down and cannot act.`, 86)
      if (this.sc.player.dead) throw new RuleError('Berättelsen är slut.', 'The story is over.', 86)
    }
    switch (a.type) {
      case 'attack': return this.attack(who, a)
      case 'reload': return this.reload(who, a.weapon)
      case 'move': return this.move(who, a)
      case 'treat': return this.treat(who, a)
      case 'medicine': return this.medicine(who, a.target)
      case 'check': return this.plainCheck(who, a)
      case 'search': return this.search(who)
      case 'sneak': return this.sneak(who)
      case 'give': return this.give(who, a)
      case 'examine': return this.examine(who, a.target)
    }
  }
  /** These belong to a companion. The player has their own in the engine. */
  only(who: Who): Fellow {
    if (who === 'player') throw new RuleError('Det gör du själv.', 'You do that yourself.')
    return this.fellow(who)
  }

  attack(who: Who, a: { target: string; weapon?: string }) {
    const f = this.only(who)
    const s = f.body
    const target = this.enemy(a.target)
    const type = ENEMY.get(target.type)!
    const uidNow = a.weapon && [...s.guns, ...s.melee].some((x) => x.uid === a.weapon) ? a.weapon : s.active
    const gun = s.guns.find((g) => g.uid === uidNow)
    const melee = s.melee.find((m) => m.uid === uidNow)
    if ((gun ?? melee)?.slot === 'pack') throw new RuleError('Vapnet ligger i ryggsäcken.', 'The weapon is in the backpack.', 25)
    const base = gun ? GUN.get(gun.id)! : null
    const need = base?.perShot ?? 1
    if (gun && gun.loaded < need) throw new RuleError(`${genitive(f.name)[0]} vapen är tomt och måste laddas om.`, `${genitive(f.name)[1]} weapon is empty and has to be reloaded.`, base!.page)
    if (base?.size === 'long' && s.wounds.some((w) => WOUNDS[w].noLongGuns)) throw new RuleError('Armen är bruten.', 'The arm is broken.', 84)
    if (!gun && f.close !== target.uid) this.spend(who, 'move')
    this.spend(who, 'action')
    s.active = uidNow
    if (!gun) f.close = target.uid
    const weapon = base?.name ?? (melee ? MELEE_BY_ID.get(melee.id)!.name : null)
    this.begin('attack', who, null, [`${f.name} anfaller ${target.name}${weapon ? ` med ${weapon}` : ''}`, `${f.name} attacks ${target.name}${weapon ? ` with ${weapon}` : ''}`])
    const loud = !!gun && !base!.silent && gun.silencer < 1
    if (gun?.silencer) gun.silencer--
    const stats = gun && gunStats(gun)
    const swings = gun ? stats!.rate : Math.min(3, 1 + perk(s, 'fighter'))
    let hits = 0
    for (let i = 0; i < swings && target.health > 0 && able(f); i++) {
      if (gun) { if (gun.loaded < need) break; gun.loaded -= need }
      const roll = this.check(who, gun ? 'aiming' : 'brutality', { parts: gun ? [{ label: ['Riktmedel', 'Sights'], value: stats!.aim ?? 0 }] : [] })
      if (!roll.passes(type.hit)) {
        this.say('Anfallet missar.', 'The attack misses.', 77, roll.calc, roll.throws(false))
        if (roll.crit === 'failure') this.fumble(who, f, gun ? parseDice(stats!.damage)[0] : null)
        continue
      }
      hits++
      const dice = gun ? parseDice(stats!.damage) : melee ? [...parseDice(MELEE_BY_ID.get(melee.id)!.damage), ...(melee.bladed ? [6] : [])] : [[6, 8, 10, 12][perk(s, 'bloodyKnuckles')]]
      const times = (base?.close && !stats!.anyRange && f.close !== target.uid ? 0.5 : 1) * (base?.fire && type.infected ? 2 : 1) * (!gun && target.stunned ? 2 : 1)
      const kick = f.skills[gun ? 'aiming' : 'brutality'].modifier * perk(s, 'extraKick')
      // The choice on p. 83, made for the companion: the certain kill, otherwise the dice.
      const most = Math.floor((sum(dice) + kick) * times)
      const certain = roll.crit === 'success' && most >= target.health
      const rolled = certain ? dice : dice.map(this.rng)
      const damage = certain ? most : Math.floor((sum(rolled) + kick) * times * (roll.crit === 'success' ? 2 : 1))
      if (roll.crit === 'success') this.say(certain ? `${f.name} väljer högsta skada.` : `${f.name} väljer dubbel skada.`, certain ? `${f.name} chooses maximum damage.` : `${f.name} chooses double damage.`, 83)
      this.say('Anfallet träffar.', 'The attack hits.', 77, roll.calc, roll.throws(true))
      const math = `${rolled.join(' + ')}${kick ? signed(kick) : ''}${times !== 1 ? ` × ${times}` : ''}${roll.crit === 'success' && !certain ? ' × 2' : ''} = ${damage}`
      this.strike(target.uid, damage, gun ? stats!.ap : melee ? MELEE_BY_ID.get(melee.id)!.ap : null, math, base?.page ?? 56, certain ? undefined : [{
        title: ['Skada', 'Damage'], dice: dice.map((sides, at) => ({ sides, value: rolled[at], counts: true })), bonus: kick ? [{ label: ['Bonus', 'Bonus'], value: kick }] : [],
        total: damage, ...((times !== 1 || roll.crit === 'success') && { math }), success: null, crit: null, auto: true,
      }])
      if (melee && melee.durability != null && --melee.durability <= 0) { this.breakWeapon(f, melee.uid); break }
      const still = this.e?.enemies.find((x) => x.uid === target.uid && x.health > 0)
      if (!still) break
      Object.assign(target, still)
    }
    this.result(hits > 0)
    // Solo rule: whoever is struck turns on the one who struck it.
    const left = this.e?.enemies.find((x) => x.uid === target.uid && x.health > 0)
    if (left && hits > 0 && able(f)) left.prey = who
    if (gun) this.say(`${genitive(f.name)[0]} vapen har ${gun.loaded} av ${stats!.capacity} skott kvar.`, `${genitive(f.name)[1]} weapon has ${gun.loaded} of ${stats!.capacity} rounds left.`, base!.page)
    if (this.e && !this.fighting && (loud || hits === 0 || left)) this.asPlayer((t) => t.detect(true))
  }
  strike(target: string, damage: number, ap: number | null, calc: string, page: number, throws?: Throw[]) {
    this.asPlayer((t) => {
      const at = t.facts.length
      t.strike(t.enemy(target), damage, ap, calc, page)
      if (throws) t.facts[at].throws = throws
      t.settle()
    })
  }
  fumble(who: Who, f: Fellow, die: number | null) {
    if (die === null) return this.breakWeapon(f, f.body.active)
    // "Harms either the player or an ally", p. 83. The one who fires is always closest.
    const lost = this.rng(die)
    this.say(`Skottet går fel och ${f.name} skadas: ${lost}.`, `The shot goes wrong and hurts ${f.name}: ${lost}.`, 83, `T${die} = ${lost}`, sideRoll(['Skada', 'Damage'], [[die, lost]]))
    this.lose(who, lost, null)
  }
  breakWeapon(f: Fellow, id: string) {
    const weapon = f.body.melee.find((m) => m.uid === id)
    if (!weapon) return
    f.body.melee = f.body.melee.filter((m) => m !== weapon)
    f.body.active = 'unarmed'
    const { name, page } = MELEE_BY_ID.get(weapon.id)!
    this.say(`${name} går sönder.`, `The ${name} breaks.`, page)
  }

  reload(who: Who, weapon?: string) {
    const f = this.only(who)
    const gun = f.body.guns.find((g) => g.uid === (weapon ?? f.body.active)) ?? f.body.guns.find((g) => g.slot !== 'pack')
    if (!gun) throw new RuleError(`${f.name} har inget skjutvapen.`, `${f.name} has no gun.`)
    const base = GUN.get(gun.id)!
    const { capacity, reload } = gunStats(gun)
    const count = Math.min(capacity - gun.loaded, f.body.ammo[base.ammo], reload === 'full' ? capacity : reload)
    if (count < 1) throw new RuleError(gun.loaded >= capacity ? 'Vapnet är redan fulladdat.' : `${f.name} har ingen ammunition kvar till vapnet.`, gun.loaded >= capacity ? 'The weapon is already loaded.' : `${f.name} has no ammunition left for it.`, base.page)
    this.spend(who, 'action')
    gun.loaded += count
    f.body.ammo[base.ammo] -= count
    this.begin('reload', who, null, [`${f.name} laddar om`, `${f.name} reloads`])
    this.say(`${gun.loaded} av ${capacity} skott, ${f.body.ammo[base.ammo]} i reserv.`, `${gun.loaded} of ${capacity} rounds, ${f.body.ammo[base.ammo]} in reserve.`, base.page)
  }

  move(who: Who, a: { to: 'cover' | 'away' | 'engage'; target?: string }) {
    const f = this.only(who)
    const e = this.e
    if (!e || !this.fighting) throw new RuleError('Det finns inget att röra sig undan.', 'There is nothing to move away from.')
    if (f.body.wounds.includes('artery')) throw new RuleError('Blödningen måste stoppas först.', 'The bleeding has to be stopped first.', 84)
    if (a.to === 'cover' && !e.coverAvailable) throw new RuleError('Här finns inget skydd.', 'There is no cover here.', 82)
    const target = a.to === 'engage' ? this.enemy(a.target ?? '') : null
    this.spend(who, 'move')
    const before = f.close && f.close !== target?.uid ? e.enemies.find((x) => x.uid === f.close && x.health > 0 && !x.stunned) : null
    f.close = target?.uid ?? null
    f.cover = a.to === 'cover' ? e.coverAvailable : 0
    this.begin('move', who, null, a.to === 'cover' ? [`${f.name} tar skydd`, `${f.name} takes cover`] : a.to === 'away' ? [`${f.name} drar sig undan`, `${f.name} moves away`] : [`${f.name} närmar sig ${target!.name}`, `${f.name} closes in on ${target!.name}`])
    if (f.cover) this.say(`+${f.cover} mot skott från den sidan.`, `+${f.cover} against shots from that side.`, 82)
    // Leaving an arm's length gives a free attack, p. 77.
    const swing = before && ENEMY.get(before.type)!.attacks.find((x) => x.range === 'melee')
    if (before && swing) { this.attacked(who, [before], swing); if (f.close === before.uid) f.close = null }
  }

  treat(who: Who, a: { target: Who; kit?: 'own' | 'theirs' }) {
    const healer = this.name(who)
    const patient = this.body(a.target)
    if (patient.dead) throw new RuleError('Personen är död.', 'That person is dead.', 86)
    const owner = a.kit === 'theirs' ? a.target : who
    const bag = this.body(owner)
    if (bag.kits < 1) throw new RuleError(owner === 'player' ? 'Du har ingen förbandslåda.' : `${this.name(owner)[0]} har ingen förbandslåda.`, owner === 'player' ? 'You have no first aid kit.' : `${this.name(owner)[1]} has no first aid kit.`, 110)
    const max = this.max(a.target)
    if (patient.health >= max && !patient.wounds.some((w) => WOUNDS[w].cure.kit)) throw new RuleError('Ingen vård behövs nu.', 'No treatment is needed now.', 110)
    this.spend(who, 'action')
    const [sv, en] = a.target === who ? (who === 'player' ? ['dig själv', 'yourself'] : ['sig själv', 'themselves']) : a.target === 'player' ? ['dig', 'you'] : this.name(a.target)
    this.begin('treat', who, a.target, [`${healer[0]} vårdar ${sv}`, `${healer[1]} ${who === 'player' ? 'treat' : 'treats'} ${en}`])
    bag.kits--
    const roll = this.check(who, 'medicine')
    const whose = owner === 'player' ? ['din', 'your'] : genitive(this.name(owner)[0])
    this.say(`En förbandslåda används: ${whose[0]}.`, `One first aid kit is used: ${whose[1]}.`, 110)
    if (roll.crit === 'failure') { this.say('Förbandet hjälper inte.', 'The treatment does not help.', 83, roll.calc, roll.throws(false)); return void this.result(false) }
    const base = [10, 20, 35, 50][perk(this.body(who), 'medic')]
    const healed = (base + roll.total) * (roll.crit === 'success' ? 2 : 1)
    const before = patient.health
    patient.health = Math.min(max, before + healed)
    patient.wounds = patient.wounds.filter((w) => !WOUNDS[w].cure.kit)
    const got = patient.health - before
    this.say(a.target === 'player' ? `Du får tillbaka ${got} hälsa.` : `${this.name(a.target)[0]} får tillbaka ${got} hälsa.`, a.target === 'player' ? `You regain ${got} health.` : `${this.name(a.target)[1]} regains ${got} health.`, 110, `${base} + (${roll.calc})${roll.crit === 'success' ? ' × 2' : ''} = ${healed}`, roll.throws(true, {
      bonus: [...roll.throws(true)[0].bonus, { label: ['Förband', 'First aid'], value: base }], total: healed, ...(roll.crit === 'success' && { math: `(${roll.total} + ${base}) × 2 = ${healed}` }),
    }))
    this.result(true)
  }
  medicine(who: Who, target: Who) {
    const bag = this.body(who)
    const patient = this.body(target)
    if (bag.medicine < 1) throw new RuleError('Det finns ingen medicin att ge.', 'There is no medicine to give.', 110)
    const wound = patient.wounds.find((w) => WOUNDS[w].cure.medicine)
    if (!wound) throw new RuleError('Medicin hjälper inte mot de skadorna.', 'Medicine does not help those wounds.', 110)
    this.spend(who, 'action')
    bag.medicine--
    patient.wounds = patient.wounds.filter((w) => w !== wound)
    this.begin('treat', who, target, ['Medicin', 'Medicine'])
    this.say(`Medicinen botar: ${WOUNDS[wound].name[0]}.`, `The medicine cures: ${WOUNDS[wound].name[1]}.`, 110)
    this.result(true)
  }

  plainCheck(who: Who, a: { skill: SkillId; difficulty: Difficulty; reason: string }) {
    const f = this.only(who)
    if (this.fighting) this.spend(who, 'action')
    this.begin('check', who, null, [`${f.name}: ${SKILL_NAMES[a.skill][0]}`, `${f.name}: ${SKILL_NAMES[a.skill][1]}`])
    const roll = this.check(who, a.skill)
    const ok = this.result(roll.passes(SCAVENGE_DC[a.difficulty]))
    this.say(ok ? 'Det lyckas.' : 'Det misslyckas.', ok ? 'It works.' : 'It fails.', SKILL_PAGES[a.skill], roll.calc, roll.throws(ok))
  }

  /** The searches belong to the place. One more person does not make one more search. */
  search(who: Who) {
    const f = this.only(who)
    const { zone } = this.sc.player
    if (this.fighting) throw new RuleError('Man kan bara söka när ingen strider.', 'Searching is only possible outside a fight.', 104)
    if (!zone) throw new RuleError('Det finns inget beskrivet att söka igenom här.', 'Nothing here has been described to search.', 104)
    if (zone.attempts == null || zone.attempts < 1) throw new RuleError('Här finns inget mer att hitta.', 'There is nothing more to find here.', 104)
    zone.attempts--
    this.begin('search', who, null, [`${f.name} letar igenom platsen`, `${f.name} searches the place`])
    const roll = this.check(who, 'scavenging')
    const ok = this.result(roll.passes((this.on('grounded') ? GROUNDED_SCAVENGE_DC : SCAVENGE_DC)[zone.loot]))
    this.say(ok ? `${f.name} hittar något.` : `${f.name} hittar inget.`, ok ? `${f.name} finds something.` : `${f.name} finds nothing.`, 104, roll.calc, roll.throws(ok))
    this.say(`${zone.attempts} sökförsök kvar här.`, `${zone.attempts} searches left here.`, 104)
    if (!ok) return
    const turn = new Turn(f.body, this.sc.rules, this.rng)
    for (let i = 0; i < (roll.crit === 'success' ? 2 : 1); i++) turn.find(LOOT[zone.theme][this.rng(LOOT[zone.theme].length) - 1], zone.theme === 'general' ? 106 : 107)
    f.body = turn.s
    for (const x of turn.facts) this.say(x.text[0].replace(/^Du /, `${f.name} `), x.text[1].replace(/^You find/, `${f.name} finds`).replace('but already have', 'but already has'), x.page, x.calc, x.throws)
  }

  /** Once for each person who can be seen and each group of enemies, p. 81. */
  sneak(who: Who) {
    const f = this.only(who)
    const e = this.e
    if (!e || e.awareness === 'detected') throw new RuleError('Det finns ingen att smyga förbi.', 'There is nobody to sneak past.', 81)
    if (f.sneaked === e.id) throw new RuleError(`${f.name} har redan tagit sig förbi dem.`, `${f.name} has already got past them.`, 81)
    this.begin('sneak', who, null, [`${f.name} smyger`, `${f.name} sneaks`])
    f.sneaked = e.id
    const types = e.enemies.filter((x) => x.health > 0).map((x) => ENEMY.get(x.type)!)
    const roll = this.check(who, 'elusive', { tags: ['stealth'] })
    const ok = this.result(roll.passes(Math.max(...types.map((t) => t.sneak))))
    this.say(ok ? `${f.name} märks inte.` : `${f.name} hörs.`, ok ? `${f.name} is not noticed.` : `${f.name} is heard.`, 81, roll.calc, roll.throws(ok))
    if (!ok) this.asPlayer((t) => (roll.crit === 'failure' ? t.detect(false) : t.spotted()))
  }

  give(who: Who, a: { target: Who; item: string; count?: number }) {
    if (who === a.target) throw new RuleError('Saken är redan där.', 'It is already there.')
    const from = this.body(who)
    const to = this.body(a.target)
    if (to.dead) throw new RuleError('Personen är död.', 'That person is dead.')
    // Tried first, so nothing is spent when it cannot be done.
    transfer(structuredClone(from), structuredClone(to), a.item, a.count ?? 1)
    this.spend(who, 'action')
    const name = transfer(from, to, a.item, a.count ?? 1)
    const [giver, taker] = [this.name(who), a.target === 'player' ? ['dig', 'you'] : this.name(a.target)]
    this.begin('give', who, a.target, [`${giver[0]} ger ${taker[0]}: ${name[0]}`, `${giver[1]} ${who === 'player' ? 'give' : 'gives'} ${taker[1]}: ${name[1]}`])
    this.say(`${name[0]} byter ägare.`, `${name[1]} changes hands.`, null)
  }

  /** Someone looks at the wounds. The only way to learn of a bite before it is too late. */
  examine(who: Who, target: Who) {
    if (target === 'player') throw new RuleError('Dina skador syns redan.', 'Your wounds are already visible.')
    const f = this.fellow(target)
    this.spend(who, 'action')
    this.begin('examine', who, target, [`${f.name} undersöks`, `${f.name} is examined`])
    const found = this.sc.secrets[target]?.bite
    if (!found) return this.say('Inget bett hittas.', 'No bite is found.', 85)
    this.reveal(f, found)
  }
  reveal(f: Fellow, bite: NonNullable<Secret['bite']>) {
    f.body.infection = { tier: bite.tier, place: bite.place, day: f.body.day }
    this.say(`${f.name} är biten i ${bite.place[0]}.`, `${f.name} has been bitten in the ${bite.place[1]}.`, 85)
  }
  /** The clock never waits for anyone. */
  time() {
    for (const [id, f] of Object.entries(this.sc.fellows)) {
      const bite = this.sc.secrets[id]?.bite
      if (!bite || f.body.dead || bite.due > this.sc.now) continue
      this.begin('turned', id, null, [`Infektionen tar över ${f.name}`, `The infection takes ${f.name}`])
      this.reveal(f, bite)
      f.body.dead = true
      delete this.sc.secrets[id].bite
      this.say(`${f.name} finns inte längre kvar bakom blicken.`, `${f.name} is no longer there behind the eyes.`, 85)
    }
  }
  /** Leaves everything ready for the player's next move. */
  tidy() {
    const e = this.e
    for (const f of Object.values(this.sc.fellows)) if (!e) Object.assign(f, { out: false, cover: 0, close: null, spent: null, free: 0 })
    if (e) {
      for (const x of e.enemies) if (x.prey && !(Object.hasOwn(this.sc.fellows, x.prey) && able(this.sc.fellows[x.prey]))) delete x.prey
      e.guard = Object.keys(this.sc.fellows).find((id) => able(this.sc.fellows[id])) ?? null
    }
  }
}

/** Moves things from one owner to another. Every bullet has one owner. */
function transfer(from: Survivor, to: Survivor, item: string, wanted: number): Bilingual {
  const known = knownThing(item)
  const count = Math.max(1, Math.min(99, Math.round(wanted) || 1))
  const missing = () => new RuleError('Den saken finns inte att ge.', 'There is no such thing to give.')
  const room = () => { if (packLines(to) + 1 > BACKPACK_LINES) throw new RuleError('Mottagarens ryggsäck är full.', 'The receiver\'s backpack is full.', 25) }
  const many = (name: Bilingual): Bilingual => (count > 1 ? [`${count} × ${name[0]}`, `${count} × ${name[1]}`] : name)
  const move = <K extends string>(a: Record<K, number>, b: Record<K, number>, key: K) => { if (a[key] < count) throw missing(); a[key] -= count; b[key] += count }
  if (!known) {
    const at = from.pack.findIndex((x) => x.toLowerCase() === item.trim().toLowerCase())
    if (at < 0) throw missing()
    room()
    const [line] = from.pack.splice(at, 1)
    to.pack.push(line)
    return [line, line]
  }
  switch (known.kind) {
    case 'gun': case 'melee': {
      const [mine, theirs] = known.kind === 'gun' ? [from.guns, to.guns] as const : [from.melee, to.melee] as const
      const at = (mine as { id: string }[]).findIndex((x) => x.id === known.id)
      if (at < 0) throw missing()
      const slot = freeSlot(to, known.kind === 'gun' ? GUN.get(known.id)!.size : 'melee')
      if (slot === 'pack') room()
      const [thing] = mine.splice(at, 1)
      if (from.active === thing.uid) from.active = 'unarmed'
      ;(theirs as typeof thing[]).push({ ...thing, uid: uid(to), slot })
      return known.name
    }
    case 'gear':
      if (!from.gear.includes(known.id)) throw missing()
      if (to.gear.includes(known.id)) throw new RuleError('Mottagaren har redan en sådan.', 'The receiver already has one.')
      room()
      from.gear = from.gear.filter((g) => g !== known.id)
      from.worn = from.worn.filter((g) => g !== known.id)
      to.gear.push(known.id)
      return known.name
    case 'ammo': move(from.ammo, to.ammo, known.id); return many(known.name)
    case 'material': move(from.materials, to.materials, known.id); return many(known.name)
    case 'throwable':
      if (to.throwables[known.id] + count > MAX_THROWABLES) throw new RuleError(`Man kan bara bära ${MAX_THROWABLES} av samma sort.`, `Nobody can carry more than ${MAX_THROWABLES} of a kind.`, 25)
      move(from.throwables, to.throwables, known.id)
      return many(known.name)
    case 'carried':
      if (from.bottleBrick !== known.id) throw missing()
      if (to.bottleBrick) throw new RuleError('Mottagaren har redan en i handen.', 'The receiver already holds one.')
      from.bottleBrick = null
      to.bottleBrick = known.id
      return known.name
    case 'amount': move(from as Survivor, to as Survivor, known.id); return many(known.name)
  }
}

const run = (scene: Scene, rng: Rng, work: (p: Play) => void): Outcome => {
  const play = new Play(scene, rng)
  work(play)
  play.tidy()
  return { scene: play.sc, events: play.events }
}
/** One person does one thing. Throws RuleError, and changes nothing, when the rules say no. */
export const fellowAct = (scene: Scene, who: Who, action: FellowAction, rng: Rng): Outcome => run(scene, rng, (p) => p.act(who, action))
/** Attacks on companions that wait, and the passing of time. Safe to call often. */
export const settleFellows = (scene: Scene, rng: Rng): Outcome => run(scene, rng, (p) => { p.time(); p.answer() })
/** Harm the story causes: a fall, a fire. */
export const harmFellow = (scene: Scene, id: string, amount: number, why: Bilingual, rng: Rng, by: EnemyType | null = null): Outcome =>
  run(scene, rng, (p) => { p.begin('harm', null, id, why); p.hurt(id, amount, by, null) })
/** Who lifts uses Brutality, who climbs uses Elusive, and both rolls count together, p. 80. */
export function boostWith(scene: Scene, id: string, partner: 'lifts' | 'climbs', rng: Rng): Outcome & { total: number } {
  let total = 0
  const out = run(scene, rng, (p) => {
    const f = p.only(id)
    if (!able(f)) throw new RuleError(`${f.name} är nere och kan inte handla.`, `${f.name} is down and cannot act.`, 86)
    p.begin('boost', id, null, partner === 'lifts' ? [`${f.name} lyfter dig`, `${f.name} lifts you`] : [`${f.name} klättrar från dina händer`, `${f.name} climbs from your hands`])
    const roll = p.check(id, partner === 'lifts' ? 'brutality' : 'elusive')
    ;({ total } = roll)
    p.say('Läggs ihop med ditt slag.', 'Added to your roll.', 80, roll.calc)
  })
  return { ...out, total }
}
export const boostReached = (lifter: number, climber: number, difficulty: Difficulty) => lifter + climber >= BOOST_DC[difficulty]

// ── For the player and the model ───────────────────────────
export function fellowItems(f: Fellow): { key: string; name: Bilingual; count: number }[] {
  const s = f.body
  const both = (n: string): Bilingual => [n, n]
  return [
    { key: 'kits', name: ['Förbandslåda', 'First aid kit'] as Bilingual, count: s.kits }, { key: 'medicine', name: ['Medicin', 'Medicine'] as Bilingual, count: s.medicine },
    { key: 'shivs', name: both('Shiv'), count: s.shivs }, { key: 'pills', name: ['Piller', 'Pills'] as Bilingual, count: s.pills }, { key: 'parts', name: ['Delar', 'Parts'] as Bilingual, count: s.parts },
    ...AMMO.map((a) => ({ key: `ammo:${a}`, name: both(a), count: s.ammo[a] })),
    ...s.gear.map((g) => ({ key: g, name: knownThing(g)!.name, count: 1 })),
    ...Object.entries(s.materials).map(([k, count]) => ({ key: k, name: MATERIAL_NAMES[k as keyof typeof MATERIAL_NAMES], count })),
    ...Object.entries(s.throwables).map(([k, count]) => ({ key: k, name: THROWABLE_NAMES[k as keyof typeof THROWABLE_NAMES], count })),
    ...s.pack.map((line, i) => ({ key: `pack:${i}`, name: both(line), count: 1 })),
  ].filter((x) => x.count > 0)
}
