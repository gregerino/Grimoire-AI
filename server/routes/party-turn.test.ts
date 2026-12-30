// @vitest-environment node
// Companions from the outside, in both games: what is planned, decided, saved
// and told. The rules themselves are tested in src/games.
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { BIO } from '../../src/games/last-standing/data'
import type { Fellow } from '../../src/games/last-standing/fellow'
import type { Survivor } from '../../src/games/last-standing/state'
import type { Adventurer } from '../../src/games/dnd/companion'
import type { PartyView } from '../../src/games/party/types'
import { block, OWNER, TestApp, testId as id } from '../test/app'

const app = new TestApp()
beforeAll(() => app.start())
afterAll(() => app.stop())

const DND = id(10), LS = id(20), INN = id(12), MILL = id(13)
const ref = (n: string) => n.slice(0, 8)
// The first eight characters are what the model uses, so these must differ.
const DOTTI = 'aaaaaaa1-0000-4000-8000-000000000001', BRAM = 'aaaaaaa2-0000-4000-8000-000000000002', NORA = 'bbbbbbb1-0000-4000-8000-000000000003', FAR = 'aaaaaaa3-0000-4000-8000-000000000004'

const npc = (npcId: string, campaign: string, name: string, more = {}) => ({ id: npcId, campaign_id: campaign, name, disposition: 'friendly', is_alive: true, location_id: null, notes: 'PRIVATE-NOTE', ...more })
const character = { journal: { name: 'Vera' }, tier: 'novice', classId: 'citizen', bio: Object.fromEntries(BIO.map((q) => [q.id, q.options[0].id])) }
const DOTTI_NUMBERS = JSON.stringify({
  source: 'Priest', maxHp: 20, hp: 20, ac: 13, abilities: { str: 10, dex: 10, con: 12, int: 13, wis: 16, cha: 13 }, skills: { Medicine: 7, Religion: 5 },
  attacks: [{ name: 'Mace', bonus: 5, dice: '1d6', flat: 3, damageType: 'bludgeoning' }],
  spells: [{ name: 'Healing Word', level: 1, time: 'bonus', feet: 60, heal: { dice: '2d4', more: '2d4', bonus: 3 } }], slots: { 1: 1 }, zeroHp: 'saves',
})

let next = 100
const newId = () => id(next++)
beforeEach(async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.spyOn(Math, 'random').mockReturnValue(0.5)
  app.reset({
    campaigns: [{ id: DND, user_id: OWNER, name: 'Coast', character_name: 'Mira', current_hp: 20, max_hp: 30, world_day: 1, world_hour: 8, current_location_id: INN }],
    sessions: [{ id: id(11), campaign_id: DND }, { id: id(21), campaign_id: LS }],
    character_sheets: [{ id: id(14), campaign_id: DND, data: { hp: { current: 20, max: 30, temp: 0 }, ac: 15, stats: { DEX: 14, CHA: 16 }, skills: { Persuasion: 5 } } }],
    world_locations: [{ id: INN, campaign_id: DND, name: 'The Inn', discovered: true }, { id: MILL, campaign_id: DND, name: 'The Mill', discovered: true }],
    npcs: [npc(DOTTI, DND, 'Dotti'), npc(BRAM, DND, 'Bram'), npc(FAR, DND, 'Far', { location_id: MILL }), npc(NORA, LS, 'Nora')],
    inventory_items: [{ id: id(15), campaign_id: DND, name: 'Rope', quantity: 2 }],
  })
})

const say = (campaign: string, message: string, replies: string[], more: Record<string, unknown> = {}) => {
  app.replies.push(...replies)
  return app.stream('/chat', { message, campaign_id: campaign, session_id: campaign === DND ? id(11) : id(21), turn_id: newId(), provider: 'claude', ...more })
}
const plan = (acts: unknown[], more = {}) => JSON.stringify({ acts, round: false, ...more })
const story = (party: unknown[] = [], more = {}) => `The rain falls.${block('gamestate', { party, ...more })}`
const party = async (campaign = DND) => (await app.call('GET', `/party/${campaign}`)).body.party as PartyView
const row = (campaign = DND) => app.db.tables.party_states.find((r) => r.campaign_id === campaign)!
const dotti = () => (row().data as { profiles: Record<string, { profile: Adventurer }> }).profiles[DOTTI].profile
const events = () => app.db.tables.party_events ?? []
const asked = (what: string) => app.requests.filter((r) => `${r.system}${r.messages.map((m) => m.content).join('')}`.includes(what))
const joinDotti = async (more = {}) => {
  // "Come with me" is weighed first, then the story, then the new person's numbers.
  const res = await say(DND, 'Come with me, Dotti.', [plan([]), story([{ npcId: ref(DOTTI), change: 'join', role: 'companion' }]), DOTTI_NUMBERS], more)
  app.requests = []
  return res
}

