// @vitest-environment node
// Last Standing from the outside: creation, rolls, the story and what must
// stay apart. The rules themselves are tested in src/games/last-standing.
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { canRequestCheck, checkRequest } from '../../src/games/last-standing/check-request'
import { BIO } from '../../src/games/last-standing/data'
import type { GameView } from '../../src/games/last-standing/view'
import type { Survivor } from '../../src/games/last-standing/state'
import { block, OWNER, STRANGER, TestApp, testId as id } from '../test/app'

const app = new TestApp()
beforeAll(() => app.start())
afterAll(() => app.stop())

const LS = id(10), DND = id(20), SESSION = id(11), DND_SESSION = id(21)
const character = { journal: { name: 'Vera', motivation: 'Find the radio tower' }, tier: 'novice', classId: 'citizen', bio: Object.fromEntries(BIO.map((q) => [q.id, q.options[0].id])) }
const create = (more = {}, user = OWNER) => app.call('POST', '/game', { id: LS, system_id: 'last-standing', name: 'Efter tystnaden', character, ...more }, user)

let next = 100
const newId = () => id(next++)
const act = (action: unknown, actionId = newId(), more = {}) => app.call('POST', `/game/${LS}/action`, { actionId, action, ...more })
const roll = (naturals: number[] | undefined, actionId = newId(), more = {}) => app.call('POST', `/game/${LS}/roll`, { actionId, naturals, ...more })
const view = async () => (await app.call('GET', `/game/${LS}`)).body.game as GameView
const turn = (message: string, reply?: string, more = {}) => {
  if (reply !== undefined) app.replies.push(reply)
  return app.stream('/chat', { message, campaign_id: LS, session_id: SESSION, turn_id: newId(), provider: 'claude', ...more })
}
const saved = () => app.db.tables.game_states[0]
const survivor = () => saved().data as Survivor
const prompt = (n = -1) => { const r = app.requests.at(n)!; return `${r.system}\n${r.messages.at(-1)!.content}` }

beforeEach(async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  app.reset({
    campaigns: [{ id: DND, user_id: OWNER, name: 'The Lantern Coast', character_name: 'Mira', character_class: 'Ranger', character_level: 4 }],
    sessions: [{ id: SESSION, campaign_id: LS }, { id: DND_SESSION, campaign_id: DND }],
  })
  expect((await create()).status).toBe(200)
})

describe('a new campaign', () => {
  it('is saved with its game, version and character', () => {
    expect(app.db.tables.campaigns.find((c) => c.id === LS)).toMatchObject({ system_id: 'last-standing', ruleset_version: 'core-1', character_name: 'Vera', uses_unsorted_library: false })
    expect(saved()).toMatchObject({ campaign_id: LS, system_id: 'last-standing', version: 1 })
    expect(survivor()).toMatchObject({ health: 25, journal: { name: 'Vera' } })
  })
  it('is made once even if the request is sent twice', async () => {
    expect((await create()).status).toBe(200)
    expect(app.db.tables.campaigns.filter((c) => c.id === LS)).toHaveLength(1)
    expect((await create({}, STRANGER)).status).toBe(404)
  })
  it('says what is missing and saves nothing', async () => {
    const res = await create({ id: id(30), character: { ...character, journal: {} } })
    expect(res).toMatchObject({ status: 422, body: { code: 'rule', text: [expect.stringContaining('namn'), expect.any(String)], page: 26 } })
    expect(app.db.tables.campaigns).toHaveLength(2)
  })
  it('refuses unknown games instead of using D&D', async () => {
    expect((await create({ id: id(30), system_id: 'space-opera' })).status).toBe(400)
    app.db.tables.campaigns[0].system_id = 'space-opera'
    const res = await app.stream('/chat', { message: 'Hi', campaign_id: DND })
    expect(res.status).toBe(500)
    expect(app.requests).toHaveLength(0)
  })
  it('explains that the database is not ready before the migration', async () => {
    app.db.gamesMigrated = false
    expect((await create({ id: id(30) })).body.code).toBe('needs_migration')
  })
})

