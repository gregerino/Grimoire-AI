// Measures what the app sends to the models during a long session. Runs the
// real routes in this process against the in-memory database. Every model and
// embedding call is answered here, so nothing is sent anywhere and nothing is
// billed. Usage: npx tsx scripts/bench/token-benchmark.ts <label> [turns]
//
// Token counts are CALCULATED with the o200k_base tokenizer that ships with
// js-tiktoken. It approximates OpenAI models and only estimates Claude.
import fs from 'node:fs'
import http from 'node:http'
import type { AddressInfo } from 'node:net'
import { Tiktoken } from 'js-tiktoken/lite'
import o200k from 'js-tiktoken/ranks/o200k_base'
import { PostgrestEmulator, SERVICE_KEY, type Tables } from '../../server/test/postgrest-emulator'
import { OLD_PROMISE, dndReply, lastStandingReply, playerLine, sceneMemory, sourceChunk } from './script'
import { createSurvivor } from '../../src/games/last-standing/state'
import { BIO } from '../../src/games/last-standing/data'

const label = process.argv[2] ?? 'run'
const TURNS = Number(process.argv[3] ?? 60)
const USER = '00000000-0000-4000-8000-000000000001'

Object.assign(process.env, {
  VITE_SUPABASE_URL: 'http://db.test', SUPABASE_SERVICE_ROLE_KEY: SERVICE_KEY,
  ANTHROPIC_API_KEY: 'test', OPENAI_API_KEY: 'test', INWORLD_API_KEY: '', ADMIN_USER_ID: '', SENTRY_DSN: '',
})
delete process.env.ANTHROPIC_BASE_URL
delete process.env.OPENAI_BASE_URL

const encoder = new Tiktoken(o200k)
const count = (text: string) => (text ? encoder.encode(text, [], []).length : 0)

interface Call { kind: 'story' | 'background' | 'embedding'; turn: number; input: number; stable: number; reused: number; output: number; parts: Record<string, number>; sawPromise: boolean }
let calls: Call[] = []
let db = new PostgrestEmulator()
let turnNo = 0
let nextReply: (prompt: string, background: boolean) => string = (prompt) => prompt

/** Sorts the system prompt into the parts the report asks for. */
function splitSystem(system: string): Record<string, number> {
  const take = (pattern: RegExp) => {
    const found = system.match(pattern) ?? []
    system = system.replace(pattern, '')
    return count(found.join('\n'))
  }
  const rules = take(/\[(?:SOURCE MATERIAL|RULE EXCERPTS)[\s\S]*?\[END (?:SOURCE MATERIAL|RULE EXCERPTS)\]/g)
  const memories = take(/\[(?:CAMPAIGN MEMORY|PEOPLE AND WHAT|STORY THREADS|WHERE THE STORY|SCENE MEMORY)[\s\S]*?\[END(?: [A-Z ]+)?\]/g)
  const state = take(/\[(?:CAMPAIGN CONTEXT|DM NOTES|GAME STATE|RESOLVED ACTION)[\s\S]*?\[END [A-Z ]+\]/g)
  return { rules, memories, state, instructions: count(system) }
}

const textOf = (content: unknown): string =>
  typeof content === 'string' ? content : Array.isArray(content) ? content.map((b) => b.text ?? '').join('\n') : ''

/** Where the previous story request ended each reusable part. */
let marks: string[] = []
/** The part of this request a provider could reuse from the one before it. */
function reusable(body: Record<string, unknown>): number {
  type Block = { text?: string; cache_control?: unknown; prompt_cache_breakpoint?: unknown }
  const blocks: Block[] = [body.system, ...(body.messages as { role: string; content: unknown }[]).flatMap((m) => [[{ text: `<${m.role}>` }], m.content])]
    .flatMap((c) => (typeof c === 'string' ? [{ text: c }] : (c as Block[] | undefined) ?? []))
  let text = ''
  const ends: string[] = []
  for (const b of blocks) {
    text += `${b.text ?? ''}\n`
    if (b.cache_control || b.prompt_cache_breakpoint) ends.push(text)
  }
  const hit = marks.filter((m) => text.startsWith(m)).sort((a, b) => b.length - a.length)[0]
  marks = ends
  return hit ? count(hit) : 0
}

function record(body: Record<string, unknown>): string {
  const messages = body.messages as { role: string; content: unknown }[]
  const system = [textOf(body.system), ...messages.filter((m) => m.role === 'system' || m.role === 'developer').map((m) => textOf(m.content))].filter(Boolean).join('\n\n')
  const talk = messages.filter((m) => m.role === 'user' || m.role === 'assistant').map((m) => textOf(m.content)).join('\n')
  // The per-turn data may travel with the last player message instead of the system prompt.
  const last = textOf(messages.at(-1)?.content)
  const inTalk = splitSystem(last)
  const embedded = inTalk.rules + inTalk.memories + inTalk.state
  const parts = splitSystem(system)
  parts.rules += inTalk.rules
  parts.memories += inTalk.memories
  parts.state += inTalk.state
  parts.conversation = count(talk) - embedded
  parts.tools = body.tools ? count(JSON.stringify(body.tools)) : 0
  const reply = nextReply(body.stream ? system : last, !body.stream)
  const cached = Array.isArray(body.system) ? (body.system as { text: string; cache_control?: unknown }[]) : []
  const mark = cached.findLastIndex((b) => b.cache_control)
  const stable = mark >= 0 ? count(cached.slice(0, mark + 1).map((b) => b.text).join('\n')) : 0
  calls.push({
    kind: body.stream ? 'story' : 'background', turn: turnNo, stable, reused: body.stream ? reusable(body) : 0, output: count(reply), parts,
    input: Object.values(parts).reduce((a, b) => a + b, 0),
    sawPromise: OLD_PROMISE.test(system + talk),
  })
  return reply
}

const sse = (events: [string | null, unknown][]) =>
  new Response(events.map(([name, data]) => `${name ? `event: ${name}\n` : ''}data: ${typeof data === 'string' ? data : JSON.stringify(data)}\n\n`).join(''), { headers: { 'Content-Type': 'text/event-stream' } })
const json = (body: unknown) => new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } })

