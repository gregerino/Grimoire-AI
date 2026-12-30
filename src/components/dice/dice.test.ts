import { Matrix4, Quaternion, Vector3 } from 'three'
import { describe, expect, it } from 'vitest'
import { DICE, type Throw } from '@/games/dice'
import { pathOf, poseAt, restingTurn } from './motion'
import { bodyOf } from './scene'
import { cross, dot, label, shapeOf } from './shapes'
import { gridOf, seeded } from './skins'
import { layoutOf, sumOf, timesOf } from './timeline'

const every = DICE.flatMap((kind) => Array.from({ length: kind }, (_, i) => [kind, i + 1] as const))
const v = (a: readonly number[]) => new Vector3(a[0], a[1], a[2])

describe('the bodies', () => {
  it.each(DICE)('D%i has each value once, on flat sides that point outward', (kind) => {
    const { sides } = shapeOf(kind)
    expect(sides.map((s) => s.value)).toEqual(Array.from({ length: kind }, (_, i) => i + 1))
    for (const s of sides) {
      expect(dot(s.normal, s.up)).toBeCloseTo(0, 6)
      expect(dot(s.normal, s.center)).toBeGreaterThan(0)
      for (const p of s.corners) expect(dot(s.normal, p)).toBeCloseTo(dot(s.normal, s.center), 6)
      expect(s.inner).toBeGreaterThan(0.2)
    }
  })
  it.each([6, 8, 10, 12, 20])('opposite sides of a D%i add up to one more than its highest', (kind) => {
    const { sides } = shapeOf(kind)
    for (const s of sides) expect(sides.find((o) => dot(o.normal, s.normal) < -0.9999)!.value).toBe(kind + 1 - s.value)
  })
  it('tells 6 from 9, and shows the highest on a D10 as 10', () => {
    expect(label(20, 6).line && label(20, 9).line && label(10, 6).line).toBe(true)
    expect(label(6, 6).line).toBe(false)
    expect(label(10, 10).text).toBe('10')
  })
})

describe('the side that is shown', () => {
  it.each(every)('D%i lands on %i with the number upright toward the player', (kind, value) => {
    const turn = restingTurn(kind, value)
    const facing = (s: { normal: readonly number[] }) => v(s.normal).applyQuaternion(turn).z
    const { sides } = shapeOf(kind)
    const best = [...sides].sort((a, b) => facing(b) - facing(a))
    expect(best[0].value).toBe(value)
    expect(facing(best[0])).toBeGreaterThan(0.96)
    expect(facing(best[0]) - facing(best[1])).toBeGreaterThan(0.1)
    const up = v(best[0].up).applyQuaternion(turn)
    expect(up.y).toBeGreaterThan(0.96)
    expect(Math.abs(up.x)).toBeLessThan(0.1)
    const right = v(cross(best[0].up, best[0].normal)).applyQuaternion(turn)
    expect(right.x).toBeGreaterThan(0.96) // not mirrored
  })

  it.each(every)('the drawn body of a D%i has the picture of %i on that side, the right way up', (kind, value) => {
    const body = bodyOf(kind)
    const [at, uv, normal] = [body.getAttribute('position'), body.getAttribute('uv'), body.getAttribute('normal')]
    const side = shapeOf(kind).sides[value - 1]
    const grid = gridOf(kind)
    const [column, row] = [(value - 1) % grid, Math.floor((value - 1) / grid)]
    let seen = 0
    for (let i = 0; i < body.groups[0].count; i++) {
      if (dot([normal.getX(i), normal.getY(i), normal.getZ(i)], side.normal) < 0.9999) continue
      seen++
      // Where the corner is on the sheet, in the cell of this value.
      const x = uv.getX(i) * grid - column - 0.5
      const y = (1 - uv.getY(i)) * grid - row - 0.5
      expect(Math.max(Math.abs(x), Math.abs(y))).toBeLessThan(0.5)
      const d = v([at.getX(i), at.getY(i), at.getZ(i)]).sub(v(side.center)).applyQuaternion(restingTurn(kind, value))
      // Up on the sheet is up on the screen, right is right.
      if (Math.abs(d.y) > 0.2) expect(Math.sign(-y)).toBe(Math.sign(d.y))
      if (Math.abs(d.x) > 0.2) expect(Math.sign(x)).toBe(Math.sign(d.x))
    }
    expect(seen).toBeGreaterThanOrEqual(3)
  })
})

