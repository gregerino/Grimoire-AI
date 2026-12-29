import { describe, expect, it } from 'vitest'
import {
  allyAttack, companionAct, concentrationDc, endFight, foeAttack, harm, influence, passTime, rest, stabilizeBy, startFight, startTurn,
  type Adventurer, type Attack, type DndAction, type Outcome, type Scene, type Spell,
} from './companion'

const dice = (...values: number[]) => Object.assign((sides: number) => {
  if (values.length === 0) throw new Error(`No dice left for a D${sides}`)
  return values.shift()!
}, { left: () => values.length })

const healingWord: Spell = { name: 'Healing Word', level: 1, time: 'bonus', feet: 60, verbal: true, sight: true, concentration: false, heal: { dice: '2d4', more: '2d4', bonus: 3 } }
const bless: Spell = { name: 'Bless', level: 1, time: 'action', feet: 30, verbal: true, sight: false, concentration: true }
const person = (more: Partial<Adventurer>): Adventurer => ({
  name: 'Hester', source: 'Greywater', hp: 14, maxHp: 18, tempHp: 0, ac: 14, speed: 30, initiative: 1, abilities: { str: 10, dex: 12, con: 10, int: 14, wis: 16, cha: 12 },
  saves: {}, skills: { Religion: 4, Medicine: 5 }, tools: [], senses: [], languages: [], resist: [], immune: [], vulnerable: [], attacks: [], spells: [healingWord, bless],
  slots: { 1: { current: 2, max: 2 }, 2: { current: 1, max: 1 } }, resources: {}, hitDice: { die: 8, current: 2, max: 3 }, items: [], conditions: [], concentration: null, zeroHp: 'saves', zero: null, dead: false, known: true, turn: null, ...more,
})
const base = (more: Partial<Adventurer> = {}): Scene => ({
  player: { name: 'Kael', hp: 9, maxHp: 28 }, people: { hester: person(more), alden: person({ name: 'Alden', hp: 22, maxHp: 22, ac: 16, spells: [], slots: {}, zeroHp: 'death' }) }, fight: null, helps: [], refused: {}, now: 600,
})
const guard = { id: 'guard', name: 'Väktare', ac: 15, hp: 21, maxHp: 21, initiative: 10 }
const fight = (more: Partial<Adventurer> = {}, foes = [guard]) => startFight(base(more), { foes, playerInitiative: 14 }, dice(17, 2))
const bow: Attack = { name: 'Longbow', bonus: 5, dice: '1d8', flat: 3, damageType: 'piercing', range: 'ranged', feet: 150, ammo: 'Arrows' }
const act = (sc: Scene, a: DndAction, ...values: number[]) => {
  const rng = dice(...values)
  const out = companionAct(sc, 'hester', a, rng)
  expect(rng.left()).toBe(0)
  return out
}
const heal = (sc: Scene, more: object = {}, ...values: number[]) => act(sc, { type: 'cast', spell: 'Healing Word', target: 'player', feet: 20, sees: true, speaks: true, ...more }, ...values)
const calcs = (out: Outcome) => out.events.flatMap((e) => e.facts.map((f) => f.calc)).filter(Boolean)
const hurt = (sc: Scene, id: string, amount: number, more = {}, ...values: number[]) => harm(sc, id, amount, 'slashing', ['', ''], dice(...values), more).scene
const dying = (zero = { successes: 0, failures: 0 }) => base({ hp: 0, conditions: ['unconscious'], zero: { state: 'dying', ...zero } })

