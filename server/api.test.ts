// @vitest-environment node
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'
import express, { type Router } from 'express'
import type { AddressInfo } from 'net'
import { PostgrestEmulator, SERVICE_KEY } from './test/postgrest-emulator'

const holder = vi.hoisted(() => {
  process.env.OPENAI_API_KEY = 'test'
  process.env.ANTHROPIC_API_KEY = 'test'
  process.env.INWORLD_API_KEY = 'test'
  const state = { db: null as unknown as PostgrestEmulator, storage: [] as string[], paid: [] as string[], loginDown: false }
  // Anything leaving this computer would be a paid or third-party call.
  const realFetch = globalThis.fetch
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input instanceof Request ? input.url : input)
    if (url.startsWith('http://127.0.0.1')) return realFetch(input, init)
    state.paid.push(url)
    return new Response('{"error":{"message":"blocked in tests"}}', { status: 400, headers: { 'Content-Type': 'application/json' } })
  }) as typeof fetch
  return state
})

vi.mock('./lib/supabase-admin', async () => {
  const { createClient } = await import('@supabase/supabase-js')
  return {
    supabaseAdmin: createClient('http://db.test', SERVICE_KEY, {
      auth: { persistSession: false },
      global: {
        fetch: async (input, init) => {
          const url = String(input)
          if (holder.loginDown && url.includes('/auth/v1/')) return new Response('{}', { status: 500 })
          if (url.includes('/storage/v1/')) {
            holder.storage.push(`${init?.method} ${url} ${typeof init?.body === 'string' ? init.body : ''}`)
            return new Response('{"message":"none"}', { status: 400 })
          }
          return holder.db.fetch(input, init)
        },
      },
    }),
  }
})

