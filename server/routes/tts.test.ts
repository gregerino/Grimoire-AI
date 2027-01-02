import express from 'express'
import type { AddressInfo } from 'net'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ttsRoutes } from './tts'

const real = globalThis.fetch
let sent: Record<string, unknown>[] = []
let server: ReturnType<ReturnType<typeof express>['listen']>

beforeEach(async () => {
  sent = []
  vi.stubEnv('INWORLD_API_KEY', 'test')
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    if (!String(url).includes('inworld.ai')) return real(url, init)
    sent.push(JSON.parse(String(init?.body)))
    return new Response(JSON.stringify(String(url).endsWith(':stream') ? { result: { audioContent: 'YQ==' } } : { audioContent: 'YQ==' }))
  }))
  server = express().use(express.json()).use('/tts', ttsRoutes).listen(0)
  await new Promise((done) => server.once('listening', done))
})
afterEach(() => { server.close(); vi.unstubAllGlobals(); vi.unstubAllEnvs() })

const read = async (path: string, text: string) => {
  const res = await real(`http://127.0.0.1:${(server.address() as AddressInfo).port}/tts${path}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text, speaker: 'narrator', temperature: 1.4 }),
  })
  expect(res.status).toBe(200)
  return sent.at(-1)!
}

describe.each(['/stream', '/'])('the narrator at %s', (path) => {
  it.each([
    'She laughs and the men chuckle.', 'He screams in rage. Thunder crashes over the battle.',
    'Alma sighs, coughs and clears her throat.', 'A whisper in the dark: fear, death, sorrow.',
  ])('reads the words as they are: %s', async (text) => {
    expect((await read(path, text)).text).toBe(text)
  })
  it('never passes on stage directions', async () => {
    expect((await read(path, '[laugh] You wait. [shout angrily] Nothing.')).text).toBe('You wait. Nothing.')
  })
  it('always asks for the even delivery, whatever the browser sends', async () => {
    const body = await read(path, 'You wait.')
    expect(body).toMatchObject({ deliveryMode: 'STABLE', modelId: 'inworld-tts-2' })
    expect(body).not.toHaveProperty('temperature')
  })
})

describe('when Inworld does not answer with sound', () => {
  const answer = (body: unknown, status: number) => vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(body), { status })))
  const ask = (path: string) => real(`http://127.0.0.1:${(server.address() as AddressInfo).port}/tts${path}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text: 'You wait.' }),
  })
  it.each(['/stream', '/'])('says that the credits are used up at %s', async (path) => {
    answer({ error: { code: 7, message: 'You have no credits remaining.' } }, 402)
    const res = await ask(path)
    expect(res.status).toBe(402)
    expect(await res.json()).toMatchObject({ code: 'voice_credits' })
  })
  it('is an error, not silence, when the stream holds no sound', async () => {
    answer({ error: { code: 13, message: 'internal' } }, 200)
    expect((await ask('/stream')).status).toBe(500)
  })
})