describe('Healing Word', () => {
  it('heals 2d4 + 3 for a bonus action and one slot', () => {
    const out = heal(fight(), {}, 4, 3)
    expect(out.scene.player.hp).toBe(19)
    expect(out.scene.people.hester).toMatchObject({ slots: { 1: { current: 1, max: 2 } }, turn: { bonus: true, action: false, slot: true }, concentration: null })
    expect(calcs(out)).toContain('4 + 3 + 3 = 10')
  })
  it('gets 2d4 more for each level above the first, and never passes the maximum', () => {
    expect(heal(base(), { slot: 2 }, 4, 4, 4, 4).scene.player.hp).toBe(28)
  })
  it.each([
    ['no voice', { speaks: false }, {}], ['a hidden target', { sees: false }, {}], ['65 feet', { feet: 65 }, {}], ['no slot left', {}, { slots: { 1: { current: 0, max: 2 } } }], ['an unknown distance', { feet: NaN }, {}],
  ])('is refused with %s, and nothing is spent', (_why, more, profile) => {
    const sc = fight(profile)
    const before = structuredClone(sc)
    expect(() => heal(sc, more)).toThrow()
    expect(sc).toEqual(before)
  })
  it('uses one slot a turn, even at another level', () => {
    const once = heal(fight(), {}, 4, 3).scene
    expect(() => act(once, { type: 'cast', spell: 'Bless', target: 'player', feet: 5, slot: 2 })).toThrow(/one spell slot/i)
    expect(() => heal(once)).toThrow()
    expect(heal(startTurn(once, 'hester', dice()).scene, {}, 1, 1).scene.people.hester.slots[1].current).toBe(0)
  })
  it('uses a daily use instead of a slot when the stat block says so', () => {
    const daily = { ...healingWord, perDay: { current: 1, max: 1 } }
    const out = heal(fight({ spells: [daily] }), {}, 1, 1)
    expect(out.scene.people.hester).toMatchObject({ slots: { 1: { current: 2 } }, turn: { slot: false }, spells: [{ perDay: { current: 0 } }] })
  })
  it('cannot be cast by someone whose profile has no magic', () => {
    expect(() => companionAct(base(), 'alden', { type: 'cast', spell: 'Healing Word', target: 'player', feet: 5 }, dice())).toThrow(/does not have/)
  })
})

describe('Help', () => {
  const help = (feet: number) => act(fight(), { type: 'helpAttack', foe: 'guard', feet }).scene
  const shoot = (sc: Scene, more = {}, ...values: number[]) => allyAttack(sc, 'player', bow, { target: 'guard', feet: 30, items: [{ name: 'Arrows', count: 18 }], ...more }, dice(...values))
  it('keeps the order of initiative', () => {
    expect(fight().fight!.order.map((o) => o.id)).toEqual(['hester', 'player', 'guard', 'alden'])
  })
  it('gives the next attack advantage, once', () => {
    const out = shoot(help(5), {}, 7, 16, 5)
    expect(calcs(out)).toEqual(['T20: max(7, 16) + 5 = 21', '5 + 3 = 8'])
    expect(out.scene.fight!.foes[0].hp).toBe(13)
    expect(out.items[0].count).toBe(17)
    expect(out.scene.helps).toEqual([])
    expect(shoot(out.scene, {}, 7).scene.fight!.foes[0].hp).toBe(13)
  })
  it('is used up by a miss, and costs the arrow', () => {
    const out = shoot(help(5), {}, 2, 3)
    expect([out.scene.helps, out.items[0].count, out.events[0].success]).toEqual([[], 17, false])
  })
  it('has to be within five feet', () => {
    expect(() => help(10)).toThrow(/10 feet/)
  })
  it('ends when the helper\'s next turn begins, but not when someone else\'s does', () => {
    expect(startTurn(help(5), 'player', dice()).scene.helps).toHaveLength(1)
    expect(startTurn(help(5), 'hester', dice()).scene.helps).toEqual([])
  })
  it('does not count against another enemy, and is cancelled by disadvantage', () => {
    const two = act(fight({}, [guard, { ...guard, id: 'other', name: 'Andra' }]), { type: 'helpAttack', foe: 'other', feet: 5 }).scene
    expect(calcs(shoot(two, {}, 2))).toEqual(['T20: 2 + 5 = 7'])
    expect(calcs(shoot(help(5), { edge: -1 }, 2))).toEqual(['T20: 2 + 5 = 7'])
  })
  it('takes training to help with a check', () => {
    expect(act(base(), { type: 'helpCheck', target: 'player', skill: 'Religion', feet: 5 }).scene.helps).toHaveLength(1)
    expect(() => act(base(), { type: 'helpCheck', target: 'player', skill: 'Arcana', feet: 5 })).toThrow(/not trained/)
  })
  it('costs the action', () => {
    expect(() => act(help(5), { type: 'use', what: 'dodge' })).toThrow(/already used/)
  })
})

