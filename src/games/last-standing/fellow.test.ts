import { describe, expect, it } from 'vitest'
import { BIO } from './data'
import { gmEncounter, perform } from './engine'
import { boostReached, boostWith, createFellow, fellowAct, harmFellow, settleFellows, type Fellow, type FellowAction, type Outcome, type Scene } from './fellow'
import { createSurvivor, type Survivor } from './state'
import { ENEMY } from './data'

/** Dice in the order they are used. Running out, or having some left, is an error. */
const dice = (...values: number[]) => {
  const rng = (sides: number) => {
    if (values.length === 0) throw new Error(`No dice left for a D${sides}`)
    return values.shift()!
  }
  return Object.assign(rng, { left: () => values.length })
}
const creation = (name: string) => ({ journal: { name }, tier: 'novice' as const, classId: 'survivor', bio: Object.fromEntries(BIO.map((q) => [q.id, q.options[0].id])) })
const mod = (modifier: number) => ({ modifier, die: 10 as const })
const nora = (more: Partial<{ health: number }> = {}) => createFellow({
  name: 'Nora', creation: creation('Nora'),
  known: {
    health: 17, maxHealth: 25, ...more,
    skills: { brutality: mod(0), aiming: mod(1), elusive: mod(2), instinct: mod(1), scavenging: mod(1), survival: mod(1), maintenance: mod(0), medicine: mod(3) },
    gear: [{ item: 'kits' }, { item: 'flashlight' }, { item: 'pistol', loaded: 5 }, { item: '9mm', count: 4 }],
  },
}, [])
const scene = (more: Partial<Scene> = {}, f: Fellow = nora(), player: Partial<Survivor> = {}): Scene =>
  ({ player: { ...createSurvivor(creation('Marcus'), []), health: 12, ...player }, roll: null, fellows: { nora: f }, secrets: {}, rules: [], now: 540, ...more })
/** A fight with runners of 20 health at some distance, where the player's side begins. */
const fight = (sc: Scene, type = 'runner', count = 1, cover: 0 | 1 | 2 | 3 = 0) => {
  const { state } = gmEncounter(sc.player, { enemies: [{ type, count }], awareness: 'detected', distance: 'near', initiator: 'player', cover, cluster: 0 }, [], () => 6)
  for (const e of state.encounter!.enemies) Object.assign(e, { health: 20, maxHealth: 20 })
  return { ...sc, player: state }
}
const enemies = (sc: Scene) => sc.player.encounter!.enemies
const act = (sc: Scene, action: FellowAction, ...values: number[]) => {
  const rng = dice(...values)
  const out = fellowAct(sc, 'nora', action, rng)
  expect(rng.left()).toBe(0)
  return out
}
const shoot = (sc: Scene, ...values: number[]) => act(sc, { type: 'attack', target: enemies(sc)[0].uid }, ...values)
const words = (out: Outcome) => JSON.stringify(out.events.map(({ kind, title, facts, success }) => ({ kind, title, facts, success })))
/** Nora is attacked by the runners now, without the player ending a turn. */
const attacked = (sc: Scene, ...values: number[]) => {
  const next = structuredClone(sc)
  const uids = enemies(next).map((e) => e.uid)
  next.player.encounter!.others = uids.map((x) => ({ prey: 'nora', enemies: [x], attack: ENEMY.get(enemies(next)[0].type)!.attacks[0] }))
  const rng = dice(...values)
  const out = settleFellows(next, rng)
  expect(rng.left()).toBe(0)
  return out
}