describe('a turn', () => {
  const check = { zone: { name: 'Pharmacy', loot: 'difficult', theme: 'medical', attempts: 2 }, check: { skill: 'instinct', difficulty: 'difficult', reason: 'SECRET-REASON' } }

  it('uses only the rules and words of this game', async () => {
    await turn('I listen.', 'Nothing moves.')
    expect(prompt()).toContain('Last Standing')
    expect(prompt()).toContain('Survivor: Vera')
    expect(prompt()).toContain('Health: 25 of 25')
    expect(prompt()).not.toMatch(/D&D|Dungeon Master|spell slot|Level \d|Chaos Factor|\bgp\b|armor class/i)
  })

  it('saves the proposed roll before the dice, and hides the difficulty', async () => {
    const res = await turn('I listen at the door.', `You hold your breath.${block('gamestate', check)}`)
    const game = res.events.find((e) => e.game)!.game as GameView
    expect(game.pending).toMatchObject({ kind: 'roll', optional: true, roll: { skill: 'instinct', dice: [10] } })
    expect((saved().pending as { roll: { purpose: { dc: number } } }).roll.purpose.dc).toBe(9)
    expect(res.text).not.toMatch(/SECRET|"dc"|purpose|"loot"|difficult/)
    expect(JSON.stringify(await view())).not.toMatch(/SECRET|"dc"|purpose|"loot"|difficult/)
  })

  it('puts what the story says was picked up in the gear, once', async () => {
    const turnId = newId()
    const reply = `You pocket the key.${block('gamestate', { found: [{ item: 'Rostig nyckel' }, { item: 'gas mask' }, { item: '9mm', count: 3 }, { item: '' }, 7] })}`
    const res = await turn('I take it.', reply, { turn_id: turnId })
    expect(survivor().pack).toEqual(['Rostig nyckel'])
    expect(survivor().gear).toContain('gasMask')
    expect(survivor().ammo['9mm']).toBe(3)
    expect((res.events.find((e) => e.changes)!.changes as { key: string }[]).map((c) => c.key)).toContain('pack:Rostig nyckel:+')
    await turn('I take it.', undefined, { turn_id: turnId })
    expect(survivor().pack).toHaveLength(1)
    expect(prompt()).toContain('"found"')
  })
  it('does not hand out again what a told result already gave', async () => {
    const now = survivor()
    now.zone = { name: 'Shop', loot: 'easy', theme: 'general', attempts: 1, dark: false, spores: false, safe: false, sneakGranted: false }
    saved().log = [{ id: 'x', title: ['Sök', 'Search'], facts: [], narrate: true, told: false, changes: [{ key: 'ammo:9mm', title: ['', ''], target: { type: 'gear', id: null } }] }]
    await turn('🎲', `Three rounds and a comb.${block('gamestate', { found: [{ item: '9mm', count: 3 }, { item: 'Comb' }] })}`)
    expect(survivor().ammo['9mm']).toBe(0)
    expect(survivor().pack).toEqual(['Comb'])
  })
  it('lets the player add their own things without disturbing a waiting proposal', async () => {
    await turn('I search.', `Shelves.${block('gamestate', { zone: check.zone, action: { type: 'scavenge' } })}`)
    const res = await act({ type: 'add', item: 'Mors halsband' })
    expect(res.body.game).toMatchObject({ untold: false, pending: { kind: 'action' }, survivor: { pack: ['Mors halsband'] } })
    expect((await act({ type: 'add', item: '  ' })).status).toBe(422)
  })

  it('gives the player the check they asked for', async () => {
    const [line] = checkRequest('instinct', 'lyssnar efter patrullen')
    expect(line).toBe('🎲 Instinkt: lyssnar efter patrullen')
    const res = await turn(line, `You hold your breath.${block('gamestate', check)}`)
    expect(prompt()).toContain(`[PLAYER]\n${line}`)
    expect(prompt()).toContain('Instinkt or Instinct = instinct')
    const game = res.events.find((e) => e.game)!.game as GameView
    expect(game.pending).toMatchObject({ kind: 'roll', roll: { skill: 'instinct' } })
    // One roll at a time, and the result is told before the next request.
    expect(canRequestCheck(game)).toBe(false)
    const rolled = (await roll([8])).body.game as GameView
    expect(canRequestCheck(rolled)).toBe(false)
    await turn('🎲', 'Steps.')
    expect(canRequestCheck(await view())).toBe(true)
  })

  it('is settled by the app, told once, and explained', async () => {
    await turn('I listen at the door.', `You hold your breath.${block('gamestate', check)}`)
    const result = await roll([8])
    expect(result.body.game).toMatchObject({ pending: null, untold: true })
    const entry = result.body.game.log.at(-1)
    expect(entry.outcome).toMatchObject({ natural: 8, naturals: [8] })
    expect(entry.facts[0]).toMatchObject({ page: expect.any(Number) })

    const told = await turn('🎲', 'Steps, two floors up.')
    expect(prompt()).toContain('[RESOLVED ACTION')
    expect(told.events.find((e) => e.game)!.game.untold).toBe(false)
    expect(app.db.tables.messages.at(-1)).toMatchObject({ role: 'assistant', mechanics: [expect.objectContaining({ id: entry.id })] })
    await turn('I wait.', 'Quiet.')
    expect(prompt()).not.toContain('[RESOLVED ACTION')
  })

  it('tells an attack with its weapon and its hit, not only the damage', async () => {
    await turn('I step out.', `A runner turns.${block('gamestate', { encounter: { enemies: [{ type: 'runner', count: 1 }], awareness: 'detected', distance: 'near', initiator: 'player', cover: 1 } })}`)
    const gun = survivor().guns[0]
    survivor().active = gun.uid
    const target = survivor().encounter!.enemies[0]
    target.health = target.maxHealth = 200
    await act({ type: 'attack', target: target.uid })
    // While the dice wait there is nothing to tell, and the first step is not lost.
    await turn('I hold my breath.', 'It runs.')
    expect(prompt()).not.toContain('[RESOLVED ACTION:')
    for (let i = 0; i < 6 && (await view()).pending; i++) {
      const { dice } = ((await view()).pending as { roll: { dice: number[] } }).roll
      expect((await roll(dice.map((d) => Math.min(d, 9)))).status).toBe(200)
    }
    expect(await view()).toMatchObject({ untold: true, survivor: { encounter: { round: 1, phase: 'player' } } })
    const told = await turn('I shoot.', 'The shot hits its shoulder.')
    const resolved = prompt().split('[RESOLVED ACTION:')[1]
    expect(resolved).toMatch(/Attack Runner with \w+/)
    expect(resolved).toContain('it works')
    expect(resolved).toMatch(/Runner takes \d+ damage/)
    expect(told.events.find((e) => e.game)!.game.untold).toBe(false)
    await turn('I wait.', 'It snarls.')
    expect(prompt()).not.toContain('[RESOLVED ACTION:')
  })

  it('continues from the saved result after a broken connection', async () => {
    await turn('I listen.', `Hush.${block('gamestate', check)}`)
    await roll([8])
    const before = structuredClone(saved())
    app.replies.push({ text: 'Steps, two fl', cutAfter: 8 })
    const turnId = newId()
    const broken = await turn('🎲', undefined, { turn_id: turnId })
    expect(broken.done).toBe(false)
    expect(saved()).toEqual(before)
    expect(app.db.tables.messages.filter((m) => m.role === 'assistant')).toHaveLength(1)

    const again = await turn('🎲', 'Steps, two floors up.', { turn_id: turnId })
    expect(again.done).toBe(true)
    expect(prompt()).toContain('[RESOLVED ACTION')
    expect((saved().log as { outcome?: { natural: number } }[]).filter((e) => e.outcome)).toHaveLength(1)
  })

  it('is answered once, however often it is sent', async () => {
    const turnId = newId()
    await turn('I listen.', `Hush.${block('gamestate', { ...check, timeAdvance: 5 })}`, { turn_id: turnId })
    const state = structuredClone(saved())
    const again = await turn('I listen.', undefined, { turn_id: turnId })
    expect(again.story).toBe('Hush.')
    expect(app.requests).toHaveLength(1)
    expect(app.db.tables.messages).toHaveLength(1)
    expect(app.db.tables.campaigns.find((c) => c.id === LS)!.world_hour).toBe(13)
    expect(saved()).toEqual(state)
  })

  it('cannot give the model control over health, ammunition or items', async () => {
    const before = structuredClone(survivor())
    await turn('I rest.', `Sun.${block('gamestate', { hpChange: 20, lootFound: [{ name: 'Rifle' }], currencyFound: { gp: 9 }, health: 99, survivor: { health: 99 }, levelUp: true, questUpdate: { title: 'North', status: 'active', reward: { gp: 50, items: ['Gun'] } } })}`)
    expect(survivor()).toMatchObject({ health: before.health, ammo: before.ammo, guns: before.guns, pack: before.pack })
    expect(app.db.tables.inventory_items ?? []).toHaveLength(0)
    expect(app.db.tables.campaign_currency ?? []).toHaveLength(0)
  })

  it('lets the player confirm an action found in their words, and says when the rules refuse', async () => {
    const res = await turn('I search the shelves.', `Dust.${block('gamestate', { zone: check.zone, action: { type: 'scavenge' } })}`)
    expect(res.events.find((e) => e.game)!.game.pending).toMatchObject({ kind: 'action', label: ['Leta igenom platsen', 'Search the place'] })
    const refused = await turn('I shoot.', `You aim.${block('gamestate', { action: { type: 'attack', target: 'i99' } })}`)
    expect(refused.events.find((e) => e.ruleNote)).toBeTruthy()
    expect((await view()).pending).toBeNull()
  })

  it('gives things only through an offer the player accepts', async () => {
    await turn('I ask for help.', `She digs in her bag.${block('gamestate', { offer: { from: 'Alma', gives: { pills: 10 }, costs: {} } })}`)
    const pills = survivor().pills
    expect((await act({ type: 'acceptOffer' })).status).toBe(200)
    expect(survivor().pills).toBe(pills + 10)
  })

  it('keeps enemy values out of the browser', async () => {
    const res = await turn('I open the door.', `Clicking.${block('gamestate', { encounter: { enemies: [{ type: 'clicker', count: 1 }], awareness: 'undetected', distance: 'far', cluster: 2 } })}`)
    const enemy = (res.events.find((e) => e.game)!.game as GameView).survivor.encounter!.enemies[0]
    expect(enemy).toMatchObject({ name: 'Clicker', condition: 'unhurt' })
    expect(Object.keys(enemy)).not.toContain('health')
    expect(res.text).not.toContain('cluster')
  })
})

