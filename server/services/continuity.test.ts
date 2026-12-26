// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest'
import express from 'express'
import type { AddressInfo } from 'net'
import { PostgrestEmulator, SERVICE_KEY } from '../test/postgrest-emulator'

const holder = vi.hoisted(() => ({ db: null as unknown as PostgrestEmulator, reply: '', system: '', fail: false }))

vi.mock('../lib/supabase-admin', async () => {
  const { createClient } = await import('@supabase/supabase-js')
  return {
    supabaseAdmin: createClient('http://db.test', SERVICE_KEY, {
      auth: { persistSession: false },
      global: { fetch: (input, init) => holder.db.fetch(input, init) },
    }),
  }
})

vi.mock('../lib/ai-provider', () => ({
  OPENAI_MODEL: 'test',
  resolveProvider: () => 'claude',
  createCompletion: async () => {
    if (holder.fail) throw new Error('model unavailable')
    return holder.reply
  },
  openai: { embeddings: { create: async () => { throw new Error('no embeddings in tests') } } },
  anthropic: {
    messages: {
      stream: ({ system }: { system: string }) => {
        holder.system = system
        const on: Record<string, (arg?: unknown) => void> = {}
        setTimeout(() => {
          // Uneven chunks, so fences are split across them.
          for (const chunk of holder.reply.match(/[\s\S]{1,7}/g) ?? []) on.text(chunk)
          if (holder.fail) on.error(new Error('stream broke'))
          on.end()
        })
        return { on: (event: string, fn: (arg?: unknown) => void) => { on[event] = fn } }
      },
    },
  },
}))

const { chatRoutes } = await import('../routes/chat')
const { sessionRoutes } = await import('../routes/session')
const { storyRoutes } = await import('../routes/story')

const { requireUser } = await import('../lib/auth')

const app = express()
app.use(express.json())
app.use('/api', requireUser)
app.use('/api/chat', chatRoutes)
app.use('/api/session', sessionRoutes)
app.use('/api/story', storyRoutes)
const server = app.listen(0)
const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`

const A = '11111111-1111-4111-8111-111111111111'
const B = '22222222-2222-4222-8222-222222222222'
const S1 = '33333333-3333-4333-8333-333333333333'
const S2 = '44444444-4444-4444-8444-444444444444'
const KLARG = '55555555-5555-4555-8555-555555555555'

beforeEach(() => {
  holder.fail = false
  holder.system = ''
  vi.spyOn(console, 'error').mockImplementation(() => {})
  holder.db = new PostgrestEmulator({
    campaigns: [{ id: A, user_id: 'u1', name: 'A', character_name: 'Mira', world_day: 2 }, { id: B, user_id: 'u2', name: 'B' }],
    sessions: [{ id: S1, campaign_id: A }, { id: S2, campaign_id: B }],
    npcs: [{ id: KLARG, campaign_id: A, name: 'Klarg' }],
  })
})

const block = (state: unknown) => `\n\`\`\`gamestate\n${JSON.stringify(state)}\n\`\`\``