describe('a companion with their own numbers', () => {
  it('keeps what is known and gets nothing for joining', () => {
    const f = nora()
    expect(f).toMatchObject({ maxHealth: 25, skills: { medicine: { modifier: 3, die: 10 } }, body: { health: 17, kits: 1, pills: 0, parts: 0 } })
    expect(f.body.guns).toMatchObject([{ id: 'pistol', loaded: 5 }])
    expect(f.body.ammo['9mm']).toBe(4)
    expect(createFellow({ name: 'Ny', creation: creation('Ny') }, []).body).toMatchObject({ health: 25, guns: [], melee: [], kits: 0, pills: 0 })
  })
  it('shoots with their own bullets', () => {
    const out = shoot(fight(scene()), 7, 5, 4)
    expect(enemies(out.scene)[0].health).toBe(11)
    expect(out.scene.fellows.nora.body.guns[0].loaded).toBe(4)
    expect(out.scene.fellows.nora.body.ammo['9mm']).toBe(4)
    expect(out.scene.player.guns).toEqual(scene().player.guns)
    expect(out.events[0]).toMatchObject({ kind: 'attack', actor: 'nora', success: true })
    expect(words(out)).toContain('T10: 7 + 1 = 8')
  })
  it('spends the bullet on a miss, and reloads when empty', () => {
    const out = shoot(fight(scene()), 3)
    expect(enemies(out.scene)[0].health).toBe(20)
    expect(out.scene.fellows.nora.body.guns[0].loaded).toBe(4)
    const empty = fight(scene())
    empty.fellows.nora.body.guns[0].loaded = 0
    expect(() => shoot(empty)).toThrow(/reloaded/)
    const loaded = act(empty, { type: 'reload' })
    expect(loaded.scene.fellows.nora.body).toMatchObject({ guns: [{ loaded: 4 }], ammo: { '9mm': 0 } })
    expect(() => shoot(loaded.scene)).toThrow(/already acted/)
  })
  it('acts once a round, and never while an attack on the player waits', () => {
    const once = shoot(fight(scene()), 3).scene
    expect(() => shoot(once)).toThrow(/already acted/)
    const waiting = fight(scene())
    waiting.player.encounter!.phase = 'react'
    expect(() => shoot(waiting)).toThrow(/settled first/)
  })
  it('chooses on a natural maximum and says which', () => {
    const doubled = shoot(fight(scene()), 10, 2, 3)
    expect(enemies(doubled.scene)[0].health).toBe(10)
    expect(words(doubled)).toContain('dubbel skada')
    const sure = fight(scene())
    enemies(sure)[0].health = 14
    const killed = shoot(sure, 10)
    expect(words(killed)).toContain('högsta skada')
    expect(killed.scene.player.encounter).toBeNull()
  })
  it('hurts themselves with a natural one, and breaks a melee weapon', () => {
    expect(shoot(fight(scene()), 1, 6).scene.fellows.nora.body.health).toBe(11)
    const sc = fight(scene())
    sc.fellows.nora.body.guns = []
    sc.fellows.nora.body.melee = [{ uid: 'm1', id: 'bat', slot: 'melee', durability: 3, bladed: false }]
    sc.fellows.nora.body.active = 'm1'
    expect(shoot(sc, 1).scene.fellows.nora.body).toMatchObject({ melee: [], active: 'unarmed' })
  })
})