const realFetch = globalThis.fetch
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = String(input instanceof Request ? input.url : input)
  if (url.startsWith('http://127.0.0.1')) return realFetch(input, init)
  if (url.startsWith('http://db.test')) {
    const rpc = url.match(/\/rpc\/(\w+)/)?.[1]
    if (rpc) {
      const args = JSON.parse(String(init?.body ?? '{}')) as { match_count?: number }
      return json(Array.from({ length: args.match_count ?? 5 }, (_, i) => ({ id: `c${i}`, content: sourceChunk(turnNo, i), similarity: 0.6 - i * 0.03, metadata: { filename: 'test.pdf', chunk_index: i } })))
    }
    return db.fetch(input, init)
  }
  const body = JSON.parse(String(init?.body ?? '{}'))
  if (url.endsWith('/embeddings')) {
    const input = count([body.input].flat().join('\n'))
    calls.push({ kind: 'embedding', turn: turnNo, input, stable: 0, reused: 0, output: 0, parts: { search: input }, sawPromise: false })
    return json({ data: [{ embedding: Array(1536).fill(0), index: 0 }], model: 'test', usage: { prompt_tokens: input, total_tokens: input } })
  }
  if (url.includes('anthropic.com')) {
    const text = record(body)
    const message = { id: 'm', type: 'message', role: 'assistant', model: body.model, content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } }
    if (!body.stream) return json({ ...message, content: [{ type: 'text', text }], stop_reason: 'end_turn' })
    return sse([
      ['message_start', { type: 'message_start', message }],
      ['content_block_start', { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } }],
      ['content_block_delta', { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text } }],
      ['content_block_stop', { type: 'content_block_stop', index: 0 }],
      ['message_delta', { type: 'message_delta', delta: { stop_reason: 'end_turn', stop_sequence: null }, usage: { output_tokens: 1 } }],
      ['message_stop', { type: 'message_stop' }],
    ])
  }
  if (url.endsWith('/chat/completions')) {
    const text = record(body)
    if (!body.stream) return json({ id: 'c', object: 'chat.completion', model: body.model, choices: [{ index: 0, message: { role: 'assistant', content: text }, finish_reason: 'stop' }], usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 } })
    return sse([
      [null, { id: 'c', object: 'chat.completion.chunk', model: body.model, choices: [{ index: 0, delta: { role: 'assistant', content: text }, finish_reason: null }] }],
      [null, { id: 'c', object: 'chat.completion.chunk', model: body.model, choices: [{ index: 0, delta: {}, finish_reason: 'stop' }] }],
      [null, '[DONE]'],
    ])
  }
  throw new Error(`Blocked call to ${new URL(url).host}`)
}) as typeof fetch

