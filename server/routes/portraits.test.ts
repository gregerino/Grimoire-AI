// @vitest-environment node
// Pictures of people. The provider is a stand-in: nothing is ever paid for here.
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { block, OWNER, STRANGER, TestApp, testId as id } from '../test/app'

const app = new TestApp()
beforeAll(() => app.start())
afterAll(() => app.stop())

const CAMPAIGN = id(10), SESSION = id(11), OTHER = id(20), NPC = id(13)
const OLD = 'https://pictures.test/old.png'
let next = 100
const newId = () => id(next++)
beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  app.reset({
    campaigns: [{ id: CAMPAIGN, user_id: OWNER, name: 'Coast', image_generation_enabled: true }, { id: OTHER, user_id: STRANGER, name: 'Theirs', image_generation_enabled: true }],
    sessions: [{ id: SESSION, campaign_id: CAMPAIGN }],
    npcs: [], messages: [],
  })
})
const person = (more = {}) => { app.db.tables.npcs.push({ id: NPC, campaign_id: CAMPAIGN, name: 'Mirelle', portrait_url: null, description: null, is_alive: true, notes: 'PRIVATE', ...more }) }
const looks = (description = 'a red scarf, grey hair') => { (app.db.tables.npc_appearances ??= []).push({ id: newId(), campaign_id: CAMPAIGN, npc_id: NPC, version: 1, description, source: 'scene', message_id: null }) }
const draw = (more = {}, who = NPC) => app.call('POST', `/image/npc/${who}`, { job_id: newId(), ...more })
const answer = (what: string, job: string) => app.call('POST', `/image/npc/${NPC}/${what}`, { job_id: job })
const say = (reply: string) => { app.replies.push(reply); return app.stream('/chat', { message: 'I look', campaign_id: CAMPAIGN, session_id: SESSION, turn_id: newId(), provider: 'claude' }) }
const npcs = () => app.db.tables.npcs
const url = () => npcs().find((n) => n.id === NPC)!.portrait_url

describe('a meeting in the story', () => {
  it('saves what can be seen, and makes no picture', async () => {
    await say(`A woman with grey hair and a red scarf stands beside a tall man in a brass mask.${block('gamestate', { npcMet: { name: 'Mirelle', race: 'Human', occupation: 'Smith', disposition: 'neutral', appearance: 'grey hair, a red scarf, secretly the royal assassin' } })}`)
    expect(npcs()).toHaveLength(1)
    // What the text did not say is not kept.
    expect(app.db.tables.npc_appearances).toMatchObject([{ npc_id: npcs()[0].id, description: 'grey hair, a red scarf', source: 'scene' }])
    expect(app.pictures).toEqual([])
    await draw({}, npcs()[0].id as string)
    expect(app.pictures).toHaveLength(1)
    expect(app.pictures[0]).toContain('red scarf')
    expect(app.pictures[0]).not.toMatch(/mask|assassin|Mirelle/)
  })
  it('keeps the picture when a new detail is told', async () => {
    person({ portrait_url: OLD }); looks()
    await say(`Mirelle wears a blue cloak today.${block('gamestate', { npcMet: { npcId: NPC, name: 'Mirelle', race: '', occupation: '', disposition: 'neutral', appearance: 'a blue cloak' } })}`)
    expect(app.pictures).toEqual([])
    expect(url()).toBe(OLD)
  })
})

