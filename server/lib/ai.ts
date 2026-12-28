// Every call to a text model goes through here: one place that builds the
// request from the model's profile, counts attempts and records what was used.
// Prompts, replies and keys are never logged.
import Anthropic from '@anthropic-ai/sdk'
import OpenAI from 'openai'
import type { AiProvider } from '../../src/types/database'
import { DEFAULT_LEVEL, isLevel, type AiLevel, type AiSettings } from '../../src/lib/ai-levels'
import type { Task } from './budget'
import { modelOf, type ModelProfile } from './models'
import { supabaseAdmin } from './supabase-admin'

// The SDKs would otherwise retry on their own, and those calls would not be counted.
export const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY, maxRetries: 0 })
export const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY, maxRetries: 0 })

export function resolveProvider(userId: string | undefined, campaignProvider: AiProvider = 'claude'): AiProvider {
  const admin = process.env.ADMIN_USER_ID
  return !admin || userId === admin ? campaignProvider : 'openai'
}

/** Who and what a call is for. Only used for the numbers in ai_usage. */
export interface CallContext {
  userId: string
  campaignId?: string | null
  sessionId?: string | null
  turnId?: string | null
  systemId?: string | null
}

export interface Usage { input: number | null; cached: number | null; cacheWrite: number | null; output: number | null; reasoning: number | null }
const NO_USAGE: Usage = { input: null, cached: null, cacheWrite: null, output: null, reasoning: null }

/** `cache` marks the end of a part that stays the same from call to call. */
export interface Part { text: string; cache?: boolean }
export interface Talk extends Part { role: 'user' | 'assistant' }

interface Request {
  task: Task
  provider: AiProvider
  context: CallContext
  system?: Part[]
  messages: Talk[]
  maxOutput: number
  onText?: (text: string) => void
  signal?: AbortSignal
}
export interface Reply { text: string; cutOff: boolean }

export async function recordUsage(context: CallContext, row: { provider: string; model: string; task: string; status: 'ok' | 'error' | 'stopped'; attempt: number; latency: number; usage: Usage }): Promise<void> {
  const { usage } = row
  try {
    // Before migration 019 there is no table. The game works without it.
    await supabaseAdmin.from('ai_usage').insert({
      user_id: context.userId, campaign_id: context.campaignId ?? null, session_id: context.sessionId ?? null, turn_id: context.turnId ?? null, system_id: context.systemId ?? null,
      provider: row.provider, model: row.model, task: row.task, status: row.status, attempt: row.attempt, latency_ms: Math.round(row.latency),
      input_tokens: usage.input, cached_tokens: usage.cached, cache_write_tokens: usage.cacheWrite, output_tokens: usage.output, reasoning_tokens: usage.reasoning,
    })
  } catch { /* numbers are never worth losing a turn for */ }
}

export async function loadSettings(userId: string): Promise<AiSettings> {
  const { data } = await supabaseAdmin.from('ai_settings').select('*').eq('user_id', userId).maybeSingle()
  const perModel = Object.fromEntries(Object.entries((data?.per_model ?? {}) as Record<string, unknown>).filter(([, v]) => isLevel(v))) as Record<string, AiLevel>
  return { level: isLevel(data?.level) ? data.level : DEFAULT_LEVEL, perModel }
}

class CallFailed extends Error {
  usage: Usage
  constructor(cause: unknown, usage: Usage) {
    super(cause instanceof Error ? cause.message : String(cause), { cause })
    this.usage = usage
  }
}

async function callClaude(model: ModelProfile, request: Request): Promise<Reply & { usage: Usage }> {
  const block = (part: Part) => ({ type: 'text' as const, text: part.text, ...(part.cache && model.cache === 'cache_control' && { cache_control: { type: 'ephemeral' as const } }) })
  const params = {
    model: model.id,
    max_tokens: request.maxOutput + model.reasoningReserve,
    ...(request.system?.length && { system: request.system.map(block) }),
    messages: request.messages.map((m) => ({ role: m.role, content: [block(m)] })),
    ...(model.effort && { output_config: { effort: request.task === 'story' ? model.effort.story : model.effort.background } }),
  }
  const read = (u: Anthropic.Usage): Usage => {
    const cached = u.cache_read_input_tokens ?? 0
    const cacheWrite = u.cache_creation_input_tokens ?? 0
    // Anthropic counts cached tokens beside input_tokens, OpenAI inside.
    return { input: u.input_tokens + cached + cacheWrite, cached, cacheWrite, output: u.output_tokens, reasoning: u.output_tokens_details?.thinking_tokens ?? null }
  }
  let message: Anthropic.Message
  let thought: number | null = null
  let usage = NO_USAGE
  try {
    if (request.onText) {
      const stream = anthropic.messages.stream(params, { signal: request.signal })
      stream.on('text', request.onText)
      stream.on('streamEvent', (event) => {
        if (event.type === 'message_start') usage = { ...read(event.message.usage), output: null }
        // The SDK leaves this number out of the final message.
        if (event.type === 'message_delta') thought = event.usage.output_tokens_details?.thinking_tokens ?? null
      })
      message = await stream.finalMessage()
    } else {
      message = await anthropic.messages.create(params, { signal: request.signal, timeout: 90_000 })
    }
  } catch (err) {
    throw new CallFailed(err, usage)
  }
  usage = read(message.usage)
  if (request.onText) usage.reasoning = thought
  if (message.stop_reason === 'refusal') throw new CallFailed(new Error('The model declined to answer'), usage)
  return { text: message.content.map((b) => (b.type === 'text' ? b.text : '')).join(''), cutOff: message.stop_reason === 'max_tokens', usage }
}