async function main() {
const { api } = await import('../../server/api')
const { forgetSearches } = await import('../../server/services/library')
const express = (await import('express')).default
const app = express()
app.use(express.json({ limit: '5mb' }))
app.use('/api', api)
const server = http.createServer(app).listen(0, '127.0.0.1')
await new Promise((done) => server.once('listening', done))
const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`
const headers = { 'Content-Type': 'application/json', Authorization: `Bearer user:${USER}` }
const post = async (path: string, body: unknown) => {
  const res = await fetch(base + path, { method: 'POST', headers, body: JSON.stringify(body) })
  const text = await res.text()
  if (!res.ok || text.includes('"error"')) throw new Error(`${path}: ${res.status} ${text.slice(0, 300)}`)
  return text
}

const CAMPAIGN = '00000000-0000-4000-8000-000000000010'
function seed(game: string): Tables {
  const survivor = game === 'last-standing'
  return {
    campaigns: [{
      id: CAMPAIGN, user_id: USER, name: survivor ? 'Efter tystnaden' : 'The Lantern Coast', setting: survivor ? 'A ruined city, twenty years after the outbreak' : 'Forgotten Realms',
      character_name: 'Mira', character_class: survivor ? 'Citizen' : 'Ranger', character_level: 4, current_hp: 21, max_hp: 30,
      description: 'Mira follows the trail of a lost brother.', dm_notes: 'Keep the tone grounded. Let choices matter.',
      system_id: survivor ? 'last-standing' : 'dnd', ruleset_version: survivor ? 'core-1' : '5.5e', schema_version: 1,
    }],
    quests: [{ campaign_id: CAMPAIGN, title: 'Find the brother', status: 'active', description: 'He was last seen going north.' }],
    npcs: ['Alma', 'Tobias', 'Ines', 'Rolf'].map((name) => ({ campaign_id: CAMPAIGN, name, disposition: 'neutral' })),
    // The search is skipped when a campaign has no books, so each has one.
    pdfs: [{ id: '00000000-0000-4000-8000-000000000050', campaign_id: CAMPAIGN, user_id: USER, status: 'indexed' }],
    ...(survivor && {
      game_states: [{
        campaign_id: CAMPAIGN, system_id: 'last-standing', ruleset_version: 'core-1', schema_version: 1,
        data: createSurvivor({ journal: { name: 'Mira', motivation: 'Find her brother.' }, tier: 'novice', classId: 'citizen', bio: Object.fromEntries(BIO.map((q) => [q.id, q.options[0].id])) }, []),
      }],
    }),
    campaign_memories: Array.from({ length: 25 }, (_, i) => ({ campaign_id: CAMPAIGN, content: `Earlier event ${i + 1}: Mira crossed the river, traded with a stranger and learned that the bridge guard keeps a list of names.` })),
  }
}

const sum = (list: number[]) => list.reduce((a, b) => a + b, 0)
const report: Record<string, unknown>[] = []

for (const game of ['dnd', 'last-standing']) {
  for (const provider of ['claude', 'openai']) {
    calls = []
    marks = []
    forgetSearches()
    db = new PostgrestEmulator(seed(game))
    const { session } = JSON.parse(await post('/session', { campaign_id: CAMPAIGN }))
    const history: { role: string; content: string }[] = []
    const started = performance.now()

    for (turnNo = 1; turnNo <= TURNS; turnNo++) {
      const say = playerLine(turnNo)
      let shown = ''
      nextReply = (system, background) => {
        if (background) return sceneMemory(system)
        const wantsSpeech = system.includes('speech block must cover ALL')
        const { story, raw } = (game === 'dnd' ? dndReply : lastStandingReply)(turnNo, wantsSpeech)
        shown = story
        return raw
      }
      const turn_id = crypto.randomUUID()
      await post(`/session/${session.id}/message`, { role: 'user', content: say, turn_id })
      await post('/chat', { message: say, campaign_id: CAMPAIGN, session_id: session.id, history, provider, ttsLanguage: 'en', turn_id })
      history.push({ role: 'user', content: say }, { role: 'assistant', content: shown })
    }
    nextReply = () => 'TITLE: The Long Road\n\nWe walked until dusk and I kept thinking about the promise.\n\nRECAP: You reached the bridge. You plan to go north.\nQUESTION: Do you cross?'
    await post(`/session/${session.id}/summarize`, { character_name: 'Mira' })

    const story = calls.filter((c) => c.kind === 'story')
    const late = story.filter((c) => c.turn > TURNS / 2)
    const lateAll = calls.filter((c) => c.turn > TURNS / 2 && c.turn <= TURNS)
    const parts: Record<string, number> = {}
    for (const c of late) for (const [k, v] of Object.entries(c.parts)) parts[k] = (parts[k] ?? 0) + v / late.length
    report.push({
      game, provider, turns: TURNS, calls: calls.length,
      storyCalls: story.length, backgroundCalls: calls.filter((c) => c.kind === 'background').length, searchCalls: calls.filter((c) => c.kind === 'embedding').length,
      inputTotal: sum(calls.map((c) => c.input)), outputTotal: sum(calls.map((c) => c.output)),
      // Everything sent during the second half of the session, background jobs included.
      inputPerLateTurn: Math.round(sum(lateAll.map((c) => c.input)) / (TURNS - Math.floor(TURNS / 2))),
      stablePrefix: Math.round(sum(late.map((c) => c.stable)) / late.length),
      reusedPerLateTurn: Math.round(sum(late.map((c) => c.reused)) / late.length),
      parts: Object.fromEntries(Object.entries(parts).map(([k, v]) => [k, Math.round(v)])),
      oldPromiseInLastTurn: story.at(-1)?.sawPromise ?? false,
      localMsPerTurn: Math.round((performance.now() - started) / TURNS),
    })
  }
}
server.close()

fs.mkdirSync('docs/token-report', { recursive: true })
fs.writeFileSync(`docs/token-report/${label}.json`, JSON.stringify({ label, tokenizer: 'o200k_base (calculated)', turns: TURNS, report }, null, 2) + '\n')
console.table(report.map((r) => ({ ...r, parts: JSON.stringify(r.parts) })))
process.exit(0)
}

main().catch((err) => { console.error(err); process.exit(1) })
