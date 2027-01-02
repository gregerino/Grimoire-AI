import { describe, expect, it } from 'vitest'
import { ENEMIES, GUNS, LOOT, MELEE, PERKS, SKILLS } from './data'
import { gmBoost, gmCheck, gmEncounter, gmZone, parseDice, passTurn, perform, resolveRoll, type Action, type Rng, type RollInput, type Step } from './engine'
import { createSurvivor, creationBonus, gunStats, maxHealth, RuleError, skillValue, toolLevel, type CreationInput, type Survivor } from './state'

const BIO_A = { age2013: 'adult', body: 'athletic', food: 'hunter', mind: 'academic', sense: 'instinctual', trait: 'hopeful', motivation: 'kill' }
const input = (more: Partial<CreationInput> = {}): CreationInput => ({ journal: { name: 'Nora' }, tier: 'novice', classId: 'citizen', bio: BIO_A, ...more })
const make = (more: Partial<CreationInput> = {}, rules: string[] = []) => createSurvivor(input(more), rules)
/** Dice in the order they are rolled. Running out is a failed test. */
const dice = (...values: number[]): Rng => (sides) => {
  const next = values.shift()
  if (next === undefined) throw new Error(`Unexpected d${sides}`)
  if (next > sides) throw new Error(`${next} on d${sides}`)
  return next
}
const refused = (fn: () => unknown, page?: number) => {
  try { fn() } catch (error) {
    expect(error).toBeInstanceOf(RuleError)
    if (page !== undefined) expect((error as RuleError).page).toBe(page)
    return
  }
  throw new Error('The rules should have refused this')
}

class Play {
  s: Survivor
  step!: Step
  rules: string[]
  constructor(s: Survivor, rules: string[] = []) { this.s = s; this.rules = rules }
  take(step: Step) { this.step = step; this.s = step.state; return this }
  do(action: Action, ...d: number[]) { return this.take(perform(this.s, action, this.rules, dice(...d))) }
  roll(naturals: number[], d: number[] = [], more: RollInput = {}) { return this.take(resolveRoll(this.s, this.step.roll!, { naturals, ...more }, this.rules, dice(...d))) }
  meet(type: string, more: object = {}, ...d: number[]) {
    return this.take(gmEncounter(this.s, { enemies: [{ type, count: 1 }], awareness: 'detected', distance: 'near', initiator: 'player', cover: 0, cluster: 0, ...more }, this.rules, dice(...d)))
  }
  get enemy() { return this.s.encounter!.enemies[0] }
}

describe('the dice a player sees', () => {
  const check = (more: object = {}) => {
    const p = new Play(make())
    p.take(gmCheck(p.s, { skill: 'instinct', difficulty: 'normal', reason: 'SECRET' }, []))
    Object.assign(p.step.roll!, more)
    return p
  }
  it('are the ones that were rolled, with the bonuses and the outcome of the engine, and no target', () => {
    const p = check()
    const sides = p.step.roll!.dice[0]
    const { outcome } = p.roll([7]).step
    expect(outcome!.cast).toMatchObject({ dice: [{ sides, value: 7, counts: true }], total: outcome!.total, success: outcome!.success, crit: outcome!.crit })
    expect(7 + outcome!.cast!.bonus.reduce((n, b) => n + b.value, 0)).toBe(outcome!.total)
    expect(JSON.stringify(outcome!.cast)).not.toMatch(/SECRET|target|difficulty/)
  })
  it.each([['high', [3, 8], [false, true]], ['low', [3, 8], [true, false]], ['high', [5, 5], [true, false]]] as const)('with two dice, %s of %j marks the one the rules chose', (keep, naturals, counts) => {
    const p = check()
    const die = p.step.roll!.dice[0]
    Object.assign(p.step.roll!, { keep, dice: [die, die] })
    const { cast, natural } = p.roll([...naturals]).step.outcome!
    expect(cast!.dice.map((d) => d.counts)).toEqual(counts)
    expect(cast!.dice.find((d) => d.counts)!.value).toBe(natural)
  })
  it('are not thrown for dice the player rolled at the table', () => {
    expect(check().roll([7], [], { own: true }).step.outcome!.cast).toBeUndefined()
  })
})