describe('attacks', () => {
  const swing = (sc: Scene, ...values: number[]) => allyAttack(sc, 'player', { ...bow, ammo: undefined }, { target: 'guard', feet: 5, items: [] }, dice(...values))
  it('misses on a natural 1, hits on equal, and doubles only the dice on a 20', () => {
    expect(allyAttack(fight(), 'player', { ...bow, bonus: 30, ammo: undefined }, { target: 'guard', feet: 5, items: [] }, dice(1)).events[0].success).toBe(false)
    expect(swing(fight(), 10, 1).events[0].success).toBe(true)
    expect(swing(fight(), 20, 2, 3).scene.fight!.foes[0].hp).toBe(21 - 8)
  })
  it('does not decide a check by a natural 20', () => {
    expect(act(base(), { type: 'check', skill: 'Religion', dc: 30, reason: '' }, 20).events[0].success).toBe(false)
  })
  it('counts resistance, immunity and vulnerability', () => {
    expect(hurt(base({ resist: ['slashing'] }), 'hester', 7).people.hester.hp).toBe(11)
    expect(hurt(base({ immune: ['slashing'] }), 'hester', 7).people.hester.hp).toBe(14)
    expect(hurt(base({ vulnerable: ['slashing'] }), 'hester', 7).people.hester.hp).toBe(0)
    expect(hurt(base({ tempHp: 5 }), 'hester', 7).people.hester).toMatchObject({ hp: 12, tempHp: 0 })
  })
  it('lets an enemy strike a companion, harder when they lie unconscious', () => {
    const claw = { name: 'Claw', bonus: 4, dice: '1d6', flat: 2, damageType: 'slashing' }
    expect(foeAttack(fight(), 'guard', 'hester', claw, dice(9)).scene.people.hester.hp).toBe(14)
    expect(foeAttack(fight(), 'guard', 'hester', claw, dice(10, 3)).scene.people.hester.hp).toBe(9)
    const down = fight({ hp: 0, conditions: ['unconscious'], zero: { state: 'dying', successes: 0, failures: 0 } })
    expect(foeAttack(down, 'guard', 'hester', claw, dice(9, 11, 1, 1)).scene.people.hester.zero!.failures).toBe(2)
  })
})

describe('concentration', () => {
  it('has a difficulty of half the damage, from 10 to 30', () => {
    expect([5, 20, 27, 90].map(concentrationDc)).toEqual([10, 10, 13, 30])
  })
  it('ends on a failed save, a new spell and at zero, and says why', () => {
    const holding = { hp: 60, maxHp: 60, concentration: 'Bless' }
    expect(hurt(base(holding), 'hester', 27, {}, 13).people.hester.concentration).toBe('Bless')
    const lost = harm(base(holding), 'hester', 27, 'fire', ['', ''], dice(12))
    expect(lost.scene.people.hester.concentration).toBeNull()
    expect(JSON.stringify(lost.events)).toContain('damage')
    expect(act(base({ concentration: 'Fly' }), { type: 'cast', spell: 'Bless', target: 'player', feet: 5 }).scene.people.hester.concentration).toBe('Bless')
    expect(hurt(base({ concentration: 'Bless' }), 'hester', 14).people.hester.concentration).toBeNull()
  })
})

describe('at zero', () => {
  it('kills an ordinary person at once, and lets the chosen one fight for life', () => {
    expect(hurt(base(), 'alden', 22).people.alden).toMatchObject({ dead: true, zero: null })
    expect(hurt(base(), 'hester', 14).people.hester).toMatchObject({ dead: false, hp: 0, zero: { state: 'dying' }, conditions: ['unconscious'] })
  })
  it('kills at once when what is left reaches the maximum', () => {
    expect(hurt(base(), 'hester', 14 + 17).people.hester.dead).toBe(false)
    expect(hurt(base(), 'hester', 14 + 18).people.hester.dead).toBe(true)
    expect(hurt(dying(), 'hester', 18).people.hester.dead).toBe(true)
  })
  it.each([[10, { successes: 1, failures: 0 }], [9, { successes: 0, failures: 1 }], [1, { successes: 0, failures: 2 }]])('a death save of %i', (natural, zero) => {
    expect(startTurn(dying(), 'hester', dice(natural)).scene.people.hester.zero).toMatchObject(zero)
  })
  it('wakes on a natural 20, dies on the third failure and is stable on the third success', () => {
    expect(startTurn(dying({ successes: 1, failures: 2 }), 'hester', dice(20)).scene.people.hester).toMatchObject({ hp: 1, zero: null, conditions: [] })
    expect(startTurn(dying({ successes: 0, failures: 2 }), 'hester', dice(5)).scene.people.hester.dead).toBe(true)
    expect(startTurn(dying({ successes: 2, failures: 2 }), 'hester', dice(15, 2)).scene.people.hester.zero).toEqual({ state: 'stable', successes: 0, failures: 0, wakes: 720 })
  })
  it('fails once when hurt, twice by a critical hit, and loses stability', () => {
    expect(hurt(dying(), 'hester', 1).people.hester.zero!.failures).toBe(1)
    expect(hurt(dying(), 'hester', 1, { crit: true }).people.hester.zero!.failures).toBe(2)
    const stable = stabilizeBy(dying({ successes: 1, failures: 2 }), 'player', 'hester', 2, 5, dice(11, 3)).scene
    expect(stable.people.hester).toMatchObject({ hp: 0, conditions: ['unconscious'], zero: { state: 'stable', successes: 0, failures: 0 } })
    expect(startTurn(stable, 'hester', dice()).events).toEqual([])
    expect(hurt(stable, 'hester', 1).people.hester.zero).toMatchObject({ state: 'dying', failures: 1 })
    expect(() => stabilizeBy(dying(), 'player', 'hester', 2, 10, dice())).toThrow()
  })
  it('wakes by itself after some hours, or at once when healed', () => {
    const stable = stabilizeBy(dying(), 'player', 'hester', 2, 5, dice(11, 3)).scene
    expect(passTime({ ...stable, now: 779 }, dice()).scene.people.hester.hp).toBe(0)
    expect(passTime({ ...stable, now: 780 }, dice()).scene.people.hester).toMatchObject({ hp: 1, zero: null })
  })
  it('can be spared by a melee attack', () => {
    expect(hurt(base(), 'alden', 40, { nonlethal: true }).people.alden).toMatchObject({ dead: false, hp: 1, zero: { state: 'knocked-out' } })
  })
  it('lets nobody act who is down or dead', () => {
    expect(() => heal(dying())).toThrow(/cannot act/)
    expect(() => heal(hurt(base(), 'hester', 99))).toThrow(/dead/)
  })
})