describe('rolls and windows', () => {
  it('repeats a result for the same id and refuses old windows', async () => {
    await turn('I look.', `Shelves.${block('gamestate', { zone: { name: 'Shop', loot: 'easy', theme: 'general', attempts: 3 } })}`)
    const { version } = await view()
    const actionId = newId()
    const first = await act({ type: 'scavenge' }, actionId, { expectedVersion: version })
    const same = await act({ type: 'scavenge' }, actionId, { expectedVersion: version })
    expect(same.body.game).toEqual(first.body.game)
    const stale = await act({ type: 'scavenge' }, newId(), { expectedVersion: version })
    expect(stale).toMatchObject({ status: 409, body: { code: 'stale', game: { pending: { kind: 'roll' } } } })
  })
  it('checks dice rolled at the table', async () => {
    await turn('I look.', `Shelves.${block('gamestate', { check: { skill: 'survival', difficulty: 'easy' } })}`)
    expect((await roll([14])).status).toBe(422)
    expect((await roll(undefined)).status).toBe(200)
    expect((await roll([4])).status).toBe(422)
  })
  it('belongs to its owner', async () => {
    expect((await app.call('GET', `/game/${LS}`, undefined, STRANGER)).status).toBe(404)
    expect((await app.call('POST', `/game/${LS}/action`, { actionId: newId(), action: { type: 'scavenge' } }, STRANGER)).status).toBe(404)
  })
})

