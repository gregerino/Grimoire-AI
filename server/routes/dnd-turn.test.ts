// @vitest-environment node
// What a D&D turn does today. Written before the game modules were added, to
// prove that existing campaigns keep behaving the same way.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { block, OWNER, TestApp, testId as id } from '../test/app'

const app = new TestApp()
beforeAll(() => app.start())
afterAll(() => app.stop())

const CAMPAIGN = id(10)
const SESSION = id(11)
const sheet = () => ({
  name: 'Mira', hp: { current: 20, max: 30, temp: 0 }, level: 4, activeConditions: ['prone'],
  spellSlots: { 1: { used: 0, max: 4 }, 2: { used: 3, max: 3 } },
})

beforeEach(() => app.reset({
  // Exactly the columns an old campaign has: no game is stored on it.
  campaigns: [{ id: CAMPAIGN, user_id: OWNER, name: 'The Lantern Coast', character_name: 'Mira', character_class: 'Ranger', character_level: 4, current_hp: 20, max_hp: 30, world_day: 2, world_hour: 20 }],
  sessions: [{ id: SESSION, campaign_id: CAMPAIGN }],
  character_sheets: [{ id: id(12), campaign_id: CAMPAIGN, data: sheet() }],
  campaign_currency: [{ campaign_id: CAMPAIGN, gp: 10, sp: 0, cp: 0 }],
}))

const turn = (message: string, reply: string, more = {}) => {
  app.replies.push(reply)
  return app.stream('/chat', { message, campaign_id: CAMPAIGN, session_id: SESSION, history: [], provider: 'claude', ttsLanguage: 'en', ...more })
}
const campaign = () => app.db.tables.campaigns[0]
const character = () => app.db.tables.character_sheets[0].data as ReturnType<typeof sheet>

describe('a D&D turn', () => {
  it('writes health, spell slots, conditions, loot, coins and time from the reply', async () => {
    const res = await turn('I cast a spell', `The torch gutters.${block('gamestate', {
      hpChange: -6, spellSlotUsed: { level: 1 }, timeAdvance: 5, currencyFound: { gp: 5, sp: 2 },
      conditionsApplied: [{ target: 'player', condition: 'poisoned' }], conditionsLifted: [{ target: 'player', condition: 'prone' }],
      lootFound: [{ name: 'Steel Longsword', category: 'weapon', value_gp: 15, properties: { damage: '1d8' } }],
    })}`)
    expect(res.done).toBe(true)
    expect(res.story.trim()).toBe('The torch gutters.')
    expect(campaign()).toMatchObject({ current_hp: 14, world_day: 3, world_hour: 1 })
    expect(character().hp.current).toBe(14)
    expect(character().spellSlots[1].used).toBe(1)
    expect(character().activeConditions).toEqual(['poisoned'])
    expect(app.db.tables.inventory_items).toMatchObject([{ name: 'Steel Longsword', value_gp: 15 }])
    expect(app.db.tables.campaign_currency[0]).toMatchObject({ gp: 15, sp: 2, cp: 0 })
  })

  it('never uses a spell slot that is already spent', async () => {
    await turn('Again', `Nothing.${block('gamestate', { spellSlotUsed: { level: 2 } })}`)
    expect(character().spellSlots[2].used).toBe(3)
  })

  it('raises the level on a milestone', async () => {
    await turn('We win', `You feel stronger.${block('gamestate', { levelUp: true })}`)
    expect(campaign().character_level).toBe(5)
  })

  it('starts combat with initiative and armor class', async () => {
    const start = { enemies: [{ name: 'Goblin', initiative: 14, hp: { current: 7, max: 7 }, ac: 15 }], playerInitiative: 12 }
    const res = await turn('I attack', `Steel rings.${block('gamestate', { combatStart: start })}`)
    expect(res.events.find((e) => e.gameState)?.gameState.combatStart).toEqual(start)
  })

  it('tells the model which rules and which character it is playing with', async () => {
    await turn('Hello', 'Hi.')
    const { system } = app.requests[0]
    expect(system).toContain('D&D 5.5e')
    expect(system).toContain('Mira, Level 4 Ranger')
    expect(system).toContain('Active Conditions: prone')
    for (const field of ['combatStart', 'combatDamage', 'spellSlotUsed', 'deathSaveResult', 'restType', 'levelUp', 'lootFound', 'currencyFound',
      'locationUpdate', 'factionMet', 'reputationChange', 'npcMet', 'npcInteraction', 'storyThreads', 'questUpdate', 'travelStart', 'timeAdvance',
      'chaosFactor', 'memoryUpdate', 'conditionsApplied', 'conditionsLifted', 'hpChange', 'audio']) expect(system, field).toContain(field)
    expect(system).toContain('[Skill Check Result')
    expect(system).toMatch(/never reveal the DC/i)
  })

  it('keeps secrets away from the player', async () => {
    const res = await turn('I agree', `She nods.${block('gamestate', {
      memoryUpdate: 'SECRET-A', storyThreads: [{ action: 'open', kind: 'debt', summary: 'You owe her.', secret: 'SECRET-B' }], locationUpdate: { name: 'Cellar', type: 'building', description: 'SECRET-C' },
    })}`)
    expect(res.text).not.toContain('SECRET')
  })

  it('saves the story once, without control blocks, together with its suggestions', async () => {
    await turn('I look at the letter', `A letter lies here.${block('suggestions', ['Look at the letter'])}${block('gamestate', { timeAdvance: 1 })}`)
    expect(app.db.tables.messages).toMatchObject([{ role: 'assistant', content: 'A letter lies here.', suggested_actions: ['Look at the letter'] }])
  })
})
