// Runs the real API in this process for tests. The database is in memory and
// the models are scripted. Anything else that leaves the computer throws.
import type { AddressInfo } from 'net'
import type { Server } from 'http'
import { PostgrestEmulator, SERVICE_KEY, type Tables } from './postgrest-emulator'

export interface ModelRequest {
  url: string
  model: string
  system: string
  /** The conversation without the system prompt. */
  messages: { role: string; content: string }[]
  stream: boolean
  body: Record<string, unknown>
}

type Reply = string | { fail: number } | { text: string; cutAfter: number } | ((request: ModelRequest) => string)

const text = (content: unknown): string =>
  typeof content === 'string' ? content : Array.isArray(content) ? content.map((b: { text?: string }) => b.text ?? '').join('\n') : ''

export class TestApp {
  db = new PostgrestEmulator()
  /** Answers for the next model calls. When empty, a neutral line is used. */
  replies: Reply[] = []
  requests: ModelRequest[] = []
  embeddings: string[] = []
  /** Every search in the library: function name and arguments. */
  searches: { name: string; args: Record<string, unknown> }[] = []
  excerpts: { id?: string; content: string; similarity: number; metadata?: Record<string, unknown> }[] = []
  /** Every request for a picture. No picture is ever really made. */
  pictures: string[] = []
  /** Set to hold back pictures until it resolves, or to make them fail. */
  pictureGate: Promise<void> | null = null
  pictureFails = false
  /** Set to hold back model answers until the returned function is called. */
  gate: Promise<void> | null = null
  private server!: Server
  private base = ''