describe('treatment', () => {
  const treat = (sc: Scene, ...values: number[]) => act(sc, { type: 'treat', target: 'player' }, ...values)
  it.each([['a roll of five', 5, 10, 25, true], ['a natural one', 1, 10, 12, false], ['a natural ten', 10, 10, 25, true], ['a natural twelve', 12, 12, 25, true]] as const)('%s', (_name, natural, die, health, ok) => {
    const f = nora()
    f.skills.medicine.die = die
    const out = treat(scene({}, f), natural)
    expect(out.scene.player.health).toBe(health)
    expect(out.scene.fellows.nora.body.kits).toBe(0)
    expect(out.events[0].success).toBe(ok)
  })
  it('shows the whole calculation and doubles before the ceiling', () => {
    expect(words(treat(scene(), 5))).toContain('10 + (T10: 5 + 3 = 8) = 18')
    expect(words(treat(scene(), 5))).toContain('Du får tillbaka 13 hälsa')
    expect(words(treat(scene(), 10))).toContain('× 2 = 46')
    // Ten is not the highest on a D12.
    const f = nora()
    f.skills.medicine.die = 12
    expect(words(treat(scene({}, f), 10))).toContain(') = 23')
  })
  it('uses the last kit once', () => {
    expect(() => treat(treat(scene({}, nora(), { health: 1 }), 2).scene)).toThrow(/no first aid kit/)
  })
  it('cannot reach someone who is not here', () => {
    expect(() => act(scene(), { type: 'treat', target: 'tess' })).toThrow(/not here/)
  })
  it('can use the kit of the one who is hurt, and wakes the player', () => {
    const f = nora()
    f.body.kits = 0
    const out = act(scene({}, f, { health: 0, kits: 1 }), { type: 'treat', target: 'player', kit: 'theirs' }, 2)
    expect(out.scene.player).toMatchObject({ health: 15, kits: 0 })
  })
  it('lets the player treat a companion who is down', () => {
    const sc = fight(scene({}, nora({ health: 0 }), { kits: 1 }))
    const out = fellowAct(sc, 'player', { type: 'treat', target: 'nora' }, dice(5))
    expect(out.scene.fellows.nora.body.health).toBeGreaterThan(0)
    expect(out.scene.player.encounter!.actions).toBe(0)
  })
})

describe('being attacked', () => {
  it('rolls Elusive against the Dodge difficulty', () => {
    const safe = attacked(fight(scene()), 5)
    expect(safe.scene.fellows.nora.body.health).toBe(17)
    expect(words(safe)).toContain('undviker')
    expect(attacked(fight(scene()), 4, 1, 2, 3).scene.fellows.nora.body.health).toBe(11)
  })
  it('meets several with one roll, one harder for each', () => {
    expect(attacked(fight(scene(), 'runner', 2), 6).scene.fellows.nora.body.health).toBe(17)
    expect(attacked(fight(scene(), 'runner', 2), 5, 1, 1, 1, 1, 1, 1).scene.fellows.nora.body.health).toBe(11)
  })
  it('has cover only against shots, and only while in it', () => {
    const shots = (sc: Scene, ...values: number[]) => attacked(sc, ...values).scene.fellows.nora.body.health
    const covered = act(fight(scene(), 'scavenger', 1, 2), { type: 'move', to: 'cover' }).scene
    const needed = ENEMY.get('scavenger')!.dodge - 2
    expect(shots(covered, needed - 2)).toBe(17)
    expect(shots(fight(scene(), 'scavenger', 1, 2), needed - 2, 4)).toBe(13)
    const biting = fight(scene())
    biting.fellows.nora.cover = 3
    expect(shots(biting, 4, 1, 1, 1)).toBe(14)
  })
  it('takes double damage after a natural one', () => {
    expect(attacked(fight(scene()), 1, 1, 1, 1).scene.fellows.nora.body.health).toBe(11)
  })
  it('gives a free attack when leaving an arm\'s length', () => {
    const sc = fight(scene())
    sc.fellows.nora.close = enemies(sc)[0].uid
    const out = act(sc, { type: 'move', to: 'away' }, 2, 1, 1, 1)
    expect(out.scene.fellows.nora).toMatchObject({ close: null, body: { health: 14 } })
  })
  it('gets the wound chart after thirty damage from a person, but not from the infected', () => {
    const run = (by: string, ...values: number[]) => {
      const sc = scene({}, { ...nora(), maxHealth: 100 })
      sc.fellows.nora.body.health = 60
      const out = harmFellow(sc, 'nora', 30, ['', ''], dice(...values), ENEMY.get(by)!)
      return out.scene.fellows.nora.body.wounds
    }
    expect(run('runner')).toEqual([])
    const sc = fight(scene({}, { ...nora(), maxHealth: 100 }), 'scavenger')
    sc.fellows.nora.body.health = 90
    // 1d12 twice over cannot reach thirty, so the armor-free maximum is doubled by Grounded.
    sc.rules = ['grounded']
    expect(attacked(sc, 1, 12, 1).scene.fellows.nora.body.wounds).toEqual(['penetrating'])
  })
  it('turns on whoever struck it, and the player is left alone', () => {
    const hit = shoot(fight(scene()), 7, 1, 1).scene
    const after = perform(hit.player, { type: 'endTurn' }, [], () => 1).state
    expect(after.encounter).toMatchObject({ phase: 'player', round: 2, incoming: [], others: [{ prey: 'nora' }] })
    const settled = settleFellows({ ...hit, player: after }, dice(9))
    expect(settled.scene.player.encounter!.others).toBeUndefined()
    // Nothing is left to answer the second time.
    expect(settleFellows(settled.scene, dice()).events).toEqual([])
  })
})

