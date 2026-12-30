import { beforeEach, describe, expect, it } from 'vitest'
import type { GameView } from '@/games/last-standing/view'
import { newCasts } from '@/hooks/useGame'
import { detectRollTarget } from '@/lib/narrative'
import { spokenText } from '@/components/dice/words'
import { isHeld, useDiceStore, whenSettled, type Cast } from './diceStore'

const store = () => useDiceStore.getState()
let n = 0
const cast = (over: Partial<Cast> = {}): Cast => ({ id: `t${n++}`, title: ['Smyga', 'Stealth'], dice: [{ sides: 20, value: 13, counts: true }], bonus: [], total: 13, success: null, crit: null, ...over })
beforeEach(() => store().open('A'))

describe('the queue', () => {
  it('shows each saved roll once, however often it arrives', () => {
    const one = cast()
    expect(store().present('A', [one])).toBe(true)
    expect(store().present('A', [one])).toBe(false)
    store().settle(one.id)
    store().finish(one.id)
    expect(store().present('A', [one])).toBe(false)
    expect(store().current).toBeNull()
    // The same value under another id is another roll.
    expect(store().present('A', [cast()])).toBe(true)
  })
  it('keeps attack and damage apart, in order, and holds the page until both are told', async () => {
    const [attack, damage] = [cast(), cast()]
    store().present('A', [attack, damage])
    let free = false
    void whenSettled().then(() => { free = true })
    store().settle(attack.id)
    await Promise.resolve()
    expect([isHeld(store()), free]).toEqual([true, false])
    store().finish(attack.id)
    expect(store().current?.id).toBe(damage.id)
    store().settle(damage.id)
    await Promise.resolve()
    expect([isHeld(store()), free]).toEqual([false, true])
  })
  it('never holds the page when nothing can be shown, and lets go when the page is left', async () => {
    expect(store().present('B', [cast()])).toBe(false)
    await whenSettled()
    store().present('A', [cast(), cast()])
    const wait = whenSettled()
    store().close('A')
    await wait
    expect(store()).toMatchObject({ campaignId: null, current: null, queue: [] })
  })
  it('limits rolls the app makes on its own, never those of the player', () => {
    store().present('A', [...Array.from({ length: 10 }, () => cast({ auto: true })), cast(), cast()])
    expect(store().queue.length + 1).toBe(6)
  })
})

it('takes only what is new in the log, with the id it was saved under', () => {
  const roll = { title: ['x', 'x'], dice: [{ sides: 10, value: 7, counts: true }], bonus: [], total: 7, success: true, crit: null }
  const view = (...log: object[]) => ({ log }) as unknown as GameView
  const old = { id: 'a', facts: [], outcome: { cast: roll } }
  const fresh = { id: 'b', facts: [{ throws: [{ ...roll, total: 3 }] }, {}], outcome: { cast: roll } }
  expect(newCasts(view(old), view(old, fresh)).map((c) => [c.id, c.total])).toEqual([['b:0', 7], ['b:1', 3]])
  // The first look at a game is history.
  expect(newCasts(null, view(old, fresh))).toEqual([])
})

it('reads the number to reach only when the request itself says it', () => {
  expect(detectRollTarget('Make a DC 15 Stealth check.')).toBe(15)
  expect(detectRollTarget('Make a Dexterity (Stealth) check (DC 12).')).toBe(12)
  expect(detectRollTarget('Make a Stealth check. The other door was DC 20.')).toBeNull()
  expect(detectRollTarget('The lock was DC 20.')).toBeNull()
})

it('tells a screen reader everything once, in the chosen language', () => {
  const pair = cast({ dice: [{ sides: 20, value: 7, counts: false }, { sides: 20, value: 18, counts: true }], bonus: [{ label: ['Smidighet', 'Dexterity'], value: 3 }], total: 21, success: true })
  expect(spokenText(pair)).toEqual(['Smyga. Du slog 7, 18. 18 räknas. 18 + 3 = 21. Lyckat.', 'Stealth. You rolled 7, 18. 18 counts. 18 + 3 = 21. Success.'])
  const damage = cast({ dice: [{ sides: 8, value: 5, counts: true }, { sides: 6, value: 3, counts: true }], total: 8 })
  expect(spokenText(damage)[0]).toBe('Smyga. Du slog 5, 3. 5 + 3 = 8.')
})