async function turn(reply: string, over: Record<string, unknown> = {}, token = 'user:u1') {
  holder.reply = reply
  const res = await fetch(`${base}/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ message: 'I listen.', campaign_id: A, session_id: S1, history: [{ role: 'user', content: 'hi' }], ...over }),
  })
  return res.text()
}
const rows = (table: string) => holder.db.tables[table] ?? []

describe('a promise', () => {
  it('returns once, is settled, and stays settled', async () => {
    await turn(`Klarg grins.${block({ storyThreads: [{ action: 'open', kind: 'debt', summary: 'You owe Klarg a share of the treasure.', people: ['Klarg'], trigger: 'A goblin messenger finds the player', secret: 'Klarg plans to betray them' }] })}`)
    expect(rows('story_threads')).toHaveLength(1)
    const thread = rows('story_threads')[0] as { id: string; npc_ids: string[]; status: string }
    expect(thread.npc_ids).toEqual([KLARG])
    const ref = thread.id.slice(0, 8)

    await turn(`A goblin steps out. "Klarg says it is time."${block({ storyThreads: [{ action: 'surface', id: ref }] })}`)
    expect(holder.system).toContain('(debt, open) You owe Klarg')
    expect(thread.status).toBe('surfaced')

    await turn(`He counts the coins.${block({ storyThreads: [{ action: 'resolve', id: ref, outcome: 'You paid in full.' }] })}`)
    expect(holder.system).toContain('ALREADY BROUGHT UP')
    expect(thread).toMatchObject({ status: 'resolved', outcome: 'You paid in full.' })

    // The model tries to collect the same debt again.
    await turn(`Hm.${block({ storyThreads: [{ action: 'surface', id: ref }, { action: 'open', kind: 'debt', summary: 'You still owe Klarg a share of the treasure' }] })}`)
    expect(holder.system).toMatch(/Settled\. Never demand[\s\S]*You paid in full/)
    expect(holder.system).not.toContain('(debt, open)')
    expect(rows('story_threads')).toHaveLength(1)
    expect(thread.status).toBe('resolved')
  })

  it('waits for in-story days, not real ones', async () => {
    await turn(`Ok.${block({ storyThreads: [{ action: 'open', kind: 'world', summary: 'The Redbrands visited the merchant.', dueInDays: 2 }] })}`)
    await turn('Quiet morning.')
    expect(holder.system).not.toContain('Redbrands visited')

    await turn(`You travel on.${block({ timeAdvance: 48 })}`)
    expect(rows('campaigns')[0]).toMatchObject({ world_day: 4, world_hour: 8 })
    await turn('You arrive.')
    expect(holder.system).toContain('Redbrands visited')
    expect(holder.system).toContain('The player does not know this yet')
  })
})

describe('hidden information', () => {
  it('never reaches the browser through the stream', async () => {
    const body = await turn(`The goblin bows.\n\`\`\`suggestions\n["Bow to the goblin", "Ask about Iarno"]\n\`\`\`${block({ memoryUpdate: 'SECRET-MEMORY', storyThreads: [{ action: 'open', kind: 'promise', summary: 'You promised to return.', secret: 'SECRET-PLAN', trigger: 'SECRET-TRIGGER' }] })}`)
    expect(body).not.toMatch(/SECRET|Iarno|storyThreads|```/)
    expect(body).toContain('Bow to the goblin')
    const text = [...body.matchAll(/"content":"((?:[^"\\]|\\.)*)"/g)].map((m) => JSON.parse(`"${m[1]}"`)).join('')
    expect(text.trim()).toBe('The goblin bows.')
  })

  it('is left out of the threads endpoint, which only answers the owner', async () => {
    holder.db.tables.story_threads = [
      { id: 't1', campaign_id: A, kind: 'debt', summary: 'Known', known_to_player: true, dm_secret: 'SECRET', trigger_hint: 'SECRET', npc_ids: [], status: 'surfaced', outcome: 'SECRET', created_at: '1' },
      { id: 't2', campaign_id: A, kind: 'world', summary: 'SECRET', known_to_player: false, npc_ids: [], status: 'open', created_at: '2' },
    ]
    const get = (token?: string) => fetch(`${base}/story/${A}/threads`, { headers: token ? { Authorization: `Bearer ${token}` } : {} })
    const own = await (await get('user:u1')).text()
    expect(own).toContain('Known')
    expect(own).not.toContain('SECRET')
    expect((await get('user:u2')).status).toBe(404)
    expect((await get()).status).toBe(401)
  })
})

describe('chat', () => {
  it('answers only the owner, before reading or calling a model', async () => {
    expect(await turn('SECRET', {}, 'user:u2')).toContain('404')
    expect(await turn('SECRET', { user_id: 'u1' }, 'nobody')).toContain('401')
    expect(holder.system).toBe('')
    expect(holder.db.writes).toEqual([])
  })
})

describe('people', () => {
  it('keeps memories with the right person and campaign', async () => {
    holder.db.tables.npcs.push({ id: 'other', campaign_id: B, name: 'Toblen', disposition: 'neutral', is_alive: true })
    await turn(`Hi.${block({ npcMet: { name: 'Toblen', disposition: 'friendly' }, npcInteraction: { npcName: 'Toblen', summary: 'You told him about Avernus.' } })}`)
    const toblen = rows('npcs').find((n) => n.name === 'Toblen' && n.campaign_id === A)!
    expect(rows('npc_interaction_logs')).toEqual([expect.objectContaining({ npc_id: toblen.id, campaign_id: A })])

    await turn('Hello again.', { message: 'I greet Toblen and Klarg.' })
    expect(holder.system).toMatch(/- Toblen \[npc:.{8}\] \(friendly\)\n {2}• You told him about Avernus\.\n- Klarg|- Klarg.*\n- Toblen \[npc:.{8}\] \(friendly\)\n {2}• You told him/)
  })

  it('asks the player about a similar name instead of adding or merging', async () => {
    holder.db.tables.npcs.push({ id: 'sildar', campaign_id: A, name: 'Sildar Hallwinter', disposition: 'friendly', is_alive: true })
    const state = block({ npcMet: { name: 'Sildar', disposition: 'neutral' }, npcInteraction: { npcName: 'Sildar', summary: 'You shared a meal.' } })
    await turn(`A man waves.${state}`)
    expect(rows('npcs')).toHaveLength(2)
    expect(rows('npc_interaction_logs')).toHaveLength(0)
    expect(rows('npc_reviews')).toEqual([expect.objectContaining({ npc_name: 'Sildar', candidate_ids: ['sildar'], status: 'open', interaction: expect.objectContaining({ summary: 'You shared a meal.' }) })])
  })
})

describe('saving a turn', () => {
  it('stores the reply once, with loot and coins', async () => {
    await turn(`A chest!${block({ lootFound: [{ name: 'Rope', category: 'gear', weight: 5 }], currencyFound: { gp: 3 } })}`)
    expect(rows('messages')).toEqual([expect.objectContaining({ role: 'assistant', content: 'A chest!' })])
    expect(rows('inventory_items')).toEqual([expect.objectContaining({ name: 'Rope', weight: 5 })])
    expect(rows('campaign_currency')).toEqual([expect.objectContaining({ gp: 3 })])
  })

  it('does not store a broken reply or write to another campaign', async () => {
    await turn('Hello.', { session_id: S2 })
    holder.fail = true
    expect(await turn('Half a sen')).toContain('stream broke')
    expect(rows('messages')).toHaveLength(0)
  })

  it('works before the migration has run', async () => {
    holder.db.migrated = false
    await turn('Hello.\n```suggestions\n["Wave"]\n```' + block({ storyThreads: [{ action: 'open', kind: 'promise', summary: 'x y z' }] }))
    expect(rows('messages')).toHaveLength(1)
  })

  it('hearing about a place does not move the player', async () => {
    await turn(`He points north.${block({ locationUpdate: { name: 'Cragmaw Castle', type: 'fort', status: 'known' } })}`)
    expect(rows('campaigns')[0].current_location_id).toBeNull()
    await turn(`You enter.${block({ locationUpdate: { name: 'Stonehill Inn', type: 'building', status: 'visited' } })}`)
    expect(rows('campaigns')[0].current_location_id).toBe(rows('world_locations').find((l) => l.name === 'Stonehill Inn')!.id)
  })

  it('gives a new session the end of the previous one', async () => {
    holder.db.tables.messages = [{ id: 'm', session_id: 'old', campaign_id: A, role: 'assistant', content: 'You fall asleep at the inn.', created_at: '2026-01-01' }]
    await turn('Morning.', { history: [] })
    expect(holder.system).toMatch(/WHERE THE STORY LEFT OFF[\s\S]*You fall asleep at the inn/)
  })
})

describe('personal goals', () => {
  it('can be logged but never completed by the DM', async () => {
    holder.db.tables.quests = [{ id: 'q', campaign_id: A, title: 'Find someone to trust', status: 'active', priority: 'personal', description: 'Mine', updates: [] }]
    await turn(`Hm.${block({ questUpdate: { title: 'Find someone to trust', status: 'completed', description: 'Changed', update: 'You told Toblen the truth.' } })}`)
    expect(rows('quests')[0]).toMatchObject({ status: 'active', description: 'Mine', updates: [expect.objectContaining({ text: 'You told Toblen the truth.' })] })
    expect(holder.system).toContain('[personal goal] Find someone to trust')
  })
})

describe('ending a session', () => {
  const end = () => fetch(`${base}/session/${S1}/summarize`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer user:u1' }, body: JSON.stringify({ campaign_id: A }) })
  beforeEach(() => {
    holder.db.tables.messages = [{ id: 'm', session_id: S1, campaign_id: A, role: 'assistant', content: 'He nods. The fire dies.', created_at: '1' }]
  })

  it('writes the entry and a recap, and keeps one memory if ended twice', async () => {
    holder.reply = 'TITLE: A Quiet Fire\n\nI sat by the fire.\n\nRECAP: You sat by the fire. You planned to leave at dawn.\nQUESTION: Do you leave now?'
    await end()
    await end()
    expect(rows('sessions')[0]).toMatchObject({ title: 'A Quiet Fire', summary: 'I sat by the fire.', recap: 'You sat by the fire. You planned to leave at dawn.', open_question: 'Do you leave now?' })
    expect(rows('campaign_memories')).toHaveLength(1)
  })

  it('still ends, with an excerpt, when the model fails', async () => {
    holder.fail = true
    expect((await end()).status).toBe(200)
    expect(rows('sessions')[0]).toMatchObject({ recap: 'He nods. The fire dies.', summary: null })
    expect(rows('sessions')[0].ended_at).toBeTruthy()
  })
})
