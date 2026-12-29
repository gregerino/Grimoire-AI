// Stands in for Supabase, Anthropic and OpenAI so that the real app and the
// real server can be tested without network, cost or real data.
import http from 'http'
import { PostgrestEmulator, SERVICE_KEY, type Tables } from '../server/test/postgrest-emulator'

const PORT = Number(process.env.MOCK_PORT)
let db = new PostgrestEmulator()
let replies: string[] = []
/** Answers for the steps around the story, by what they are for. */
let steps: { plan: string[]; profile: string[]; appearance: string[] } = { plan: [], profile: [], appearance: [] }
/** Every picture asked for. None is ever really made. */
let pictures: string[] = []
let pictureDelay = 0
let pictureFails = false
const PICTURE = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" fill="#3A414A"/><circle cx="50" cy="40" r="16" fill="#9D978C"/><path d="M20 92c4-24 16-32 30-32s26 8 30 32z" fill="#9D978C"/></svg>'
/** Milliseconds before the next answers start. */
let delay = 0
/** Every request to a paid model. */
let modelCalls: { url: string; system: string }[] = []

const read = async (req: http.IncomingMessage) => {
  const chunks: Buffer[] = []
  for await (const chunk of req) chunks.push(chunk as Buffer)
  return Buffer.concat(chunks).toString()
}