describe('joining', () => {
  it('starts empty, and reading it writes nothing', async () => {
    expect(await party()).toMatchObject({ rules: 'dnd-2024', members: [], events: [], player: { health: { current: 20, max: 30 }, ac: 15 } })
    expect(app.db.writes).toEqual([])
  })
  it('happens in the story, keeps the person and gives them numbers once', async () => {
    const res = await joinDotti()
    expect(res.events.find((e) => e.party)?.party.members).toMatchObject([{ npcId: DOTTI, presence: 'here' }])
    const view = await party()
    expect(view.members).toMatchObject([{ npcId: DOTTI, role: 'companion', card: { rules: 'dnd-2024', health: { current: 20, max: 20 }, ac: 13 } }])
    expect(app.db.tables.npcs).toHaveLength(4)
    expect(app.db.tables.npcs.find((n) => n.id === DOTTI)).toMatchObject({ location_id: INN })
    expect(app.pictures).toEqual([])
  })
  it('cannot be forced by someone who is elsewhere, dead or still waiting for an answer', async () => {
    await say(DND, 'Hi', [story([{ npcId: ref(FAR), change: 'join' }])])
    app.db.tables.npcs.find((n) => n.id === BRAM)!.is_alive = false
    await say(DND, 'Hi', [story([{ npcId: ref(BRAM), change: 'join' }])])
    // A condition and a yes in the same reply: the player has not answered yet.
    await say(DND, 'Hi', [story([{ npcId: ref(DOTTI), change: 'propose', text: 'No fire near the chapel' }, { npcId: ref(DOTTI), change: 'join' }])])
    const view = await party()
    expect(view.members.filter((m) => m.presence === 'here')).toEqual([])
    const { id: agreement } = view.members.find((m) => m.npcId === DOTTI)!.agreements[0]
    await say(DND, 'I promise.', [story([{ npcId: ref(DOTTI), change: 'agree', id: agreement }, { npcId: ref(DOTTI), change: 'join' }]), DOTTI_NUMBERS])
    expect((await party()).members[0]).toMatchObject({ presence: 'here', agreements: [{ status: 'active' }] })
  })
  it('leaves everything as it was for those who wait or go', async () => {
    await joinDotti()
    await say(DND, 'Wait here', [plan([]), story([{ npcId: ref(DOTTI), change: 'wait', place: 'The Mill' }])])
    expect((await party()).members[0]).toMatchObject({ presence: 'waiting', placeId: MILL, card: { health: { current: 20 } } })
    app.requests = []
    // Nobody is here: no plan is made, and the storyteller is told so.
    await say(DND, 'I walk on', [story()])
    expect(app.requests).toHaveLength(1)
    expect(app.requests[0].messages.at(-1)!.content).toContain('NOT here (waiting, The Mill)')
  })
})

