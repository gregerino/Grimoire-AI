import { describe, expect, it } from 'vitest'
import type { MemberView, PartyView, SurvivorCard } from '@/games/party/types'
import { addLine, canBeTold, careFor, instructions, outcome, takeBack, zeroText } from './party'

const survivor = (more: Partial<SurvivorCard> = {}): SurvivorCard => ({ rules: 'last-standing-d10', health: { current: 0, max: 25 }, down: true, classId: 'survivor', skills: [], wounds: [], infection: null, weapons: [], items: [], packLines: 0, ...more })
const member = (npcId: string, more: Partial<MemberView> = {}): MemberView => ({ npcId, presence: 'here', placeId: null, task: null, role: 'companion', until: null, since: null, agreements: [], card: survivor(), needsCare: true, ...more })

describe('words for the input field', () => {
  it('come after what is already written, and can be taken back', () => {
    const draft = addLine('I open the door.  ', 'Nora, keep watch.')
    expect(draft).toBe('I open the door.\nNora, keep watch.')
    expect(takeBack(draft, 'Nora, keep watch.')).toBe('I open the door.')
    expect(addLine('', 'Nora, keep watch.')).toBe('Nora, keep watch.')
    expect(takeBack('Nora, keep watch.', 'Nora, keep watch.')).toBe('')
  })
  it('are left alone once the player has rewritten them', () => {
    expect(takeBack('Nora, keep watch by the door', 'Nora, keep watch.')).toBe('Nora, keep watch by the door')
  })
  it('only offer what makes sense now', () => {
    const labels = (hurt: boolean, fight: boolean) => instructions('Nora', { hurt, fight, place: null, others: [] }).map((o) => o.label[1])
    expect(labels(false, false)).not.toContain('Ask for treatment')
    expect(labels(true, true)).toEqual(expect.arrayContaining(['Ask for treatment', 'Help me in the fight']))
  })
})

describe('someone who is down', () => {
  const nameOf = (id: string) => id
  const view = (...members: MemberView[]) => ({ members }) as unknown as PartyView
  it('cannot be told to do anything, and is only offered care that exists', () => {
    const down = member('Nora')
    expect(canBeTold(down)).toBe(false)
    expect(careFor(down, 'Nora', view(down), 0, nameOf)).toBeNull()
    expect(careFor(down, 'Nora', view(down), 1, nameOf)![1]).toBe('I use a first aid kit on Nora.')
    const helper = member('Sam', { card: survivor({ down: false, health: { current: 9, max: 25 }, items: [{ key: 'kits', name: ['', ''], count: 1 }] }) })
    expect(careFor(down, 'Nora', view(down, helper), 0, nameOf)![1]).toContain('Sam, help Nora')
  })
  it('is described by what is really the matter', () => {
    const at = (state: 'dying' | 'stable' | 'knocked-out') => zeroText(member('a', { card: { rules: 'dnd-2024', health: { current: 0, max: 9 }, zero: { state, successes: 1, failures: 2 } } as MemberView['card'] }))![1]
    expect(at('dying')).toContain('1 of 3')
    expect(new Set([at('dying'), at('stable'), at('knocked-out'), zeroText(member('a', { presence: 'dead' }))![1]]).size).toBe(4)
  })
})

it('says that an attack on the group hits when it does', () => {
  expect(outcome({ kind: 'attacked', success: false })![1]).toBe('hits')
  expect(outcome({ kind: 'attacked', success: true })![1]).toBe('misses')
  expect(outcome({ kind: 'dodge', success: true })![1]).toBe('misses')
  expect(outcome({ kind: 'attack', success: true })![1]).toBe('succeeds')
  expect(outcome({ kind: 'join', success: null })).toBeNull()
})