describe('two games side by side', () => {
  it('keeps a late reply in the campaign that asked', async () => {
    let release = () => {}
    app.gate = new Promise((done) => { release = done })
    app.replies.push((r) => (r.system.includes('D&D 5.5e') ? `Dragon.${block('gamestate', { hpChange: -1, memoryUpdate: 'A dragon.' })}` : `Spores.${block('gamestate', { memoryUpdate: 'Spores.' })}`), (r) => (r.system.includes('D&D 5.5e') ? 'Dragon.' : 'Spores.'))
    const a = turn('I walk.')
    const b = app.stream('/chat', { message: 'I fly.', campaign_id: DND, session_id: DND_SESSION, turn_id: newId(), provider: 'openai' })
    setTimeout(release, 30)
    const [ls, dnd] = await Promise.all([a, b])
    expect([ls.story.trim(), dnd.story.trim()]).toEqual(['Spores.', 'Dragon.'])
    for (const m of app.db.tables.messages) expect(m.campaign_id).toBe(m.content === 'Spores.' ? LS : DND)
    for (const m of app.db.tables.campaign_memories ?? []) expect(m.campaign_id).toBe(m.content === 'Spores.' ? LS : DND)
    expect(app.db.tables.game_states).toHaveLength(1)
  })
  it('never writes to a session of another campaign', async () => {
    expect((await turn('Hi', undefined, { session_id: DND_SESSION })).status).toBe(404)
  })
  it('searches books only when this game may use one, and in its own library', async () => {
    app.db.tables.rulebooks = [{ id: id(40), user_id: OWNER, status: 'indexed', system_id: 'dnd' }, { id: id(41), user_id: OWNER, status: 'indexed', system_id: null }]
    await turn('How do I sneak?')
    expect(app.embeddings).toHaveLength(0)
    app.db.tables.rulebooks.push({ id: id(42), user_id: OWNER, status: 'indexed', system_id: 'last-standing' })
    app.excerpts = [{ content: 'Sneaking is quiet.', similarity: 0.8, metadata: { filename: 'ls.pdf', page_start: 82, page_end: 82 } }]
    await turn('How do I sneak?')
    expect(app.searches).toEqual([{ name: 'match_library', args: expect.objectContaining({ match_campaign_id: LS, match_user_id: OWNER }) }])
    expect(prompt()).toContain('(ls.pdf, PDF page 82)\nSneaking is quiet.')
  })
})