const { api } = await import('./api')
const app = express()
app.use(express.json())
app.use('/api', api)
const server = app.listen(0)
const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`
afterAll(() => void server.close())

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const OWNER = id(1)
const STRANGER = id(2)
const MINE = id(10) // OWNER's campaign
const THEIRS = id(20) // STRANGER's campaign
const row = (n: number, campaign: string, more = {}) => ({ id: id(n), campaign_id: campaign, name: `Row ${n}`, ...more })

const seed = () => ({
  campaigns: [{ id: MINE, user_id: OWNER, name: 'Mine' }, { id: THEIRS, user_id: STRANGER, name: 'Theirs' }],
  sessions: [row(11, MINE), row(21, THEIRS)],
  messages: [row(12, MINE, { session_id: id(11), role: 'assistant', content: 'SECRET' })],
  npcs: [row(13, MINE)],
  npc_image_jobs: [row(95, MINE, { npc_id: id(13), status: 'rejected' })],
  factions: [row(14, MINE)],
  faction_reputation: [row(114, MINE, { faction_id: id(14), score: 50 })],
  world_locations: [row(15, MINE), row(115, MINE), row(25, THEIRS)],
  campaign_memories: [row(16, MINE, { content: 'SECRET' })],
  sidekicks: [row(17, MINE, { kit: 'warrior', stats: { con: 10, dex: 10 }, max_hp: 5, current_hp: 5 })],
  pdfs: [row(18, MINE, { user_id: OWNER, storage_path: `${OWNER}/${MINE}/book.pdf` })],
  rulebooks: [{ id: id(19), user_id: OWNER, storage_path: `${OWNER}/rulebooks/book.pdf` }],
  character_sheets: [row(110, MINE, { data: { hp: { current: 1, max: 5, temp: 0 }, level: 1 } })],
})

type Route = [method: string, path: string, body?: Record<string, unknown>]

/** Every route that touches something a player owns. */
const OWNED: Route[] = [
  ['POST', '/pdf/process', { campaign_id: MINE, storage_path: `${OWNER}/x.pdf`, filename: 'x.pdf' }],
  ['GET', `/pdf/list/${MINE}`],
  ['DELETE', `/pdf/${id(18)}`],
  ['POST', '/rag/search', { query: 'q', campaign_id: MINE }],
  ['POST', '/chat', { message: 'hi', campaign_id: MINE, session_id: id(11) }],
  ['POST', '/session', { campaign_id: MINE }],
  ['GET', `/session/list/${MINE}`],
  ['PATCH', `/session/${id(11)}`, { title: 'x' }],
  ['POST', `/session/${id(11)}/message`, { role: 'user', content: 'x' }],
  ['GET', `/session/${id(11)}/messages`],
  ['POST', `/session/${id(11)}/summarize`, {}],
  ['POST', '/character/save', { campaign_id: MINE, character: { hp: {} } }],
  ['PATCH', `/character/${MINE}/rest`, { type: 'long' }],
  ['POST', '/character/sync-dndb', { campaign_id: MINE, url: 'https://www.dndbeyond.com/characters/1' }],
  ['DELETE', `/character/${MINE}`],
  ['GET', `/character/${MINE}`],
  ['POST', `/npc/${id(13)}/ai-update`, { context: 'x' }],
  ['POST', '/image/generate', { campaign_id: MINE, type: 'location', data: {} }],
  ['GET', `/image/npc/${id(13)}`],
  ['GET', `/image/npc/${id(13)}/passages`],
  ['POST', `/image/npc/${id(13)}`, { job_id: id(95) }],
  ['POST', `/image/npc/${id(13)}/accept`, { job_id: id(95) }],
  ['GET', `/party/${MINE}`],
  ['GET', `/party/${MINE}/history`],
  ['POST', `/party/${MINE}/rules`, { rules: 'dnd-2024' }],
  ['GET', `/location/list/${MINE}`],
  ['GET', `/location/${id(15)}`],
  ['POST', '/location', { campaign_id: MINE, name: 'x' }],
  ['PATCH', `/location/${id(15)}`, { name: 'x' }],
  ['DELETE', `/location/${id(15)}`],
  ['POST', `/location/${id(15)}/connect/${id(115)}`, {}],
  ['GET', `/faction/list/${MINE}`],
  ['POST', '/faction', { campaign_id: MINE, name: 'x' }],
  ['PATCH', `/faction/${id(14)}`, { name: 'x' }],
  ['PATCH', `/faction/${id(14)}/reputation`, { campaign_id: MINE, change: 1 }],
  ['POST', '/travel/start', { campaign_id: MINE, from_id: id(15), to_id: id(115) }],
  ['GET', `/memory/list/${MINE}`],
  ['POST', '/memory', { campaign_id: MINE, content: 'x' }],
  ['PATCH', `/memory/${id(16)}`, { content: 'x' }],
  ['DELETE', `/memory/${id(16)}`],
  ['POST', '/tavern/generate', { campaign_id: MINE }],
  ['POST', '/loot/generate', { campaign_id: MINE, monster_name: 'x' }],
  ['POST', '/rulebook/process', { storage_path: `${OWNER}/x.pdf`, filename: 'x.pdf' }],
  ['GET', `/rulebook/list/${OWNER}`],
  ['DELETE', `/rulebook/${id(19)}`],
  ['GET', `/sidekick/list/${MINE}`],
  ['POST', '/sidekick', { campaign_id: MINE, name: 'x', kit: 'warrior', stats: { con: 10, dex: 10 } }],
  ['PATCH', `/sidekick/${id(17)}`, { name: 'x' }],
  ['PATCH', `/sidekick/${id(17)}/level`, { level: 2 }],
  ['DELETE', `/sidekick/${id(17)}`],
  ['GET', `/story/${MINE}/threads`],
  ['GET', `/game/${MINE}`],
  ['POST', `/game/${MINE}/action`, { actionId: id(90), action: { type: 'scavenge' } }],
  ['POST', `/game/${MINE}/roll`, { actionId: id(90) }],
  ['POST', `/game/${MINE}/leave`, {}],
  ['PATCH', `/rulebook/${id(19)}`, { system_id: 'dnd', kind: 'rules' }],
  ['GET', `/journal/${MINE}`],
  ['PUT', `/journal/${MINE}/entries/${id(91)}`, { comment: 'x' }],
  ['DELETE', `/journal/${MINE}/entries/${id(91)}`],
  ['PATCH', `/journal/${MINE}/state`, { recipe: 'shiv' }],
  ['POST', `/journal/${MINE}/search`, { query: 'row' }],
  ['GET', `/journal/${MINE}/messages/${id(12)}`],
]
/** Routes that need a login but touch nothing owned. */
const LOGIN_ONLY: Route[] = [
  ['GET', '/pdf/last-error'],
  ['GET', '/ai/usage'],
  ['GET', '/ai/settings'],
  ['PUT', '/ai/settings', { level: 'sparse' }],
  ['POST', '/game', { system_id: 'dnd' }],
  ['POST', '/oracle/fate', { odds: '50/50', chaosFactor: 5 }],
  ['POST', '/oracle/event', {}],
  ['GET', '/tts/voices'],
  ['POST', '/tts/stream', { text: 'x', speaker: 'dm' }],
  ['POST', '/tts', { text: 'x', speaker: 'dm' }],
]
const ALL = [...OWNED, ...LOGIN_ONLY]

const call = (as: string | null, [method, path, body]: Route) =>
  fetch(base + path, {
    method,
    headers: { ...(body && { 'Content-Type': 'application/json' }), ...(as && { Authorization: `Bearer user:${as}` }) },
    body: body && JSON.stringify(body),
  })
const expectUntouched = () => {
  expect(holder.db.writes).toEqual([])
  expect(holder.storage).toEqual([])
  expect(holder.paid).toEqual([])
}

beforeEach(() => {
  holder.db = new PostgrestEmulator(seed())
  holder.storage = []
  holder.paid = []
  holder.loginDown = false
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.spyOn(console, 'log').mockImplementation(() => {})
})

describe('access to the API', () => {
  it('is tested here for every route that exists', () => {
    type Layer = { route?: { stack: unknown[] }; handle: Partial<Router> & { stack?: Layer[] } }
    const count = (layers: Layer[]): number => layers.reduce((n, l) => n + (l.route ? l.route.stack.length : count(l.handle.stack ?? [])), 0)
    // A new route must be added to a list above. The extra one is /health.
    expect(count(api.stack as unknown as Layer[])).toBe(ALL.length + 1)
  })

  it.each(ALL)('%s %s refuses a caller who is not signed in', async (...route) => {
    expect((await call(null, route)).status).toBe(401)
    expect((await fetch(base + route[1], { method: route[0], headers: { Authorization: 'Bearer forged' } })).status).toBe(401)
    expectUntouched()
  })

  it.each(OWNED)('%s %s hides it from another player', async (...route) => {
    const res = await call(STRANGER, route)
    expect(res.status).toBe(404)
    expect(await res.text()).not.toContain('SECRET')
    // Claiming to be the owner in the request changes nothing.
    if (route[2]) expect((await call(STRANGER, [route[0], route[1], { ...route[2], user_id: OWNER }])).status).toBe(404)
    expectUntouched()
  })

  it.each(OWNED)('%s %s lets the owner through', async (...route) => {
    expect([401, 403, 404, 503]).not.toContain((await call(OWNER, route)).status)
  })

  it('keeps the health check open', async () => {
    expect((await call(null, ['GET', '/health'])).status).toBe(200)
  })

  it('does not blame the player when the login service is down', async () => {
    holder.loginDown = true
    expect((await call(OWNER, ['GET', `/session/list/${MINE}`])).status).toBe(503)
  })
})

describe('mixing two campaigns', () => {
  it.each<Route>([
    ['PATCH', `/session/${id(11)}`, { campaign_id: THEIRS }],
    ['POST', '/chat', { message: 'hi', campaign_id: MINE, session_id: id(21) }],
    ['POST', '/travel/start', { campaign_id: MINE, from_id: id(15), to_id: id(25) }],
    ['POST', `/location/${id(15)}/connect/${id(25)}`, {}],
    ['POST', '/pdf/process', { campaign_id: MINE, storage_path: `${STRANGER}/x.pdf`, filename: 'x.pdf' }],
    ['POST', '/pdf/process', { campaign_id: MINE, storage_path: `${OWNER}/../${STRANGER}/x.pdf`, filename: 'x.pdf' }],
    ['POST', '/rulebook/process', { storage_path: `${STRANGER}/x.pdf`, filename: 'x.pdf' }],
    ['POST', '/session', { campaign_id: 'not-an-id' }],
  ])('%s %s %j is refused', async (...route) => {
    expect((await call(OWNER, route)).status).toBe(404)
    expectUntouched()
  })

  it.each([
    `${OWNER}/%2e%2e/${STRANGER}/x.pdf`, `${OWNER}/..\\${STRANGER}/x.pdf`, `${OWNER}/.\t./${STRANGER}/x.pdf`,
    `${OWNER}/%2e%2e%2f${STRANGER}/x.pdf`, `${OWNER}/x.pdf?a`, `${OWNER}/x.pdf#a`, `${OWNER}/`, `${OWNER}//x.pdf`, OWNER,
  ])('refuses the disguised path %j', async (path) => {
    for (const route of ['/pdf/process', '/rulebook/process']) {
      expect((await call(OWNER, ['POST', route, { campaign_id: MINE, storage_path: path, filename: 'x.pdf' }])).status).toBe(404)
    }
    expectUntouched()
  })

  it('accepts the paths the app creates', async () => {
    for (const path of [`${OWNER}/${MINE}/1766770000000-Lost Mine (v1.2)_final-å.pdf`.replace('å', 'a_'), `${OWNER}/rulebooks/1766770000000-_.pdf`]) {
      expect((await call(OWNER, ['POST', '/rulebook/process', { storage_path: path, filename: 'x.pdf' }])).status).toBe(200)
    }
  })

  it('refuses a list as body, which could carry a hidden campaign', async () => {
    const res = await call(OWNER, ['PATCH', `/session/${id(11)}`, [{ campaign_id: THEIRS }] as never])
    expect(res.status).toBe(400)
    expectUntouched()
  })

  it('never deletes a file outside the player folder', async () => {
    holder.db.tables.pdfs[0].storage_path = `${STRANGER}/x.pdf`
    expect((await call(OWNER, ['DELETE', `/pdf/${id(18)}`])).status).toBe(200)
    expect(holder.storage).toEqual([])
  })
})