describe('things picked up', () => {
  const add = (p: Play, item: string, count?: number) => p.do({ type: 'add', item, count })
  it('keeps an unknown thing as one backpack line, which can be left again', () => {
    const p = add(new Play(make()), '  Persikor  på burk ', 2)
    expect(p.s.pack).toEqual(['Persikor på burk × 2'])
    expect(p.do({ type: 'drop', item: 'Persikor på burk × 2' }).s.pack).toEqual([])
  })
  it('gives known things their rules, in both languages', () => {
    const p = new Play(make())
    for (const [item, count] of [['Skyddsväst'], ['hunting rifle'], ['Crowbar'], ['9 mm', 5], ['Trasa', 2], ['Förbandslåda'], ['Molotov', 9], ['Tegelsten'], ['Hagelpatroner', 4], ['Shiv', 2]] as [string, number?][]) add(p, item, count)
    expect(p.s).toMatchObject({ kits: 1, bottleBrick: 'brick', shivs: 2, pack: [], throwables: { molotov: 3 }, materials: { rag: 2 } })
    expect([p.s.ammo['9mm'], p.s.ammo.shell]).toEqual([5, 4])
    expect(p.s.gear).toContain('bodyArmor')
    expect(p.s.guns.at(-1)).toMatchObject({ id: 'hunting-rifle', loaded: 0, slot: 'long' })
    expect(p.s.melee.at(-1)).toMatchObject({ id: 'crowbar', slot: 'pack' })
  })
  it('refuses what cannot be carried', () => {
    refused(() => add(new Play(make()), 'Flashlight'))
    refused(() => add(new Play({ ...make(), pack: Array<string>(22).fill('x') }), 'Key'), 25)
    refused(() => add(new Play({ ...make(), dead: true }), 'Key'), 86)
  })
})

describe('skills, p. 14 and 27–32', () => {
  it('gives a citizen +1 Maintenance and Scavenging and nothing else', () => {
    expect(creationBonus({ classId: 'citizen', bio: {}, morality: null })).toEqual({ brutality: 0, aiming: 0, elusive: 0, instinct: 0, scavenging: 1, survival: 0, maintenance: 1, medicine: 0 })
  })
  it('meets difficulty 7 with a natural 6 and +1', () => {
    const p = new Play(make()).take(gmCheck(make(), { skill: 'maintenance', difficulty: 'normal', reason: '' }, []))
    expect(p.step.roll).toMatchObject({ dice: [10], bonus: [{ value: 1 }] })
    expect(p.roll([6]).step.outcome).toMatchObject({ natural: 6, total: 7, success: true, crit: null })
  })
  it('upgrades only the chosen skill to a d12', () => {
    const p = new Play({ ...make(), pills: 70 }).do({ type: 'buyPerk', perk: 'looter' })
    expect(skillValue(p.s, 'scavenging')).toEqual({ modifier: 1, die: 12 })
    expect(skillValue(p.s, 'maintenance')).toEqual({ modifier: 1, die: 10 })
    expect(p.s.pills).toBe(0)
  })
  it('judges criticals on the natural value, not the total', () => {
    const start = () => new Play(make()).take(gmCheck(make(), { skill: 'maintenance', difficulty: 'impossible', reason: '' }, []))
    expect(start().roll([9]).step.outcome).toMatchObject({ total: 10, crit: null, success: false })
    expect(start().roll([10]).step.outcome).toMatchObject({ crit: 'success', success: true })
    const easy = new Play(make()).take(gmCheck({ ...make(), perks: { engineer: 3 } }, { skill: 'maintenance', difficulty: 'easy', reason: '' }, []))
    expect(easy.roll([1]).step.outcome).toMatchObject({ total: 5, crit: 'failure', success: false })
  })
  it('refuses impossible dice', () => {
    const p = new Play(make()).take(gmCheck(make(), { skill: 'aiming', difficulty: 'easy', reason: '' }, []))
    for (const bad of [[0], [11], [5, 5], [2.5], []]) refused(() => p.roll(bad))
  })
  it('starts the three tiers with the equipment on p. 27', () => {
    const novice = make()
    expect([novice.pills, novice.health, novice.guns.map((g) => g.id), novice.melee.map((m) => m.id), novice.gear]).toEqual([100, 25, ['pistol'], ['2x4'], ['flashlight']])
    const capable = make({ tier: 'capable', weapons: { melee: 'pipe', short: 'revolver' } })
    expect([capable.pills, capable.guns.map((g) => g.id), capable.gear]).toEqual([250, ['hunting-rifle', 'revolver'], ['flashlight', 'gasMask']])
    expect(make({ tier: 'veteran', weapons: { melee: 'axe', long: 'bow', short: 'magnum' } }).pills).toBe(400)
    refused(() => make({ tier: 'capable', weapons: { melee: 'axe', short: 'pistol' } }), 27)
  })
  it('keeps the journal text as it was written', () => {
    expect(make({ journal: { name: 'Nora', backstory: 'Rad ett\nRad två' } }).journal.backstory).toBe('Rad ett\nRad två')
  })
})

