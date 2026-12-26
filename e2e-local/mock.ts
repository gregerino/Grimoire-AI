// Stands in for Supabase, Anthropic and OpenAI so that the real app and the
// real server can be tested without network, cost or real data.
import http from 'http'
import { PostgrestEmulator, SERVICE_KEY, type Tables } from '../server/test/postgrest-emulator'

const PORT = Number(process.env.MOCK_PORT)
let db = new PostgrestEmulator()
let replies: string[] = []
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
    const { tables, migrated = true } = JSON.parse(body) as { tables: Tables; migrated?: boolean }
    db = new PostgrestEmulator()
    db.migrated = migrated
    db = Object.assign(new PostgrestEmulator(tables), { migrated })
    if (!migrated) {
      for (const row of db.tables.sessions ?? []) { delete row.recap; delete row.open_question }
      for (const row of db.tables.messages ?? []) delete row.suggested_actions
      for (const row of db.tables.npcs ?? []) { delete row.merged_into; delete row.distinct_from }
    }
    replies = []
    modelCalls = []
    return json(200, {})
  }
  if (url.pathname === '/control/reply') { replies.push(JSON.parse(body).text); return json(200, {}) }
  if (url.pathname === '/control/state') return json(200, { tables: db.tables, writes: db.writes, modelCalls })

  if (url.pathname.startsWith('/v1/')) {
    const request = JSON.parse(body || '{}')
    if (url.pathname === '/v1/embeddings') return json(200, { data: [{ embedding: Array(1536).fill(0), index: 0 }], model: 'test', usage: {} })
    modelCalls.push({ url: url.pathname, system: String(request.system ?? '') })
    const text = replies.shift() ?? 'The road is quiet.'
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
  return json(200, {})
}).listen(PORT)