http.createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', `http://localhost:${PORT}`)
  const cors = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': req.headers['access-control-request-headers'] ?? '*',
    'Access-Control-Allow-Methods': 'GET,POST,PATCH,DELETE,PUT,OPTIONS',
  }
  const json = (status: number, body: unknown) => {
    res.writeHead(status, { ...cors, 'Content-Type': 'application/json' })
    res.end(JSON.stringify(body))
  }
  if (req.method === 'OPTIONS') { res.writeHead(204, cors); return void res.end() }
  const body = await read(req)

  if (url.pathname === '/health') return json(200, {})
  if (url.pathname === '/control/reset') {
    const { tables, migrated = true, journal = true, images = true, party = true } = JSON.parse(body) as { tables: Tables; migrated?: boolean; journal?: boolean; images?: boolean; party?: boolean }
    db = new PostgrestEmulator()
    db.migrated = migrated
    db = Object.assign(new PostgrestEmulator(tables), { migrated, journalMigrated: journal, imagesMigrated: images, partyMigrated: party })
    if (!migrated) {
      for (const row of db.tables.sessions ?? []) { delete row.recap; delete row.open_question }
      for (const row of db.tables.messages ?? []) delete row.suggested_actions
      for (const row of db.tables.npcs ?? []) { delete row.merged_into; delete row.distinct_from }
    }
    replies = []
    delay = 0
    modelCalls = []
    steps = { plan: [], profile: [], appearance: [] }
    pictures = []
    pictureDelay = 0
    pictureFails = false
    return json(200, {})
  }
  if (url.pathname === '/control/reply') { replies.push(JSON.parse(body).text); return json(200, {}) }
  if (url.pathname === '/control/step') { const { kind, text } = JSON.parse(body) as { kind: keyof typeof steps; text: string }; steps[kind].push(text); return json(200, {}) }
  if (url.pathname === '/control/pictures') { const p = JSON.parse(body); pictureDelay = p.ms ?? 0; pictureFails = !!p.fail; return json(200, {}) }
  if (url.pathname === '/control/delay') { delay = JSON.parse(body).ms; return json(200, {}) }
  if (url.pathname === '/control/break') { db.broken = JSON.parse(body).tables; return json(200, {}) }
  if (url.pathname === '/control/remove') {
    const { table, id } = JSON.parse(body)
    db.tables[table] = db.tables[table].filter((r) => r.id !== id)
    return json(200, {})
  }
  if (url.pathname === '/control/state') return json(200, { tables: db.tables, writes: db.writes, modelCalls, pictures })

  if (url.pathname.startsWith('/v1/')) {
    const request = JSON.parse(body || '{}')
    if (url.pathname === '/v1/embeddings') return json(200, { data: [{ embedding: Array(1536).fill(0), index: 0 }], model: 'test', usage: {} })
    if (url.pathname === '/v1/images/generations') {
      pictures.push(request.prompt)
      if (pictureDelay) await new Promise((done) => setTimeout(done, pictureDelay))
      return pictureFails ? json(400, { error: { message: 'simulated failure' } }) : json(200, { data: [{ b64_json: 'aGVq' }] })
    }
    const plain = (value: unknown): string => typeof value === 'string' ? value : Array.isArray(value) ? value.map((v) => plain(v?.text ?? v?.content ?? '')).join('\n') : ''
    modelCalls.push({ url: url.pathname, system: [plain(request.system), plain(request.messages)].join('\n') })
    const asked = modelCalls.at(-1)!.system
    const text = asked.includes('You decide what the companions') ? steps.plan.shift() ?? '{"acts":[]}'
      : asked.includes('needs their own numbers') ? steps.profile.shift() ?? '{}'
        : asked.startsWith('\nFrom the text below, copy only') ? steps.appearance.shift() ?? 'NONE'
          : replies.shift() ?? 'The road is quiet.'
    if (delay) await new Promise((done) => setTimeout(done, delay))
    if (url.pathname === '/v1/chat/completions') {
      const usage = { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15, prompt_tokens_details: { cached_tokens: 4 }, completion_tokens_details: { reasoning_tokens: 2 } }
      if (!request.stream) return json(200, { id: 'c', object: 'chat.completion', model: request.model, choices: [{ index: 0, message: { role: 'assistant', content: text }, finish_reason: 'stop' }], usage })
      res.writeHead(200, { ...cors, 'Content-Type': 'text/event-stream' })
      const chunk = (choices: unknown[], more = {}) => res.write(`data: ${JSON.stringify({ id: 'c', object: 'chat.completion.chunk', model: request.model, choices, ...more })}\n\n`)
      chunk([{ index: 0, delta: { content: text }, finish_reason: null }])
      chunk([{ index: 0, delta: {}, finish_reason: 'stop' }])
      chunk([], { usage })
      return void res.end('data: [DONE]\n\n')
    }
    if (url.pathname !== '/v1/messages') return json(500, { error: { message: 'not simulated' } })
    const message = { id: 'm', type: 'message', role: 'assistant', model: 'test', content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } }
    if (!request.stream) return json(200, { ...message, content: [{ type: 'text', text }], stop_reason: 'end_turn' })
    res.writeHead(200, { ...cors, 'Content-Type': 'text/event-stream' })
    const send = (type: string, data: object) => res.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`)
    send('message_start', { message })
    send('content_block_start', { index: 0, content_block: { type: 'text', text: '' } })
    for (const chunk of text.match(/[\s\S]{1,40}/g) ?? []) {
      send('content_block_delta', { index: 0, delta: { type: 'text_delta', text: chunk } })
      await new Promise((done) => setTimeout(done, 5))
    }
    send('content_block_stop', { index: 0 })
    send('message_delta', { delta: { stop_reason: 'end_turn', stop_sequence: null }, usage: { output_tokens: 1 } })
    send('message_stop', {})
    return void res.end()
  }

  if (url.pathname.startsWith('/rest/v1/') || url.pathname.startsWith('/auth/v1/user')) {
    const headers = new Headers()
    for (const [key, value] of Object.entries(req.headers)) if (typeof value === 'string') headers.set(key, value)
    const token = headers.get('authorization')?.replace('Bearer ', '')
    // Row level security: a browser without a session sees nothing.
    if (url.pathname.startsWith('/rest/') && token !== SERVICE_KEY && !token?.startsWith('user:')) return json(401, { message: 'no session' })
    const reply = await db.fetch(url.href, { method: req.method, headers, body: body || undefined })
    res.writeHead(reply.status, { ...cors, 'Content-Type': 'application/json' })
    return void res.end(await reply.text())
  }
  if (url.pathname.startsWith('/storage/v1/object/public/')) { res.writeHead(200, { ...cors, 'Content-Type': 'image/svg+xml' }); return void res.end(PICTURE) }
  return json(200, {})
}).listen(PORT)