  async start(): Promise<this> {
    Object.assign(process.env, {
      VITE_SUPABASE_URL: 'http://db.test', SUPABASE_SERVICE_ROLE_KEY: SERVICE_KEY,
      ANTHROPIC_API_KEY: 'test', OPENAI_API_KEY: 'test', INWORLD_API_KEY: '', ADMIN_USER_ID: '',
    })
    delete process.env.ANTHROPIC_BASE_URL
    delete process.env.OPENAI_BASE_URL
    const realFetch = globalThis.fetch
    globalThis.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input instanceof Request ? input.url : input)
      return url.startsWith('http://127.0.0.1') ? realFetch(input, init) : this.outside(url, init)
    }) as typeof fetch

    const { api } = await import('../api')
    const express = (await import('express')).default
    const app = express()
    app.use(express.json())
    app.use('/api', api)
    this.server = app.listen(0, '127.0.0.1')
    await new Promise<void>((done) => this.server.once('listening', () => done()))
    this.base = `http://127.0.0.1:${(this.server.address() as AddressInfo).port}/api`
    return this
  }

  stop() { this.server.closeAllConnections(); this.server.close() }

  reset(tables: Tables) {
    this.db = new PostgrestEmulator(tables)
    this.replies = []
    this.requests = []
    this.embeddings = []
    this.searches = []
    this.excerpts = []
    this.gate = null
    this.pictures = []
    this.pictureGate = null
    this.pictureFails = false
  }

  async call(method: string, path: string, body?: unknown, user = OWNER): Promise<{ status: number; body: any; text: string }> { // eslint-disable-line @typescript-eslint/no-explicit-any
    const res = await fetch(this.base + path, {
      method,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer user:${user}` },
      ...(body !== undefined && { body: JSON.stringify(body) }),
    })
    const raw = await res.text()
    let parsed: unknown = null
    try { parsed = JSON.parse(raw) } catch { /* an event stream */ }
    return { status: res.status, body: parsed, text: raw }
  }

  /** Reads the events of a streamed reply. */
  async stream(path: string, body: unknown, user = OWNER) {
    const res = await this.call('POST', path, body, user)
    const events = res.text.split('\n').filter((l) => l.startsWith('data: {')).map((l) => JSON.parse(l.slice(6)) as Record<string, any>) // eslint-disable-line @typescript-eslint/no-explicit-any
    return { ...res, events, story: events.map((e) => e.content ?? '').join(''), done: res.text.includes('data: [DONE]') }
  }

  private async outside(url: string, init?: RequestInit): Promise<Response> {
    const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
    if (url.startsWith('http://db.test')) {
      const rpc = url.match(/\/rpc\/(match_\w+)/)?.[1]
      if (rpc) {
        this.searches.push({ name: rpc, args: JSON.parse(String(init?.body ?? '{}')) })
        return json(this.excerpts)
      }
      if (url.includes('/storage/v1/')) return url.includes('/generated-images/') ? json({ Key: 'stored' }) : json({ message: 'none' }, 400)
      return this.db.fetch(url, init)
    }

    const body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>
    if (url.endsWith('/embeddings')) {
      this.embeddings.push([body.input].flat().join('\n'))
      return json({ data: [{ embedding: Array(1536).fill(0), index: 0 }], model: 'test', usage: { prompt_tokens: 5, total_tokens: 5 } })
    }
    if (url.endsWith('/images/generations')) {
      this.pictures.push(String(body.prompt))
      if (this.pictureGate) await this.pictureGate
      return this.pictureFails ? json({ error: { message: 'simulated failure' } }, 400) : json({ data: [{ b64_json: 'aGVq' }] })
    }
    const claude = url.includes('api.anthropic.com')
    if (!claude && !url.endsWith('/chat/completions')) throw new Error(`Blocked call to ${new URL(url).host}`)

    const all = body.messages as { role: string; content: unknown }[]
    const talk = all.filter((m) => m.role === 'user' || m.role === 'assistant')
    const request: ModelRequest = {
      url, model: String(body.model), stream: !!body.stream, body,
      system: [text(body.system), ...all.filter((m) => !talk.includes(m)).map((m) => text(m.content))].filter(Boolean).join('\n\n'),
      messages: talk.map((m) => ({ role: m.role, content: text(m.content) })),
    }
    this.requests.push(request)
    if (this.gate) await this.gate
    const next = this.replies.shift() ?? 'The road is quiet.'
    if (typeof next === 'object' && 'fail' in next) return json({ error: { type: 'api_error', message: 'simulated failure' } }, next.fail)
    const full = typeof next === 'function' ? next(request) : typeof next === 'object' ? next.text : next
    const cut = typeof next === 'object' && 'cutAfter' in next ? next.cutAfter : null

    const usage = { input_tokens: 100, output_tokens: 20, cache_read_input_tokens: 60, cache_creation_input_tokens: 0 }
    if (claude) {
      const message = { id: 'm', type: 'message', role: 'assistant', model: request.model, content: [], stop_reason: null, stop_sequence: null, usage }
      if (!request.stream) return json({ ...message, content: [{ type: 'text', text: full }], stop_reason: 'end_turn' })
      const event = (data: { type: string }) => `event: ${data.type}\ndata: ${JSON.stringify(data)}\n\n`
      return this.sse([
        event({ type: 'message_start', message } as { type: string }),
        event({ type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } } as { type: string }),
        event({ type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: cut == null ? full : full.slice(0, cut) } } as { type: string }),
        ...(cut == null ? [
          event({ type: 'content_block_stop', index: 0 } as { type: string }),
          event({ type: 'message_delta', delta: { stop_reason: 'end_turn', stop_sequence: null }, usage: { output_tokens: 20, output_tokens_details: { thinking_tokens: 7 } } } as { type: string }),
          event({ type: 'message_stop' }),
        ] : []),
      ], cut != null)
    }
    const openaiUsage = { prompt_tokens: 160, completion_tokens: 20, total_tokens: 180, prompt_tokens_details: { cached_tokens: 60 }, completion_tokens_details: { reasoning_tokens: 5 } }
    if (!request.stream) return json({ id: 'c', object: 'chat.completion', model: request.model, choices: [{ index: 0, message: { role: 'assistant', content: full }, finish_reason: 'stop' }], usage: openaiUsage })
    const chunk = (data: object) => `data: ${JSON.stringify({ id: 'c', object: 'chat.completion.chunk', model: request.model, ...data })}\n\n`
    return this.sse([
      chunk({ choices: [{ index: 0, delta: { content: cut == null ? full : full.slice(0, cut) }, finish_reason: null }] }),
      ...(cut == null ? [
        chunk({ choices: [{ index: 0, delta: {}, finish_reason: 'stop' }] }),
        chunk({ choices: [], usage: openaiUsage }),
        'data: [DONE]\n\n',
      ] : []),
    ], cut != null)
  }

  /** `broken` ends the stream like a lost connection. */
  private sse(parts: string[], broken: boolean): Response {
    const encoder = new TextEncoder()
    return new Response(new ReadableStream({
      async start(controller) {
        for (const part of parts) controller.enqueue(encoder.encode(part))
        if (broken) {
          await new Promise((done) => setTimeout(done, 5))
          controller.error(new Error('connection lost'))
        } else controller.close()
      },
    }), { headers: { 'Content-Type': 'text/event-stream' } })
  }
}

export const testId = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
export const OWNER = testId(1)
export const STRANGER = testId(2)
export const block = (name: string, value: unknown) => `\n\`\`\`${name}\n${JSON.stringify(value)}\n\`\`\``