describe('a turn in D&D', () => {
  beforeEach(async () => { await joinDotti() })
  const heal = { who: ref(DOTTI), do: 'cast', spell: 'Healing Word', target: 'player', feet: 20, sees: true, speaks: true, slot: 1 }

  it('decides before the story is told, and saves it once', async () => {
    const res = await say(DND, 'I am hurt.', [plan([heal]), story()])
    // 2d4 with every die at 3, plus 3.
    expect(app.db.tables.campaigns[0].current_hp).toBe(29)
    expect((app.db.tables.character_sheets[0].data as { hp: { current: number } }).hp.current).toBe(29)
    expect(dotti().slots[1].current).toBe(0)
    expect(app.requests[1].messages.at(-1)!.content).toContain('COMPANIONS THIS TURN: already decided')
    expect(res.events.find((e) => e.mechanics)?.mechanics).toHaveLength(1)
    expect(events().filter((e) => e.kind === 'cast' || String(e.id).includes(':p'))).toHaveLength(1)
  })
  it('sends the dice first, each under the id it was saved with', async () => {
    const res = await say(DND, 'I am hurt.', [plan([heal]), story()])
    const at = res.events.findIndex((e) => e.throws)
    const casts = res.events[at].throws as { id: string; dice: { sides: number; value: number }[]; total: number }[]
    expect(casts).toMatchObject([{ dice: [{ sides: 4, value: 3 }, { sides: 4, value: 3 }], total: 9 }])
    expect(events().some((e) => casts[0].id.startsWith(`${e.id}:`))).toBe(true)
    expect(at).toBeLessThan(res.events.findIndex((e) => e.content || e.gameState || e.mechanics))
  })
  it('sends no dice for someone whose numbers the player has not learned', async () => {
    ;(row().data as { profiles: Record<string, { profile: Adventurer }> }).profiles[DOTTI].profile.known = false
    const res = await say(DND, 'I am hurt.', [plan([heal]), story()])
    expect(app.db.tables.campaigns[0].current_hp).toBe(29)
    expect(res.events.some((e) => e.throws)).toBe(false)
  })
  it('gives the same outcome when the story fails and the turn is sent again', async () => {
    const turn = { turn_id: newId() }
    app.replies.push(plan([heal]), { fail: 400 })
    await app.stream('/chat', { message: 'I am hurt.', campaign_id: DND, session_id: id(11), provider: 'claude', ...turn })
    expect(app.db.tables.campaigns[0].current_hp).toBe(29)
    app.requests = []
    const again = await say(DND, 'I am hurt.', [story()], turn)
    expect(app.requests.filter((r) => r.system.includes('You decide what the companions'))).toHaveLength(0)
    expect(app.db.tables.campaigns[0].current_hp).toBe(29)
    expect(again.events.find((e) => e.mechanics)?.mechanics).toHaveLength(1)
  })
  it('refuses what the rules forbid, and says why', async () => {
    await say(DND, 'Heal me', [plan([heal]), story()])
    app.requests = []
    await say(DND, 'And again', [plan([heal]), story()])
    expect(app.requests[1].messages.at(-1)!.content).toContain('Not possible: Dotti')
    expect(app.db.tables.campaigns[0].current_hp).toBe(29)
  })
  it('throws away a plan for the other game, and acts that do not exist here', async () => {
    const before = JSON.stringify(row().data)
    await say(DND, 'Go', [plan([heal], { rules: 'last-standing-d10' }), story()])
    await say(DND, 'Go', [plan([{ who: ref(DOTTI), do: 'reload' }, { who: ref(DOTTI), do: 'treat', target: 'player' }]), story()])
    expect(events().filter((e) => String(e.id).includes(':p'))).toEqual([])
    expect((JSON.parse(before) as { profiles: unknown }).profiles).toEqual((row().data as { profiles: unknown }).profiles)
  })
  it('never lets the storyteller change a companion', async () => {
    await say(DND, 'Go', [plan([]), story([], { combatDamage: [{ target: DOTTI, amount: 15 }], hpChange: 0 })])
    expect(dotti().hp).toBe(20)
  })
  it('goes on without a plan when the planner fails', async () => {
    const res = await say(DND, 'Go', ['not json', story()])
    expect(res.done).toBe(true)
    expect(events().filter((e) => String(e.id).includes(':p'))).toEqual([])
  })
  it('follows a fight: initiative, an enemy attack and the end', async () => {
    const res = await say(DND, 'Attack!', [plan([]), story([], { combatStart: { enemies: [{ name: 'Goblin', initiative: 12, hp: { current: 7, max: 7 }, ac: 13 }] } })])
    expect(typeof res.events.find((e) => e.gameState)?.gameState.combatStart.playerInitiative).toBe('number')
    const { initiative } = await party()
    expect(Object.keys(initiative!).sort()).toEqual([DOTTI, 'enemy-Goblin-0', 'player'].sort())
    const strike = { who: 'enemy-Goblin-0', do: 'strike', target: ref(DOTTI), with: 'Claw', bonus: 9, dice: '1d6', flat: 2, damageType: 'slashing' }
    await say(DND, 'I dodge', [plan([strike], { round: true }), story()])
    // d20 11 + 9 hits AC 13 for 4 + 2.
    expect(dotti().hp).toBe(14)
    const swing = { who: ref(DOTTI), do: 'attack', with: 'Mace', target: 'enemy-Goblin-0', feet: 5 }
    const hit = await say(DND, 'Now you', [plan([swing], { round: true }), story()])
    expect(hit.events.find((e) => e.gameState?.combatDamage)?.gameState.combatDamage).toEqual([{ target: 'enemy-Goblin-0', amount: 7 }])
    await say(DND, 'It falls', [plan([]), story([], { combatEnd: true })])
    expect((await party()).initiative).toBeNull()
  })
  it('hands things over once, between two people', async () => {
    await say(DND, 'I give Dotti a rope', [plan([{ who: 'player', do: 'give', target: ref(DOTTI), item: 'rope', count: 1, feet: 5 }]), story()])
    expect(app.db.tables.inventory_items[0].quantity).toBe(1)
    expect(dotti().items).toMatchObject([{ name: 'Rope', count: 1 }])
  })
  it('does not let time pass or roll for someone who is not here', async () => {
    app.db.tables.npcs.push(npc('aaaaaaa9-0000-4000-8000-000000000009', DND, 'Ghost'))
    await say(DND, 'Go', [plan([{ who: 'aaaaaaa9', do: 'attack', with: 'Mace', target: ref(DOTTI) }]), story()])
    expect(events().filter((e) => String(e.id).includes(':p'))).toEqual([])
  })
})