describe('the library route', () => {
  it('gives each game only its own books, and unsorted ones to neither new campaign', async () => {
    app.db.tables.rulebooks = [{ id: id(40), user_id: OWNER, status: 'indexed', system_id: 'dnd' }, { id: id(41), user_id: OWNER, status: 'indexed', system_id: null }]
    app.excerpts = [{ content: 'Stealth uses Dexterity.', similarity: 0.8 }]
    const search = (campaign_id: string) => app.call('POST', '/rag/search', { query: 'stealth', campaign_id })
    expect((await search(LS)).body.results).toEqual([])
    expect(app.searches).toHaveLength(0)
    expect((await search(DND)).body.results).toHaveLength(1)
    expect(app.searches).toEqual([{ name: 'match_library', args: expect.objectContaining({ match_campaign_id: DND }) }])
    expect((await app.call('POST', '/rag/search', { query: 'stealth' })).status).toBe(400)
  })
})

describe('a message sent again', () => {
  const post = (content: string, turn_id: string) => app.call('POST', `/session/${SESSION}/message`, { campaign_id: LS, role: 'user', content, turn_id })
  it('may be shortened until it has been answered, and is never doubled', async () => {
    const turnId = newId()
    await post('A very long text', turnId)
    await post('A short text', turnId)
    expect(app.db.tables.messages.map((m) => m.content)).toEqual(['A short text'])
    await turn('A short text', 'Answered.', { turn_id: turnId })
    await post('Something else', turnId)
    expect(app.db.tables.messages.filter((m) => m.role === 'user').map((m) => m.content)).toEqual(['A short text'])
  })
})