describe('asking for a picture', () => {
  it('shows the first one at once, without touching anything else', async () => {
    person(); looks()
    const before = JSON.stringify(app.db.tables.campaigns)
    const res = await draw()
    expect(res.body.job).toMatchObject({ status: 'accepted' })
    expect(url()).toBe(res.body.job.url)
    expect(app.requests).toEqual([])
    expect(JSON.stringify(app.db.tables.campaigns)).toBe(before)
    expect(app.pictures[0]).not.toContain('PRIVATE')
  })
  it('makes one picture for two presses at the same time', async () => {
    person(); looks()
    let open = () => {}
    app.pictureGate = new Promise((done) => { open = done })
    const first = draw()
    await vi.waitFor(() => expect(app.pictures).toHaveLength(1))
    const second = await draw()
    expect(second.body.job.status).toBe('running')
    open()
    expect((await first).body.job.id).toBe(second.body.job.id)
    expect(app.pictures).toHaveLength(1)
  })
  it('answers a repeated request with the same job', async () => {
    person(); looks()
    const job_id = newId()
    await draw({ job_id })
    expect((await draw({ job_id })).body.job.status).toBe('accepted')
    expect(app.pictures).toHaveLength(1)
  })
  it('asks for a passage when nothing is known, and pays for nothing', async () => {
    person()
    app.db.tables.messages.push({ id: id(50), campaign_id: CAMPAIGN, session_id: SESSION, role: 'assistant', content: 'The door opens.\n\nMirelle has a scar and black boots.', created_at: '2026-01-01' })
    expect(await draw()).toMatchObject({ status: 422, body: { code: 'no_description' } })
    expect(app.pictures).toEqual([])
    const { passages } = (await app.call('GET', `/image/npc/${NPC}/passages`)).body
    expect(passages).toMatchObject([{ messageId: id(50), index: 1 }])
    app.replies.push('a scar, black boots, golden eyes')
    expect((await draw({ passage: passages[0] })).body.job.status).toBe('accepted')
    expect(app.pictures[0]).toContain('a scar, black boots')
    expect(app.pictures[0]).not.toContain('golden')
  })
  it('refuses a passage from another campaign', async () => {
    person()
    app.db.tables.messages.push({ id: id(51), campaign_id: OTHER, session_id: null, role: 'assistant', content: 'Mirelle has a scar.', created_at: '2026-01-01' })
    expect((await draw({ passage: { messageId: id(51), index: 0 } })).status).toBe(422)
    expect(app.requests).toEqual([])
    expect((await app.call('POST', `/image/npc/${NPC}`, { job_id: newId() }, STRANGER)).status).toBe(404)
  })
  it('waits for a yes before it replaces a picture', async () => {
    person({ portrait_url: OLD }); looks()
    const { job } = (await draw()).body
    expect(job.status).toBe('ready')
    expect(url()).toBe(OLD)
    expect((await answer('reject', job.id)).body.job.status).toBe('rejected')
    expect((await answer('accept', job.id)).body.job.status).toBe('rejected')
    expect(url()).toBe(OLD)
    const second = (await draw()).body.job
    expect(second.url).not.toBe(job.url)
    expect((await answer('accept', second.id)).body.job.status).toBe('accepted')
    expect(url()).toBe(second.url)
  })
  it('never lets a late result replace a picture the player has chosen', async () => {
    person(); looks()
    let open = () => {}
    app.pictureGate = new Promise((done) => { open = done })
    const late = draw()
    await vi.waitFor(() => expect(app.pictures).toHaveLength(1))
    npcs()[0].portrait_url = 'https://pictures.test/mine.png'
    open()
    expect((await late).body.job.status).toBe('stale')
    expect(url()).toBe('https://pictures.test/mine.png')
  })
  it('keeps the old picture when it fails, and can be tried again', async () => {
    person({ portrait_url: OLD }); looks()
    app.pictureFails = true
    expect((await draw()).body.job.status).toBe('failed')
    expect(url()).toBe(OLD)
    app.pictureFails = false
    expect((await draw()).body.job.status).toBe('ready')
  })
  it('does nothing when pictures are turned off or the database is not ready', async () => {
    person(); looks()
    app.db.tables.campaigns[0].image_generation_enabled = false
    expect((await draw()).body.reason).toBe('disabled')
    app.db.partyMigrated = false
    expect((await draw()).body.code).toBe('needs_migration')
    expect(app.pictures).toEqual([])
  })
})