describe('what may be sent and shown', () => {
  it('refuses a page that says it is another game, before any model or die', async () => {
    await joinDotti()
    const res = await say(DND, 'Go', [], { system_id: 'last-standing' })
    expect(res.status).toBe(409)
    expect(app.requests).toEqual([])
    expect((await app.call('POST', `/party/${DND}/rules`, { rules: 'last-standing-d10' })).status).toBe(409)
    expect((await app.call('POST', `/party/${DND}/rules`, { rules: 'dnd-2024', system_id: 'last-standing' })).status).toBe(409)
  })
  it('never sends private notes to the model', async () => {
    await joinDotti()
    await say(DND, 'Go', [plan([]), story()])
    expect(app.requests.length).toBeGreaterThan(0)
    expect(asked('PRIVATE-NOTE')).toEqual([])
  })
  it('hides the numbers the player has not learned', async () => {
    await joinDotti()
    ;(row().data as { profiles: Record<string, { profile: Adventurer }> }).profiles[DOTTI].profile.known = false
    const res = await app.call('GET', `/party/${DND}`)
    expect(res.body.party.members[0].card).toMatchObject({ health: null, ac: null, attacks: [] })
    expect(res.text).not.toMatch(/Healing Word|"maxHp"|Priest/)
  })
  it('explains that the database is not ready, and the story goes on', async () => {
    app.db.partyMigrated = false
    expect((await app.call('GET', `/party/${DND}`)).body.code).toBe('needs_migration')
    expect((await say(DND, 'Come with me', [story([{ npcId: ref(DOTTI), change: 'join' }])])).done).toBe(true)
  })
  it('reads an unknown edition without playing it, until rules are chosen', async () => {
    app.db.tables.campaigns[0].ruleset_version = '5e-old'
    app.db.tables.campaigns[0].system_id = 'dnd'
    expect(await party()).toMatchObject({ rules: null, choices: ['dnd-2024'] })
    expect((await app.call('POST', `/party/${DND}/rules`, { rules: 'dnd-2024' })).body.party.rules).toBe('dnd-2024')
    expect(app.db.tables.campaigns[0].ruleset_version).toBe('5e-old')
  })
})

describe('in Last Standing', () => {
  const NUMBERS = JSON.stringify({ class: 'survivor', bio: {}, known: { health: 17, maxHealth: 25, skills: { medicine: { modifier: 3, die: 10 } } }, gear: [{ item: 'kits', count: 1 }] })
  const nora = () => (row(LS).data as { profiles: Record<string, { profile: Fellow }> }).profiles[NORA].profile
  const survivor = () => app.db.tables.game_states[0].data as Survivor
  beforeEach(async () => {
    expect((await app.call('POST', '/game', { id: LS, system_id: 'last-standing', name: 'After', character })).status).toBe(200)
    await say(LS, 'Come with me, Nora.', [story([{ npcId: ref(NORA), change: 'join', role: 'companion' }]), NUMBERS])
    app.requests = []
  })

  it('uses its own numbers and no word of the other game', async () => {
    expect((await party(LS)).members).toMatchObject([{ card: { rules: 'last-standing-d10', health: { current: 17, max: 25 } } }])
    await say(LS, 'I listen', [plan([]), story()])
    expect(asked('You decide what the companions')).toHaveLength(1)
    expect(app.requests[0].system).not.toMatch(/spell slot|Healing Word|"stabilize"/)
  })
  it('treats the player with one kit, saved together with the player', async () => {
    survivor().health = 10
    const res = await say(LS, 'Help me', [plan([{ who: ref(NORA), do: 'treat', target: 'player' }]), story()])
    expect(nora().body.kits).toBe(0)
    expect(survivor().health).toBeGreaterThan(10)
    expect(res.events.find((e) => e.game)?.game).toBeTruthy()
    await say(LS, 'Again', [plan([{ who: ref(NORA), do: 'treat', target: 'player' }]), story()])
    expect(app.requests.at(-1)!.messages.at(-1)!.content).toContain('Not possible: Nora')
  })
  it('keeps a hidden bite on the server alone', async () => {
    ;(row(LS).data as { secrets: unknown }).secrets = { [NORA]: { bite: { at: 0, due: 1e9, place: ['armen', 'the arm'] } } }
    const view = await app.call('GET', `/party/${LS}`)
    const res = await say(LS, 'Are you all right?', [plan([]), story()])
    const seen = view.text + res.text + app.requests.map((r) => r.system + r.messages.map((m) => m.content).join('')).join('')
    expect(seen).not.toMatch(/armen|the arm\b|"bite"|"secrets"|"throws"/)
  })
  it('leaves a campaign with a person of the same name alone', async () => {
    app.db.tables.npcs.push(npc('ccccccc1-0000-4000-8000-000000000005', DND, 'Nora'))
    expect((await party(DND)).members).toEqual([])
    expect((await party(LS)).members).toHaveLength(1)
  })
})