describe('a whole evening alone', () => {
  /** Rolls everything that waits. Every die shows `face`, or its highest side. */
  const settle = async (face: number) => {
    for (let i = 0; i < 20; i++) {
      const { pending } = await view()
      if (pending?.kind !== 'roll') return
      const res = pending.rerolls ? await roll(undefined, newId(), { decision: 'keep' }) : await roll(pending.roll.dice.map((d) => Math.min(d, face)), newId(), pending.roll.critChoice ? { choice: 'double' } : {})
      expect(res.status).toBe(200)
    }
    throw new Error('The rolls never ended')
  }

  it('search, craft, fight, use, end and return, with every resource accounted for', async () => {
    // A place is searched. The app decides what is there.
    await turn('I go into the pharmacy.', `Glass crunches.${block('gamestate', { zone: { name: 'Pharmacy', loot: 'easy', theme: 'medical', attempts: 1 } })}`)
    await act({ type: 'scavenge' })
    await settle(8)
    expect((await view()).log.at(-1)!.outcome).toMatchObject({ success: true })

    // Materials are traded for and turned into something.
    const start = structuredClone(survivor())
    await turn('I trade with Alma.', `She nods.${block('gamestate', { offer: { from: 'Alma', gives: { materials: { rag: 1, alcohol: 1 } }, costs: { pills: 5 } } })}`)
    await act({ type: 'acceptOffer' })
    expect((await act({ type: 'craft', item: 'molotov' })).status).toBe(200)
    expect(survivor()).toMatchObject({ pills: start.pills - 5, materials: start.materials, throwables: { molotov: start.throwables.molotov + 1 } })

    // It is used in a fight, which goes on until it is over.
    await turn('I step out.', `A runner turns.${block('gamestate', { encounter: { enemies: [{ type: 'runner', count: 1 }], awareness: 'detected', distance: 'far', initiator: 'player', cover: 1 } })}`)
    const target = (await view()).survivor.encounter!.enemies[0].uid
    expect((await act({ type: 'throw', item: 'molotov', target })).status).toBe(200)
    await settle(9)
    expect(survivor().throwables.molotov).toBe(start.throwables.molotov)
    const loaded = survivor().guns[0].loaded
    let shots = 0
    for (let i = 0; i < 30 && survivor().encounter; i++) {
      const { phase } = survivor().encounter!
      if (phase === 'react') await act({ type: 'react', how: 'dodge' })
      else {
        const shot = await act({ type: 'attack', target })
        if (shot.status === 200) shots++
        else await act({ type: 'endTurn' })
      }
      await settle(9)
    }
    expect(survivor().encounter).toBeNull()
    expect(survivor().guns[0].loaded).toBe(loaded - shots)

    // The session ends, and the player comes back to the same survivor.
    await turn('🎲', 'It lies still.')
    app.replies.push(JSON.stringify({ title: 'The pharmacy', summary: 'Vera fought a runner.', recap: 'You won.', open_question: 'Who is Alma?' }))
    expect((await app.call('POST', `/session/${SESSION}/summarize`, {})).status).toBe(200)
    expect(prompt()).not.toMatch(/D&D|adventurer/i)
    const before = structuredClone(survivor())
    const back = await view()
    expect(back.survivor).toMatchObject({ health: before.health, pills: before.pills, journal: { name: 'Vera', motivation: 'Find the radio tower' } })
    expect(app.db.tables.game_states).toHaveLength(1)
    expect(app.db.tables.inventory_items ?? []).toHaveLength(0)
  })
})