describe('upgrades, p. 31–34', () => {
  it('takes tiers in order and charges each price', () => {
    const p = new Play({ ...make(), pills: 200 }).do({ type: 'buyPerk', perk: 'life' }).do({ type: 'buyPerk', perk: 'life' })
    expect([p.s.pills, maxHealth(p.s)]).toEqual([60, 75])
    refused(() => p.do({ type: 'buyPerk', perk: 'life' }), 33)
  })
  it('refuses upgrades during a fight', () => {
    refused(() => new Play(make()).meet('thug', {}, 1).do({ type: 'buyPerk', perk: 'survivalist' }), 31)
  })
  it('asks for the right tool level on weapon upgrades', () => {
    const p = new Play({ ...make(), parts: 100, pills: 50 })
    const weapon = p.s.guns[0].uid
    refused(() => p.do({ type: 'upgradeGun', weapon, path: 'rate' }).do({ type: 'upgradeGun', weapon, path: 'rate' }), 40)
    p.do({ type: 'buyPerk', perk: 'workbench' })
    expect(toolLevel(p.s)).toBe(2)
    p.do({ type: 'upgradeGun', weapon, path: 'rate' })
    expect([gunStats(p.s.guns[0]).rate, p.s.parts]).toEqual([3, 30])
  })
  it('lets Resilience reroll a failure, up to the daily limit', () => {
    const start = { ...make(), perks: { resilience: 1 } }
    const p = new Play(start).take(gmCheck(start, { skill: 'aiming', difficulty: 'difficult', reason: '' }, []))
    p.roll([2])
    expect(p.step).toMatchObject({ rerolls: ['resilience'], narrate: false })
    p.take(resolveRoll(p.s, p.step.roll!, { decision: 'resilience' }, [], dice()))
    expect(p.roll([3]).step).toMatchObject({ outcome: { success: false }, narrate: true })
    expect(p.s.rerolls).toEqual({ day: 1, used: 1 })
  })
})

describe('searching, p. 104–107', () => {
  const zone = { name: 'Apotek', loot: 'normal' as const, theme: 'medical' as const, dark: false, spores: false, safe: false, attempts: 1 }
  it('keeps the difficulty of a place once it is set', () => {
    const s = gmZone(make(), zone, [])
    expect(gmZone(s, { ...zone, loot: 'impossible' }, [])).toBe(s)
  })
  it('finds one item, two on a critical, and then the place is empty', () => {
    const start = () => new Play(gmZone(make(), zone, [])).do({ type: 'scavenge' })
    expect(start().roll([6], [4]).s.materials.alcohol).toBe(1)
    const p = start().roll([10], [1, 2, 5])
    expect([p.s.pills, p.s.materials.rag]).toEqual([106, 1])
    refused(() => p.do({ type: 'scavenge' }), 104)
    expect(start().roll([5]).step.outcome!.success).toBe(false)
  })
  it('rolls the number of attempts only with the optional rule', () => {
    const p = new Play(gmZone(make(), zone, ['lootAttempts']), ['lootAttempts']).do({ type: 'scavenge' })
    expect(p.step.roll!.purpose.t).toBe('attempts')
    expect(p.roll([7]).s.zone!.attempts).toBe(2)
  })
  it('gives disadvantage in the dark without a flashlight', () => {
    const s = gmZone(make(), { ...zone, dark: true }, [])
    expect(new Play(s).do({ type: 'scavenge' }).step.roll!.keep).toBe('sum')
    const p = new Play({ ...s, worn: [] }).do({ type: 'scavenge' })
    expect(p.step.roll).toMatchObject({ keep: 'low', dice: [10, 10] })
    expect(p.roll([9, 2]).step.outcome).toMatchObject({ natural: 2, success: false })
  })
})