describe('at zero', () => {
  const near = (health = 1) => fight(scene({}, nora({ health })))
  it('hides a bite completely', () => {
    const bitten = attacked(near(), 2, 1, 2, 2, 1, 5, 61)
    const clean = attacked(near(), 2, 1, 2, 2, 6)
    expect(bitten.scene.fellows.nora.body).toMatchObject({ health: 0, dead: false, infection: null })
    expect(bitten.scene.secrets.nora.bite).toMatchObject({ place: ['armen', 'arm'], tier: 2, due: 540 + 120 + 60 })
    // The player reads and sees exactly the same thing in both cases.
    expect(words(bitten)).toBe(words(clean))
    expect(bitten.scene.fellows).toEqual(clean.scene.fellows)
    expect(words(bitten)).not.toMatch(/bit|bett|infek|infect|T6/i)
  })
  it('does not roll for a bite when a person does the harm', () => {
    const out = harmFellow(scene({}, nora({ health: 1 })), 'nora', 5, ['Fall', 'Fall'], dice())
    expect(out.scene).toMatchObject({ secrets: {}, fellows: { nora: { body: { health: 0, dead: false } } } })
  })
  it('keeps the deadline through treatment, and it runs out', () => {
    const bitten = attacked(near(), 2, 1, 2, 2, 1, 5, 61).scene
    bitten.player.encounter = null
    const { due } = bitten.secrets.nora.bite!
    const treated = fellowAct({ ...bitten, player: { ...bitten.player, kits: 1 } }, 'player', { type: 'treat', target: 'nora' }, dice(5)).scene
    expect(treated.secrets.nora.bite!.due).toBe(due)
    expect(settleFellows({ ...treated, now: due - 1 }, dice()).events).toEqual([])
    const turned = settleFellows({ ...treated, now: due }, dice())
    expect(turned.scene.fellows.nora.body).toMatchObject({ dead: true, infection: { tier: 2 } })
    expect(settleFellows(turned.scene, dice()).events).toEqual([])
  })
  it('is found when someone looks', () => {
    const bitten = attacked(near(), 2, 1, 2, 2, 1, 5, 61).scene
    bitten.player.encounter = null
    expect(words(fellowAct(bitten, 'player', { type: 'examine', target: 'nora' }, dice()))).toContain('armen')
    expect(words(fellowAct(scene(), 'player', { type: 'examine', target: 'nora' }, dice()))).toContain('Inget bett')
  })
  it('cannot act, and dies of new damage, once', () => {
    const down = scene({}, nora({ health: 0 }))
    expect(() => act(down, { type: 'treat', target: 'nora' })).toThrow(/cannot act/)
    const out = harmFellow(down, 'nora', 1, ['Fall', 'Fall'], dice())
    expect(out.scene.fellows.nora.body).toMatchObject({ dead: true, health: 0, kits: 1 })
    expect(harmFellow(out.scene, 'nora', 5, ['', ''], dice()).events[0].facts).toEqual([])
  })
  it('gives the companion a turn when the player falls', () => {
    let sc = fight(scene({}, nora(), { health: 1 }), 'runner', 2)
    sc = settleFellows(sc, dice()).scene
    expect(sc.player.encounter!.guard).toBe('nora')
    let { state } = perform(sc.player, { type: 'endTurn' }, [], () => 1)
    // Both runners reach the player, who goes down without dying.
    state = { ...state, health: 0 }
    state.encounter!.incoming = [state.encounter!.incoming[0], state.encounter!.incoming[0]]
    const { state: later } = { state: { ...state, encounter: { ...state.encounter!, incoming: [], phase: 'player' as const } } }
    const next = perform(later, { type: 'endTurn' }, [], () => 1).state
    expect(next).toMatchObject({ dead: false, health: 0, encounter: { phase: 'player' } })
    expect(next.encounter!.others).toHaveLength(2)
    const saved = act(settleFellows({ ...sc, player: next }, dice(9)).scene, { type: 'treat', target: 'player' }, 5)
    expect(saved.scene.player.health).toBe(18)
  })
})