describe('the way there', () => {
  it.each(DICE)('a D%i never jumps, and slows down into the side it was given', (kind) => {
    for (let seed = 1; seed <= 12; seed++) {
      const path = pathOf(kind, kind, seeded(seed))
      let before = poseAt(path, 0)
      for (let i = 1; i <= 500; i++) {
        const now = poseAt(path, i / 500)
        expect(before.turn.angleTo(now.turn)).toBeLessThan(0.12)
        expect(Math.abs(before.lift - now.lift)).toBeLessThan(0.08)
        expect(Math.abs(before.x - now.x)).toBeLessThan(0.02)
        expect(now.lift).toBeGreaterThanOrEqual(-1e-9)
        before = now
      }
      expect(poseAt(path, 0.9999).turn.angleTo(restingTurn(kind, kind))).toBeLessThan(0.01)
      expect(poseAt(path, 1).turn.angleTo(restingTurn(kind, kind))).toBeLessThan(1e-6)
    }
  })
  it('takes different ways to the same value', () => {
    const [a, b] = [poseAt(pathOf(20, 13, seeded(1)), 0.2), poseAt(pathOf(20, 13, seeded(2)), 0.2)]
    expect(a.turn.angleTo(b.turn)).toBeGreaterThan(0.2)
  })
  it('keeps matrices proper', () => {
    const m = new Matrix4().makeRotationFromQuaternion(new Quaternion().copy(restingTurn(10, 10)))
    expect(m.determinant()).toBeCloseTo(1, 6)
  })
})

const cast = (over: Partial<Throw>): Throw => ({ title: ['Smyga', 'Stealth'], dice: [{ sides: 20, value: 13, counts: true }], bonus: [{ label: ['Smidighet', 'Dexterity'], value: 4 }], total: 17, success: true, crit: null, ...over })

describe('times and places', () => {
  it('follows the pace that was asked for', () => {
    expect(timesOf(cast({}), 'normal', false)).toEqual({ land: 1050, sum: 1300, outcome: 1470, settle: 1470, fade: 2130, end: 2330 })
    expect(timesOf(cast({}), 'fast', false).end).toBeLessThanOrEqual(720)
    expect(timesOf(cast({ auto: true }), 'normal', false).end).toBeLessThan(1500)
    expect(timesOf(cast({}), 'normal', true)).toMatchObject({ land: 0, settle: 0 })
    // Nothing to add and no outcome: no empty pauses.
    const raw = timesOf(cast({ bonus: [], total: 13, success: null }), 'normal', false)
    expect(raw.settle).toBe(raw.land)
  })
  it('adds up only what the game has given', () => {
    expect(sumOf(cast({}))).toBe('13 + 4 = 17')
    expect(sumOf(cast({ bonus: [{ label: ['x', 'x'], value: -2 }], total: 11 }))).toBe('13 − 2 = 11')
    expect(sumOf(cast({ bonus: [], total: 13 }))).toBeNull()
    expect(sumOf(cast({ total: null }))).toBeNull()
    expect(sumOf(cast({ total: 99 }))).toBeNull()
    expect(sumOf(cast({ dice: [{ sides: 20, value: 7, counts: false }, { sides: 20, value: 18, counts: true }], bonus: [{ label: ['x', 'x'], value: 3 }], total: 21 }))).toBe('18 + 3 = 21')
    expect(sumOf(cast({ dice: [{ sides: 8, value: 5, counts: true }, { sides: 6, value: 3, counts: true }], bonus: [], total: 8, success: null }))).toBe('5 + 3 = 8')
  })
  it.each([[1440, 800], [1024, 640], [700, 400], [390, 560], [390, 250], [320, 200]])('keeps the dice on the page at %i × %i', (width, height) => {
    for (const count of [1, 2, 3, 6, 12, 40]) {
      const layout = layoutOf(Array.from({ length: count }, () => ({ sides: 6, value: 3, counts: true })), { width, height })
      expect(layout.spots.length + layout.hidden).toBe(count)
      expect(layout.spots.length).toBeGreaterThan(0)
      layout.spots.forEach((a, i) => {
        expect(a.x - a.size / 2).toBeGreaterThanOrEqual(0)
        expect(a.x + a.size / 2).toBeLessThanOrEqual(width)
        expect(a.y + a.size / 2).toBeLessThanOrEqual(height)
        expect(a.size).toBeGreaterThanOrEqual(44)
        for (const b of layout.spots.slice(i + 1)) expect(Math.abs(a.x - b.x) >= a.size || Math.abs(a.y - b.y) >= a.size).toBe(true)
      })
    }
  })
  it('makes one die large on a computer and smaller on a phone', () => {
    const die = [{ sides: 20, value: 13, counts: true }]
    const size = (width: number, height: number) => layoutOf(die, { width, height }).spots[0].size
    expect(size(1440, 800)).toBeGreaterThanOrEqual(145)
    expect(size(1440, 800)).toBeLessThanOrEqual(180)
    expect(size(390, 560)).toBeGreaterThanOrEqual(105)
    expect(size(390, 560)).toBeLessThanOrEqual(130)
  })
})