describe('ammunition and crafting', () => {
  it('moves rounds from the reserve and never invents any', () => {
    const s = make()
    s.ammo['9mm'] = 3
    s.guns[0].loaded = 1
    const p = new Play(s).do({ type: 'reload' })
    expect([p.s.guns[0].loaded, p.s.ammo['9mm']]).toEqual([4, 0])
    refused(() => p.do({ type: 'reload' }), 40)
  })
  it('loads two revolver rounds per action in combat', () => {
    const s = make({ tier: 'capable', weapons: { melee: 'pipe', short: 'revolver' } })
    s.ammo['.357'] = 6
    s.guns[1].loaded = 0
    expect(new Play(s).meet('thug', {}, 1).do({ type: 'reload' }).s.guns[1].loaded).toBe(2)
    expect(new Play(s).do({ type: 'reload' }).s.guns[1].loaded).toBe(6)
  })
  it('uses the exact materials and stops at three', () => {
    const s = make()
    Object.assign(s.materials, { rag: 4, alcohol: 4 })
    const p = new Play(s)
    for (let i = 0; i < 3; i++) p.do({ type: 'craft', item: 'molotov' })
    expect([p.s.throwables.molotov, p.s.materials.rag, p.s.materials.alcohol]).toEqual([3, 1, 1])
    refused(() => p.do({ type: 'craft', item: 'molotov' }), 25)
    refused(() => p.do({ type: 'craft', item: 'shiv' }), 108)
  })
  it('heals 10 + the Medicine check, never above the maximum', () => {
    const p = new Play({ ...make(), health: 5, kits: 2 }).do({ type: 'useKit' }).roll([5])
    expect([p.s.health, p.s.kits]).toEqual([22, 1])
    expect(p.do({ type: 'useKit' }).roll([5]).s.health).toBe(25)
  })
})