async function callOpenAI(model: ModelProfile, request: Request): Promise<Reply & { usage: Usage }> {
  const marks = model.cache === 'prompt_cache_breakpoint'
  const content = (part: Part) => [{ type: 'text' as const, text: part.text, ...(part.cache && marks && { prompt_cache_breakpoint: { mode: 'explicit' } }) }]
  const params = {
    model: model.id,
    messages: [
      ...(request.system ?? []).map((part) => ({ role: 'system' as const, content: content(part) })),
      ...request.messages.map((m) => ({ role: m.role, content: content(m) })),
    ] as OpenAI.ChatCompletionMessageParam[],
    max_completion_tokens: request.maxOutput + model.reasoningReserve,
    ...(model.effort && { reasoning_effort: (request.task === 'story' ? model.effort.story : model.effort.background) as OpenAI.ReasoningEffort }),
    // Only the marked parts are written to the cache. The rest changes every turn.
    ...(marks && { prompt_cache_options: { mode: 'explicit' } }),
  }
  const read = (u: OpenAI.CompletionUsage | null | undefined): Usage => u ? {
    input: u.prompt_tokens, cached: u.prompt_tokens_details?.cached_tokens ?? null,
    cacheWrite: (u.prompt_tokens_details as { cache_write_tokens?: number } | undefined)?.cache_write_tokens ?? null,
    output: u.completion_tokens, reasoning: u.completion_tokens_details?.reasoning_tokens ?? null,
  } : NO_USAGE
  let usage = NO_USAGE
  let text = ''
  let finish: string | null = null
  try {
    if (request.onText) {
      const stream = await openai.chat.completions.create({ ...params, stream: true, stream_options: { include_usage: true } }, { signal: request.signal })
      for await (const chunk of stream) {
        if (chunk.usage) usage = read(chunk.usage)
        const choice = chunk.choices[0]
        if (choice?.finish_reason) finish = choice.finish_reason
        if (choice?.delta?.content) { text += choice.delta.content; request.onText(choice.delta.content) }
      }
      if (!finish) throw new Error('The reply was cut off')
    } else {
      const result = await openai.chat.completions.create(params, { signal: request.signal, timeout: 90_000 })
      usage = read(result.usage)
      text = result.choices[0]?.message?.content ?? ''
      finish = result.choices[0]?.finish_reason ?? null
    }
  } catch (err) {
    throw new CallFailed(err, usage)
  }
  if (finish === 'content_filter') throw new CallFailed(new Error('The model declined to answer'), usage)
  return { text, cutOff: finish === 'length', usage }
}

const RETRY_STATUS = new Set([408, 409, 429, 500, 502, 503, 504, 529])
function canRetry(err: CallFailed): boolean {
  const cause = err.cause
  if (cause instanceof Anthropic.APIUserAbortError || cause instanceof OpenAI.APIUserAbortError) return false
  if (cause instanceof Anthropic.APIConnectionError || cause instanceof OpenAI.APIConnectionError) return true
  const status = (cause as { status?: number } | undefined)?.status
  return status !== undefined && RETRY_STATUS.has(status)
}

/**
 * Calls the chosen model. Tries once more after a passing error, but never
 * after the player has started to read, and never with another model.
 */
export async function askModel(request: Request): Promise<Reply> {
  const model = modelOf(request.provider)
  for (let attempt = 1; ; attempt++) {
    const started = performance.now()
    let shown = false
    const onText = request.onText && ((text: string) => { shown = true; request.onText!(text) })
    const log = (status: 'ok' | 'error' | 'stopped', usage: Usage) =>
      recordUsage(request.context, { provider: model.provider, model: model.id, task: request.task, status, attempt, latency: performance.now() - started, usage })
    try {
      const { usage, ...reply } = await (model.api === 'anthropic-messages' ? callClaude : callOpenAI)(model, { ...request, onText })
      await log('ok', usage)
      return reply
    } catch (err) {
      const failed = err instanceof CallFailed ? err : new CallFailed(err, NO_USAGE)
      await log(request.signal?.aborted ? 'stopped' : 'error', failed.usage)
      if (attempt >= 2 || shown || request.signal?.aborted || !canRetry(failed)) throw failed
      await new Promise((done) => setTimeout(done, 400 + Math.random() * 400))
    }
  }
}