describe('models', () => {
  it('keeps the chosen model, the game and the state when the player switches', async () => {
    await turn('One.', 'A.', { provider: 'claude' })
    const state = structuredClone(survivor())
    await turn('Two.', 'B.', { provider: 'openai' })
    expect(app.requests.map((r) => r.model)).toEqual(['claude-sonnet-5-6', 'gpt-6.3-astra'])
    expect(app.requests[1].messages.map((m) => m.content).join()).toContain('A.')
    const plain = (text: string) => text.replace(/\s+/g, ' ')
    expect(plain(app.requests[1].system)).toBe(plain(app.requests[0].system))
    expect(survivor()).toEqual(state)
    const { body } = app.requests[1]
    expect(body).not.toHaveProperty('temperature')
    expect(body).toMatchObject({ reasoning_effort: 'medium', stream_options: { include_usage: true } })
  })

  it('counts cached tokens once and every attempt', async () => {
    app.replies.push({ fail: 529 })
    await turn('One.', 'A.', { provider: 'claude' })
    await turn('Two.', 'B.', { provider: 'openai' })
    expect(app.db.tables.ai_usage).toMatchObject([
      { status: 'error', attempt: 1, input_tokens: null },
      { status: 'ok', attempt: 2, input_tokens: 160, cached_tokens: 60, output_tokens: 20, reasoning_tokens: 7, system_id: 'last-standing', task: 'story' },
      { status: 'ok', attempt: 1, input_tokens: 160, cached_tokens: 60, output_tokens: 20, reasoning_tokens: 5 },
    ])
    const { groups } = (await app.call('GET', '/ai/usage')).body
    expect(groups.find((g: { provider: string }) => g.provider === 'claude')).toMatchObject({ calls: 2, failed: 1, input: 160, cached: 60, withoutNumbers: 1 })
    expect(JSON.stringify(app.db.tables.ai_usage)).not.toMatch(/One|Two|Vera/)
  })

  it('keeps the cost of a model that has been replaced', async () => {
    await turn('One.', 'A.')
    Object.assign(app.db.tables.ai_usage[0], { model: 'claude-sonnet-4-6', input_tokens: 1000, cached_tokens: 0, cache_write_tokens: 0, output_tokens: 100 })
    const { groups, models } = (await app.call('GET', '/ai/usage')).body
    expect(groups[0]).toMatchObject({ modelName: 'Claude Sonnet 4.6', cost: 0.0045 })
    expect(models.map((m: { id: string }) => m.id)).not.toContain('claude-sonnet-4-6')
  })

  it('refuses a message that is too long instead of cutting it', async () => {
    const res = await turn('x'.repeat(13_000))
    expect(res).toMatchObject({ status: 413, body: { code: 'too_long' } })
    expect(app.requests).toHaveLength(0)
  })

  it('follows the level the player chose', async () => {
    expect((await app.call('PUT', '/ai/settings', { level: 'detailed', perModel: { 'gpt-6.3-astra': 'sparse', other: 'sparse' } })).body.settings).toEqual({ level: 'detailed', perModel: { 'gpt-6.3-astra': 'sparse' } })
    await turn('One.', 'A.')
    await turn('Two.', 'B.', { provider: 'openai' })
    expect(app.requests[0].body.max_tokens).toBe(4000 + 6000)
    expect(app.requests[0].body.output_config).toEqual({ effort: 'low' })
    expect(app.requests[1].body.max_completion_tokens).toBe(1500 + 6000)
  })
})

describe('a long session', () => {
  it('summarises once, from new messages only, and keeps the raw story', async () => {
    const say = async (n: number) => {
      const turnId = newId()
      await app.call('POST', `/session/${SESSION}/message`, { role: 'user', content: `Line ${n}`, turn_id: turnId })
      await new Promise((done) => setTimeout(done, 2))
      app.replies.push((r) => (r.stream ? `Answer ${n}` : 'MEMORY'), 'MEMORY: You promised Alma the scarf.')
      await turn(`Line ${n}`, undefined, { turn_id: turnId })
      app.replies = []
    }
    for (let n = 1; n <= 8; n++) await say(n)
    const summaries = app.requests.filter((r) => !r.stream)
    expect(summaries).toHaveLength(1)
    expect(summaries[0].messages[0].content).toContain('Line 1')
    expect(app.db.tables.messages).toHaveLength(16)
    expect(prompt()).toContain('[SCENE MEMORY')
    expect(prompt()).toContain('You promised Alma the scarf.')
    expect(app.requests.at(-1)!.messages.map((m) => m.content).join('\n')).not.toContain('Line 1\n')

    for (let n = 9; n <= 13; n++) await say(n)
    const second = app.requests.filter((r) => !r.stream)[1]
    expect(second.messages[0].content).toContain('You promised Alma the scarf.')
    expect(second.messages[0].content).not.toContain('Line 1\n')
  })

  it('reuses an unchanged beginning from turn to turn', async () => {
    await turn('One.', 'A.')
    await turn('Two.', `B.${block('gamestate', { timeAdvance: 3 })}`)
    await turn('Three.', 'C.')
    const systems = app.requests.map((r) => JSON.stringify(r.body.system))
    expect(new Set(systems).size).toBe(1)
    expect(systems[0].match(/cache_control/g)).toHaveLength(2)
  })
})