describe('combat, p. 77–86', () => {
  it('plays a round: shoot, then dodge, then the next round', () => {
    const p = new Play(make()).meet('thug', {}, 1)
    p.do({ type: 'attack', target: p.enemy.uid })
    expect(p.s.guns[0].loaded).toBe(6)
    p.roll([6])
    expect(p.step.roll!.dice).toEqual([8, 6])
    p.roll([4, 2])
    expect(p.enemy.health).toBe(6)
    p.do({ type: 'endTurn' })
    expect(p.s.encounter).toMatchObject({ phase: 'react' })
    refused(() => p.do({ type: 'attack', target: p.enemy.uid }), 77)
    p.do({ type: 'react', how: 'dodge' }).roll([5])
    expect(p.s.encounter).toMatchObject({ phase: 'player', round: 2, actions: 1 })
    expect(p.s.health).toBe(25)
  })
  it('allows one action per round', () => {
    const p = new Play(make()).meet('thug', {}, 1)
    p.do({ type: 'attack', target: p.enemy.uid }).roll([2])
    refused(() => p.do({ type: 'attack', target: p.enemy.uid }), 78)
  })
  it('lets the player choose doubled or maximum damage on a critical', () => {
    const start = () => { const p = new Play(make()).meet('soldier', {}, 1); return p.do({ type: 'attack', target: p.enemy.uid }).roll([10]) }
    refused(() => start().roll([4, 2]), 83)
    expect(start().roll([4, 2], [8, 4], { choice: 'double' }).enemy.health).toBe(30)
    const max = start()
    expect(max.take(resolveRoll(max.s, max.step.roll!, { choice: 'max' }, [], dice(1, 1))).enemy.health).toBe(18)
  })
  it('breaks a melee weapon on a natural 1 and wears it on hits', () => {
    const p = new Play(make()).do({ type: 'draw', weapon: 'i1' }).meet('brawler', {}, 1)
    p.do({ type: 'move', to: 'engage', target: p.enemy.uid }).do({ type: 'attack', target: p.enemy.uid })
    expect(p.roll([5]).s.melee[0].durability).toBe(2)
    const q = new Play(make()).do({ type: 'draw', weapon: 'i1' }).meet('brawler', {}, 1)
    q.do({ type: 'move', to: 'engage', target: q.enemy.uid }).do({ type: 'attack', target: q.enemy.uid }).roll([1])
    expect([q.s.melee, q.s.active]).toEqual([[], 'unarmed'])
  })
  it('combines melee attackers into one harder dodge', () => {
    const p = new Play(make()).take(gmEncounter(make(), { enemies: [{ type: 'runner', count: 3 }], awareness: 'detected', distance: 'near', initiator: 'enemy', cover: 0, cluster: 0 }, [], dice(1, 1, 1)))
    p.do({ type: 'react', how: 'dodge' })
    expect(p.step.roll!.purpose).toMatchObject({ t: 'dodge', dc: 9 })
    refused(() => p.do({ type: 'react', how: 'grapple' }), 77)
  })
  it('gives cover only against shots', () => {
    const p = new Play(make()).meet('security', { cover: 3 }, 1).do({ type: 'move', to: 'cover' }).do({ type: 'endTurn' }).do({ type: 'react', how: 'dodge' })
    expect(p.step.roll!.bonus).toContainEqual({ label: ['Skydd', 'Cover'], value: 3 })
  })
  it('goes to 0 first and dies on the next damage', () => {
    const p = new Play({ ...make(), health: 3 }).meet('thug', { initiator: 'enemy' }, 1).do({ type: 'react', how: 'dodge' }).roll([2], [5])
    expect([p.s.health, p.s.dead]).toEqual([0, false])
    p.do({ type: 'endTurn' }).do({ type: 'react', how: 'dodge' }).roll([2], [1])
    expect(p.s.dead).toBe(true)
    refused(() => p.do({ type: 'scavenge' }), 86)
  })
  it('doubles the damage on a natural 1 dodge', () => {
    const p = new Play(make()).meet('thug', { initiator: 'enemy' }, 1).do({ type: 'react', how: 'dodge' }).roll([1], [5])
    expect(p.s.health).toBe(15)
  })
  it('subtracts armor and helmet from damage', () => {
    const p = new Play({ ...make(), worn: ['bodyArmor', 'helmet'] }).meet('thug', { initiator: 'enemy' }, 1).do({ type: 'react', how: 'dodge' }).roll([2], [8, 3, 2])
    expect(p.s.health).toBe(22)
  })
  it('rolls on the wound chart when a human deals 30 or more', () => {
    const p = new Play({ ...make(), perks: { life: 3 }, health: 100 }).meet('psycho', { initiator: 'enemy' }, 1).do({ type: 'react', how: 'dodge' }).roll([2], [20, 15, 2])
    expect([p.s.health, p.s.wounds]).toEqual([65, ['fracturedWrist']])
  })
  it('offers the shiv when an infected gets through', () => {
    const p = new Play({ ...make(), shivs: 1 }).meet('clicker', { initiator: 'enemy' }, 1).do({ type: 'react', how: 'dodge' }).roll([2])
    expect(p.s.encounter!.phase).toBe('shiv')
    p.do({ type: 'shiv', use: true })
    expect([p.s.encounter, p.s.shivs, p.s.health]).toEqual([null, 0, 25])
  })
  it('checks for a bite at 0 health', () => {
    const p = new Play({ ...make(), health: 1 }).meet('runner', { initiator: 'enemy' }, 1).do({ type: 'react', how: 'dodge' }).roll([2], [3, 3, 3, 1, 7])
    expect(p.s.infection).toMatchObject({ tier: 2, place: ['handen', 'hand'] })
  })
  it('gives a free attack when leaving arm\'s length, then the turn goes on', () => {
    const p = new Play(make()).meet('thug', {}, 1)
    p.do({ type: 'move', to: 'engage', target: p.enemy.uid }).do({ type: 'attack', target: p.enemy.uid }).roll([2]).do({ type: 'endTurn' }).do({ type: 'react', how: 'dodge' }).roll([9])
    p.do({ type: 'move', to: 'away' })
    expect(p.s.encounter).toMatchObject({ phase: 'react' })
    p.do({ type: 'react', how: 'dodge' }).roll([9])
    expect(p.s.encounter).toMatchObject({ phase: 'player', round: 2, moved: true, actions: 1 })
  })
  it('drops the weapon and gear of humans, but nothing from infected', () => {
    const p = new Play(make()).meet('drifter', {}, 1)
    p.s.encounter!.enemies[0].health = 1
    p.do({ type: 'attack', target: p.enemy.uid }).roll([9]).roll([1, 1])
    expect(p.s.encounter).toBeNull()
    p.do({ type: 'loot', body: p.s.bodies[0].uid }, 2, 3)
    expect([p.s.guns.map((g) => [g.id, g.loaded]), p.s.gear, p.s.ammo['.308']]).toEqual([[['pistol', 6], ['hunting-rifle', 0]], ['flashlight', 'gasMask'], 3])
  })
})

