import { describe, expect, it } from 'vitest'
import { isHere, isMember, join, openPeriod, part, passAway, propose, reunite, revive, separate, setTask, settle, wait, type Members } from './membership'

const at = { day: 1, hour: 8, sessionId: null }
const later = { day: 2, hour: 9, sessionId: null }
const joined = (role: 'companion' | 'ally' | 'escort' = 'companion', until?: string) => join({}, { npcId: 'a', role, until, placeId: 'inn', at })
const says = (work: () => unknown) => { try { work() } catch (e) { return (e as Error).message } return null }

describe('who travels with the player', () => {
  it('joins once, however many times both say yes', () => {
    const all = joined()
    expect(isHere(all.a)).toBe(true)
    expect(join(all, { npcId: 'a', role: 'companion', placeId: 'inn', at: later })).toBe(all)
  })
  it('needs a condition that ends a temporary alliance', () => {
    expect(says(() => joined('ally'))).not.toBeNull()
    expect(openPeriod(joined('ally', 'the bridge is crossed').a)?.until).toBe('the bridge is crossed')
  })
  it('keeps the earlier role when it changes', () => {
    const all = join(joined('escort'), { npcId: 'a', role: 'companion', placeId: 'inn', at: later })
    expect(all.a.periods).toMatchObject([{ role: 'escort', endReason: 'role' }, { role: 'companion' }])
  })
  it('waits at a known place and is only met again there', () => {
    expect(says(() => wait(joined(), 'a', null))).not.toBeNull()
    const all = wait(joined(), 'a', 'mill')
    expect(isMember(all.a) && !isHere(all.a)).toBe(true)
    expect(says(() => setTask(all, 'a', 'Guard'))).not.toBeNull()
    expect(says(() => reunite(all, 'a', 'inn'))).not.toBeNull()
    expect(isHere(reunite(all, 'a', 'mill').a)).toBe(true)
    expect(isHere(reunite(separate(joined(), 'a', null), 'a', 'elsewhere').a)).toBe(true)
  })
  it('leaves and comes back as the same person with the same agreements', () => {
    let all: Members = settle(propose(joined(), 'a', { id: 'x', text: 'No fire', by: 'npc', at }), 'a', 'x', 'active', at)
    all = join(part(all, 'a', later, 'home'), { npcId: 'a', role: 'companion', placeId: 'inn', at: later })
    expect(Object.keys(all)).toEqual(['a'])
    expect(all.a.periods).toHaveLength(2)
    expect(all.a.agreements).toMatchObject([{ id: 'x', status: 'active' }])
  })
  it('keeps the dead, who can only return by a decision', () => {
    const all = passAway(joined(), 'a', later)
    expect(isMember(all.a)).toBe(false)
    expect(says(() => join(all, { npcId: 'a', role: 'companion', placeId: 'inn', at: later }))).not.toBeNull()
    expect(isHere(revive(all, 'a', 'inn', later).a)).toBe(true)
    expect(says(() => revive(joined(), 'a', 'inn', later))).not.toBeNull()
  })
  it('settles an agreement once', () => {
    const all = propose({}, 'a', { id: 'x', text: 'No fire', by: 'npc', at })
    expect(isMember(all.a)).toBe(false)
    expect(says(() => settle(all, 'a', 'x', 'kept', at))).not.toBeNull()
    const kept = settle(settle(all, 'a', 'x', 'active', at), 'a', 'x', 'kept', later)
    expect(says(() => settle(kept, 'a', 'x', 'broken', later))).not.toBeNull()
  })
})
