import { act, renderHook, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { GameView } from '@/games/last-standing/view'
import * as api from '@/lib/api'
import { shouldTell, useGame, whatHappened } from './useGame'

vi.mock('@/lib/api', async (original) => ({ ...(await original<typeof api>()), getGame: vi.fn(), gameAct: vi.fn(), gameRoll: vi.fn(), gameLeave: vi.fn() }))
const view = (version: number, more: object = {}) => ({ version, pending: null, untold: false, log: [], survivor: { encounter: null, dead: false }, ...more }) as unknown as GameView
const fight = (round: number, phase = 'player') => ({ encounter: { id: 'f', awareness: 'detected', round, phase }, dead: false })

beforeEach(() => { vi.clearAllMocks(); vi.mocked(api.getGame).mockResolvedValue({ game: view(1) }) })
const start = async () => {
  const hook = renderHook(() => useGame('c', true, null))
  await waitFor(() => expect(hook.result.current.game).not.toBeNull())
  return hook
}

describe('useGame', () => {
  it('is quiet for games without a rule engine', () => {
    renderHook(() => useGame('c', false, null))
    expect(api.getGame).not.toHaveBeenCalled()
  })
  it('repeats an unsure action with the same id, and the next one with a new id', async () => {
    const { result } = await start()
    vi.mocked(api.gameAct).mockRejectedValueOnce(new TypeError('Failed to fetch')).mockResolvedValueOnce({ game: view(1) }).mockResolvedValueOnce({ game: view(2) })
    for (let i = 0; i < 3; i++) await act(async () => { await result.current.act({ type: 'scavenge' }) })
    const ids = vi.mocked(api.gameAct).mock.calls.map(([, body]) => (body as { actionId: string }).actionId)
    expect(ids[0]).toBe(ids[1])
    expect(ids[2]).not.toBe(ids[1])
  })
  it('ignores an older state that arrives late', async () => {
    const { result } = await start()
    act(() => { result.current.receive(view(5)); result.current.receive(view(3)) })
    expect(result.current.game!.version).toBe(5)
  })
  it('shows the rule and its page when the rules say no', async () => {
    const { result } = await start()
    vi.mocked(api.gameAct).mockRejectedValueOnce(new api.ApiError(422, { error: 'no', code: 'rule', text: ['Nej', 'No'], page: 41 }))
    await act(async () => { await result.current.act({ type: 'scavenge' }) })
    expect(result.current.notice).toEqual({ text: ['Nej', 'No'], page: 41 })
  })
})

describe('when the story continues', () => {
  it('after each turn in a fight, and never while a roll waits', () => {
    expect(shouldTell(view(1), view(2, { untold: true }))).toBe(true)
    expect(shouldTell(view(1), view(2, { untold: true, pending: { kind: 'roll' } }))).toBe(false)
    expect(shouldTell(view(1, { survivor: fight(1) }), view(2, { untold: true, survivor: fight(1) }))).toBe(false)
    expect(shouldTell(view(1, { survivor: fight(1) }), view(2, { untold: true, survivor: fight(2) }))).toBe(true)
    expect(shouldTell(view(1, { survivor: fight(1) }), view(2, { untold: true, survivor: fight(2, 'react') }))).toBe(false)
    expect(shouldTell(view(1, { survivor: fight(1) }), view(2, { untold: true, survivor: { ...fight(1), dead: true } }))).toBe(true)
  })
  it('when the attack is settled, without waiting for the enemies', () => {
    const settled = { untold: true, log: [{ title: ['Skada', 'Damage'], told: false, outcome: {} }] }
    const shots = (left: number) => ({ encounter: { ...fight(1).encounter, attack: { uid: 'g', left, swing: 1 } }, dead: false })
    expect(shouldTell(view(1, { survivor: fight(1) }), view(2, { ...settled, survivor: shots(0) }))).toBe(true)
    expect(shouldTell(view(1, { survivor: fight(1) }), view(2, { ...settled, survivor: shots(1) }))).toBe(false)
    expect(shouldTell(view(1, { survivor: fight(1) }), view(2, { ...settled, survivor: fight(1, 'react') }))).toBe(false)
  })
  it('names what the player did, not every roll behind it', () => {
    const log = [{ title: ['Gammalt', 'Old'], told: true }, { title: ['Skjut', 'Shoot'], told: false }, { title: ['Skada', 'Damage'], told: false, outcome: {} }]
    expect(whatHappened(view(1, { log }))).toEqual([['Skjut', 'Shoot']])
  })
})