describe('stealth, p. 81', () => {
  it('kills silently with a shiv from behind', () => {
    const p = new Play({ ...make(), shivs: 1 }).meet('clicker', { awareness: 'undetected' }, 1)
    refused(() => p.do({ type: 'stealthKill', target: p.enemy.uid }), 81)
    p.do({ type: 'sneak', target: p.enemy.uid }).roll([9]).do({ type: 'stealthKill', target: p.enemy.uid })
    expect(p.s.encounter).toBeNull()
  })
  it('makes humans alert first, but infected attack at once', () => {
    expect(new Play(make()).meet('thug', { awareness: 'undetected' }, 1).do({ type: 'sneak' }).roll([2]).s.encounter!.awareness).toBe('alert')
    expect(new Play(make()).meet('runner', { awareness: 'undetected' }, 1).do({ type: 'sneak' }).roll([2]).s.encounter!.awareness).toBe('detected')
  })
})

describe('optional and house rules are off until chosen', () => {
  it('doubles damage in Grounded only', () => {
    const hit = (rules: string[]) => new Play(make(), rules).meet('thug', { initiator: 'enemy' }, 1).do({ type: 'react', how: 'dodge' }).roll([2], [5]).s.health
    expect([hit([]), hit(['grounded'])]).toEqual([20, 15])
  })
  it('rescues once, only with the house rule', () => {
    const end = (rules: string[]) => new Play({ ...make(), health: 0, parts: 9 }, rules).meet('thug', { initiator: 'enemy' }, 1).do({ type: 'react', how: 'dodge' }).roll([2], [5]).s
    expect(end([]).dead).toBe(true)
    expect(end(['soloRescue'])).toMatchObject({ dead: false, health: 1, parts: 0, rescued: true })
  })
  it('needs company to boost', () => {
    refused(() => gmBoost(make(), { difficulty: 'easy', lift: false, ally: false }, []), 80)
    expect(gmBoost(make(), { difficulty: 'easy', lift: false, ally: false }, ['soloHelper'], dice(5)).roll).not.toBeNull()
  })
  it('infects after three turns of spores without a mask, p. 111', () => {
    let s = gmZone(make(), { name: 'Tunnel', loot: 'easy', theme: 'general', dark: false, spores: true, safe: false, attempts: 1 }, [])
    for (let i = 0; i < 3; i++) s = passTurn(s, 1).state
    expect(s.infection).toBeNull()
    expect(passTurn(s, 1).state.infection).not.toBeNull()
  })
  it('breathes the spores once per round, however many replies tell it', () => {
    const tunnel = gmZone(make(), { name: 'Tunnel', loot: 'easy', theme: 'general', dark: false, spores: true, safe: false, attempts: 1 }, [])
    let s = gmEncounter(tunnel, { enemies: [{ type: 'thug', count: 1 }], awareness: 'detected', distance: 'far', initiator: 'player', cover: 0, cluster: 0 }, []).state
    for (let i = 0; i < 3; i++) s = passTurn(s, 1).state
    expect(s.sporeTurns).toBe(1)
    s.encounter!.round++
    expect(passTurn(s, 1).state.sporeTurns).toBe(2)
  })
})