describe('doing things together', () => {
  const place = (attempts: number) => ({ zone: { name: 'Apotek', loot: 'normal' as const, theme: 'medical' as const, attempts, dark: false, spores: false, safe: false, sneakGranted: false } })
  it('shares the searches of a place', () => {
    const sc = scene({}, nora(), place(1))
    const out = act(sc, { type: 'search' }, 6, 2)
    expect(out.scene.player.zone!.attempts).toBe(0)
    expect(out.scene.fellows.nora.body.kits).toBe(2)
    expect(() => act(out.scene, { type: 'search' })).toThrow(/nothing more/)
    expect(() => perform(out.scene.player, { type: 'scavenge' }, [])).toThrow()
  })
  it('sneaks once for each group', () => {
    const { state } = gmEncounter(scene().player, { enemies: [{ type: 'runner', count: 1 }], awareness: 'undetected', distance: 'far', initiator: 'player', cover: 0, cluster: 0 }, [], () => 6)
    const sc = { ...scene(), player: state }
    const out = act(sc, { type: 'sneak' }, 6)
    expect(out.events[0].success).toBe(true)
    expect(out.scene.player.encounter!.awareness).toBe('undetected')
    expect(() => act(out.scene, { type: 'sneak' })).toThrow(/already/)
    expect(act(sc, { type: 'sneak' }, 3).scene.player.encounter!.awareness).toBe('detected')
  })
  it('adds both rolls when boosting, with the right skill for each', () => {
    const climbs = boostWith(scene(), 'nora', 'climbs', dice(6))
    expect(climbs.total).toBe(8)
    expect(boostReached(8, climbs.total, 'normal')).toBe(true)
    expect(boostWith(scene(), 'nora', 'lifts', dice(6)).total).toBe(6)
    expect(boostReached(6, 8, 'normal')).toBe(false)
  })
  it('moves things without copying them', () => {
    const out = act(scene(), { type: 'give', target: 'player', item: 'pistol' })
    expect(out.scene.fellows.nora.body.guns).toEqual([])
    expect(out.scene.player.guns.filter((g) => g.loaded === 5)).toHaveLength(1)
    const ammo = act(scene(), { type: 'give', target: 'player', item: '9mm', count: 3 })
    expect([ammo.scene.fellows.nora.body.ammo['9mm'], ammo.scene.player.ammo['9mm']]).toEqual([1, 3])
    expect(() => act(scene(), { type: 'give', target: 'player', item: '9mm', count: 5 })).toThrow(/no such thing/)
    expect(() => act(scene(), { type: 'give', target: 'player', item: 'Radio' })).toThrow(/no such thing/)
  })
  it('never changes the scene it was given', () => {
    const sc = fight(scene())
    const before = structuredClone(sc)
    shoot(sc, 7, 5, 4)
    expect(sc).toEqual(before)
  })
})
