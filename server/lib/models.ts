// What each model can do, checked against the provider's own documentation.
// Send only what a profile lists. To add a model, read its documentation
// first and note the date and address here.
import type { AiProvider } from '../../src/types/database'

export interface ModelProfile {
  provider: AiProvider
  id: string
  name: string
  api: 'anthropic-messages' | 'openai-chat-completions'
  /** Most tokens the provider accepts as input. */
  maxInput: number
  maxOutput: number
  /** Characters per token. Low on purpose, so estimates come out high. */
  charsPerToken: number
  /** The provider's exact way to count, for when an estimate is not enough. */
  exactCount: string
  cache: 'cache_control' | 'prompt_cache_breakpoint' | 'none'
  cacheMinimum: number
  structuredOutput: boolean
  /** Tools through the API used here. */
  tools: boolean
  /** Reasoning is counted as output, so room for it is added to every limit. */
  reasoningReserve: number
  /** Values for reasoning effort, or null when the parameter must not be sent. */
  effort: { story: string; background: string } | null
  /** US dollars per million tokens. */
  price: { input: number; cached: number; cacheWrite: number; output: number } | null
  checked: string
  source: string
}

export const CLAUDE_MODEL = 'claude-sonnet-4-6'
export const OPENAI_MODEL = 'gpt-6.3-astra'

const PROFILES: ModelProfile[] = [
  {
    provider: 'claude', id: CLAUDE_MODEL, name: 'Claude Sonnet 4.6', api: 'anthropic-messages',
    maxInput: 1_000_000, maxOutput: 128_000, charsPerToken: 3, exactCount: 'POST /v1/messages/count_tokens',
    cache: 'cache_control', cacheMinimum: 1024, structuredOutput: true, tools: true,
    // Thinking is off unless asked for, and the app does not ask for it.
    reasoningReserve: 0, effort: null,
    price: { input: 3, cached: 0.3, cacheWrite: 3.75, output: 15 },
    checked: '2026-12-28', source: 'https://platform.claude.com/docs/en/models/sonnet-4-6/overview',
  },
  {
    provider: 'openai', id: OPENAI_MODEL, name: 'GPT-6.3 Astra', api: 'openai-chat-completions',
    // Above 272 000 input tokens the whole request costs more. Budgets stay far below.
    maxInput: 922_000, maxOutput: 128_000, charsPerToken: 3.2, exactCount: 'POST /v1/responses/input_tokens',
    cache: 'prompt_cache_breakpoint', cacheMinimum: 1024, structuredOutput: true,
    tools: false, // Only through the Responses API.
    reasoningReserve: 6000, effort: { story: 'medium', background: 'low' },
    price: { input: 8, cached: 0.4, cacheWrite: 10, output: 40 },
    checked: '2026-12-28', source: 'https://developers.openai.com/api/docs/models/gpt-6.3-astra',
  },
]

export const offeredModels = () => PROFILES

/** The careful profile for a model nobody has looked up yet. */
export function profileFor(provider: AiProvider, id: string): ModelProfile {
  return PROFILES.find((p) => p.provider === provider && p.id === id) ?? {
    provider, id, name: id, api: provider === 'claude' ? 'anthropic-messages' : 'openai-chat-completions',
    maxInput: 24_000, maxOutput: 4000, charsPerToken: 2.5, exactCount: '',
    cache: 'none', cacheMinimum: 0, structuredOutput: false, tools: false, reasoningReserve: 0, effort: null, price: null, checked: '', source: '',
  }
}

export const modelOf = (provider: AiProvider) => profileFor(provider, provider === 'openai' ? OPENAI_MODEL : CLAUDE_MODEL)

export const estimateTokens = (text: string, profile: ModelProfile) => Math.ceil(text.length / profile.charsPerToken)