describe('the tables hold together', () => {
  it('has valid dice, pages and references everywhere', () => {
    for (const gun of GUNS) { parseDice(gun.damage); expect(gun.page).toBeGreaterThan(39) }
    for (const weapon of MELEE) parseDice(weapon.damage)
    for (const enemy of ENEMIES) for (const attack of enemy.attacks) if (attack.damage) parseDice(attack.damage)
    expect(new Set(ENEMIES.map((e) => e.id)).size).toBe(ENEMIES.length)
    expect(new Set(PERKS.map((x) => x.id)).size).toBe(PERKS.length)
    expect(Object.fromEntries(Object.entries(LOOT).map(([k, v]) => [k, v.length]))).toEqual({ general: 20, medical: 8, goods: 12, consumables: 6, utility: 12, crafting: 8, military: 10 })
    expect(SKILLS).toHaveLength(8)
  })
  // Slow on a busy CI machine, so it gets more than the usual five seconds.
  it('never breaks the state in thousands of random fights', { timeout: 20_000 }, () => {
    let seed = 7
    const rng: Rng = (sides) => { seed = (seed * 48271) % 2147483647; return (seed % sides) + 1 }
    for (let game = 0; game < 400; game++) {
      let s: Survivor = { ...make({ tier: 'veteran', weapons: { melee: 'axe', long: GUNS.filter((g) => g.size === 'long')[game % 10].id, short: 'pistol' } }), health: 100, perks: { life: 3, fighter: game % 4, fury: 1, resilience: 1 }, shivs: 1, kits: 1, bottleBrick: 'brick' }
      s.throwables.molotov = 2
      let step = gmEncounter(s, { enemies: [{ type: ENEMIES[game % ENEMIES.length].id, count: 1 + (game % 3) }], awareness: (['detected', 'undetected', 'alert'] as const)[game % 3], distance: 'near', initiator: 'enemy', cover: 2, cluster: 1 }, [], rng)
      for (let i = 0; i < 60; i++) {
        s = step.state
        for (const n of [s.health, s.kits, s.shivs, s.pills, s.parts, ...Object.values(s.ammo), ...s.guns.map((g) => g.loaded)]) expect(n >= 0 && Number.isFinite(n)).toBe(true)
        if (step.roll) { step = resolveRoll(s, step.roll, step.rerolls ? { decision: 'keep' } : { naturals: step.roll.dice.map(rng), choice: 'double' }, [], rng); continue }
        if (s.dead || !s.encounter) break
        const target = s.encounter.enemies.find((e) => e.health > 0)!.uid
        const options: Action[] = s.encounter.phase === 'react' ? [{ type: 'react', how: 'counter' }, { type: 'react', how: 'grapple' }, { type: 'react', how: 'dodge' }] : s.encounter.phase === 'shiv' ? [{ type: 'shiv', use: rng(2) === 1 }]
          : [{ type: 'attack', target, weapon: [...s.guns, ...s.melee][rng(3) - 1]?.uid }, { type: 'move', to: 'engage', target }, { type: 'move', to: 'away' }, { type: 'throw', item: 'molotov', target }, { type: 'throw', item: 'brick', target }, { type: 'useKit' }, { type: 'reload' }, { type: 'hide' }, { type: 'sneak' }, { type: 'escape' }, { type: 'endTurn' }]
        const start = s.encounter.phase === 'player' ? rng(options.length) - 1 : 0
        let next: Step | null = null
        for (let k = 0; k < options.length && !next; k++) {
          try { next = perform(s, options[(start + k) % options.length], [], rng) } catch (error) { if (!(error instanceof RuleError)) throw error }
        }
        if (!next) throw new Error(`Stuck: ${JSON.stringify(s.encounter)}`)
        step = next
      }
    }
  // Slow on CI machines, where the default of 5 seconds is not always enough.
  }, 30_000)
})
