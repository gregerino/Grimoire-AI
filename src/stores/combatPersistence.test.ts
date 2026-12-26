import { beforeEach, describe, expect, it } from 'vitest'
import { useCombatStore } from './combatStore'

const fight = () => useCombatStore.getState().startCombat(
  [{ name: 'Goblin', initiative: 5, hp: { current: 7, max: 7 }, ac: 13 }],
  { name: 'Hero', initiative: 12, hp: { current: 10, max: 10 }, ac: 15 },
)

describe('a fight across reloads', () => {
  beforeEach(() => { localStorage.clear(); useCombatStore.setState({ campaignId: null, inCombat: false, initiativeOrder: [] }) })

  it('is still there after a reload, and only in its own campaign', () => {
    useCombatStore.getState().openCampaign('a')
    fight()
    useCombatStore.setState({ campaignId: null, inCombat: false, initiativeOrder: [] })
    useCombatStore.getState().openCampaign('b')
    expect(useCombatStore.getState().inCombat).toBe(false)
    useCombatStore.getState().openCampaign('a')
    expect(useCombatStore.getState().inCombat).toBe(true)
    expect(useCombatStore.getState().initiativeOrder).toHaveLength(2)
  })
})
