import { Router, type Request, type Response } from 'express'
import { AI_LEVELS, isLevel } from '../../src/lib/ai-levels'
import { callerId } from '../lib/auth'
import { loadSettings } from '../lib/ai'
import { storyBudget } from '../lib/budget'
import { offeredModels } from '../lib/models'
import { supabaseAdmin } from '../lib/supabase-admin'

export const aiRoutes = Router()

interface UsageRow {
  provider: string; model: string; task: string; system_id: string | null; status: string; attempt: number; turn_id: string | null
  input_tokens: number | null; cached_tokens: number | null; cache_write_tokens: number | null; output_tokens: number | null; reasoning_tokens: number | null; latency_ms: number | null
}
const NUMBERS = ['input_tokens', 'cached_tokens', 'cache_write_tokens', 'output_tokens', 'reasoning_tokens'] as const

/** Adds up rows. A sum is null when no call reported the number. */
export function summarize(rows: UsageRow[]) {
  const groups = new Map<string, UsageRow[]>()
  for (const row of rows) {
    const key = JSON.stringify([row.provider, row.model, row.system_id, row.task])
    groups.set(key, [...(groups.get(key) ?? []), row])
  }
  return [...groups.values()].map((list) => {
    const total = (key: (typeof NUMBERS)[number]) => {
      const known = list.filter((r) => r[key] != null)
      return known.length > 0 ? known.reduce((sum, r) => sum + r[key]!, 0) : null
    }
    const first = list[0]
    const model = offeredModels().find((m) => m.provider === first.provider && m.id === first.model)
    const [input, cached, cacheWrite, output, reasoning] = NUMBERS.map(total)
    // Cached and written tokens are part of the input and cost differently.
    const cost = model?.price && input != null && output != null
      ? ((input - (cached ?? 0) - (cacheWrite ?? 0)) * model.price.input + (cached ?? 0) * model.price.cached + (cacheWrite ?? 0) * model.price.cacheWrite + output * model.price.output) / 1e6
      : null
    const times = list.flatMap((r) => (r.latency_ms != null && r.status === 'ok' ? [r.latency_ms] : [])).sort((a, b) => a - b)
    return {
      provider: first.provider, model: first.model, modelName: model?.name ?? first.model, systemId: first.system_id, task: first.task,
      calls: list.length, failed: list.filter((r) => r.status !== 'ok').length, retries: list.filter((r) => r.attempt > 1).length,
      withoutNumbers: list.filter((r) => r.input_tokens == null).length,
      input, cached, cacheWrite, output, reasoning, cost, medianMs: times.length > 0 ? times[Math.floor(times.length / 2)] : null,
    }
  }).sort((a, b) => (b.input ?? 0) - (a.input ?? 0))
}

const PAGE = 1000
// GET /api/ai/usage?days=30
aiRoutes.get('/usage', async (req: Request, res: Response) => {
  const days = Math.max(1, Math.min(365, Number(req.query.days) || 30))
  const since = new Date(Date.now() - days * 86_400_000).toISOString()
  const rows: UsageRow[] = []
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabaseAdmin.from('ai_usage').select('*').eq('user_id', callerId(res)).gte('created_at', since).order('created_at', { ascending: false }).range(from, from + PAGE - 1)
    if (error) return void res.json({ days, available: false, groups: [], models: [] })
    rows.push(...(data as UsageRow[]))
    if (data.length < PAGE || rows.length >= 20 * PAGE) break
  }
  res.json({
    days, available: true, groups: summarize(rows),
    models: offeredModels().map(({ provider, id, name, price, checked, source }) => ({ provider, id, name, price, checked, source })),
  })
})

// GET /api/ai/settings: the level, and what each level means for each model.
aiRoutes.get('/settings', async (_req: Request, res: Response) => {
  res.json({
    settings: await loadSettings(callerId(res)),
    models: offeredModels().map((m) => ({ id: m.id, provider: m.provider, name: m.name, budgets: Object.fromEntries(AI_LEVELS.map((level) => [level, storyBudget(level, m).input])) })),
  })
})

aiRoutes.put('/settings', async (req: Request, res: Response) => {
  const { level, perModel } = req.body
  if (!isLevel(level)) return void res.status(400).json({ error: 'Unknown level' })
  const known = new Set(offeredModels().map((m) => m.id))
  const own = Object.fromEntries(Object.entries((perModel ?? {}) as Record<string, unknown>).filter(([id, v]) => known.has(id) && isLevel(v)))
  const { error } = await supabaseAdmin.from('ai_settings').upsert({ user_id: callerId(res), level, per_model: own, updated_at: new Date().toISOString() }, { onConflict: 'user_id' })
  if (error) return void res.status(503).json({ error: 'The setting could not be saved. Has migration 019 been run?', code: 'needs_migration' })
  res.json({ settings: { level, perModel: own } })
})