describe('rest', () => {
  it('spends hit dice one at a time on a short rest', () => {
    const out = rest(base({ hp: 3 }), 'short', dice(6, 5, ...Array(9).fill(1))).scene.people.hester
    expect(out).toMatchObject({ hp: 14, hitDice: { current: 0, max: 3 }, slots: { 1: { current: 2 } } })
  })
  it('gives everything back after a long one, but not to someone at zero', () => {
    const tired = { hp: 3, slots: { 1: { current: 0, max: 2 } }, hitDice: { die: 8, current: 0, max: 3 }, resources: { dawn: { current: 0, max: 1, recharge: 'dawn' as const }, long: { current: 0, max: 1, recharge: 'long' as const } } }
    expect(rest(base(tired), 'long', dice()).scene.people.hester).toMatchObject({ hp: 18, slots: { 1: { current: 2 } }, hitDice: { current: 3 }, resources: { dawn: { current: 0 }, long: { current: 1 } } })
    expect(rest(dying(), 'long', dice()).scene.people.hester.hp).toBe(0)
  })
})

describe('asking for something', () => {
  const ask = { target: 'hester', approach: 'Persuasion', attitude: 'friendly' as const, willing: 'hesitant' as const, intelligence: 17, bonus: 4 }
  it('never rolls for someone who is unwilling or willing', () => {
    expect(influence(base(), { ...ask, willing: 'unwilling', bonus: 99 }, dice())).toMatchObject({ agrees: false, events: [] })
    expect(influence(base(), { ...ask, willing: 'willing' }, dice())).toMatchObject({ agrees: true, events: [] })
  })
  it('rolls with advantage against the higher of 15 and Intelligence', () => {
    const out = influence(base(), ask, dice(6, 14))
    expect(out.agrees).toBe(true)
    expect(calcs(out)).toEqual(['T20: max(6, 14) + 4 = 18'])
    expect(influence(base(), { ...ask, attitude: 'indifferent' }, dice(12)).agrees).toBe(false)
    expect(influence(base(), { ...ask, attitude: 'hostile' }, dice(20, 12)).agrees).toBe(false)
  })
  it('waits a day before the same approach may be tried again', () => {
    const no = influence(base(), ask, dice(2, 3)).scene
    expect(() => influence({ ...no, now: 600 + 1439 }, ask, dice())).toThrow(/so soon/)
    expect(influence(no, { ...ask, approach: 'Deception' }, dice(20, 2)).agrees).toBe(true)
    expect(influence({ ...no, now: 600 + 1440 }, ask, dice(20, 2)).agrees).toBe(true)
  })
})

it('leaves nothing from the fight behind', () => {
  expect(endFight(act(fight(), { type: 'helpAttack', foe: 'guard', feet: 5 }).scene)).toMatchObject({ fight: null, helps: [], people: { hester: { turn: null } } })
})
