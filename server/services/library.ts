// Finds passages in the books a campaign may use. The campaign decides which
// books that is: its own uploads, and rulebooks sorted under the same game.
import { createHash } from 'node:crypto'
import type { Campaign } from '../../src/types/database'
import type { ServerGame } from '../games/types'
import { openai, recordUsage, type CallContext } from '../lib/ai'
import { withRetry } from '../lib/retry'
import { supabaseAdmin } from '../lib/supabase-admin'

interface Excerpt { content: string; similarity: number; metadata?: { filename?: string; page_start?: number; page_end?: number } | null }

const EMBEDDING_MODEL = 'text-embedding-3-small'
const RELEVANT = 0.3
const MAX_CACHED = 200

/** Keeps the newest entries. Lives as long as this server instance. */
class Recent<T> {
  private map = new Map<string, T>()
  get(key: string) { return this.map.get(key) }
  set(key: string, value: T) {
    this.map.delete(key)
    this.map.set(key, value)
    if (this.map.size > MAX_CACHED) this.map.delete(this.map.keys().next().value!)
  }
}
let vectors = new Recent<string>()
let found = new Recent<Excerpt[]>()
/** For the benchmark, where every run must start from nothing. */
export function forgetSearches() { vectors = new Recent(); found = new Recent() }
const hash = (text: string) => createHash('sha256').update(text).digest('hex')

/**
 * What the campaign may read right now, as a key. It changes when a book is
 * added, removed or sorted under another game, so old results are never reused
 * with new permissions. Null when there is nothing to search.
 */
async function libraryKey(campaign: Campaign & { uses_unsorted_library?: boolean }, game: ServerGame): Promise<string | null> {
  const [own, books] = await Promise.all([
    supabaseAdmin.from('pdfs').select('*').eq('campaign_id', campaign.id),
    supabaseAdmin.from('rulebooks').select('*').eq('user_id', campaign.user_id),
  ])
  type Book = { id: string; status?: string; system_id?: string | null; ruleset_version?: string | null }
  // Before migration 019 every book was shared by every campaign.
  const unsorted = campaign.uses_unsorted_library ?? true
  const allowed = ((books.data ?? []) as Book[]).filter((b) =>
    b.system_id ? b.system_id === game.info.id && (!b.ruleset_version || b.ruleset_version === (campaign.ruleset_version ?? game.info.rulesets[0].id)) : unsorted)
  const list = [...((own.data ?? []) as Book[]), ...allowed].filter((b) => b.status !== 'error')
  if (list.length === 0) return null
  return hash([campaign.user_id, campaign.id, game.info.id, campaign.ruleset_version ?? '', ...list.map((b) => `${b.id}:${b.status}`).sort()].join('|'))
}

async function vectorOf(text: string, context: CallContext): Promise<string> {
  const key = hash(text)
  const known = vectors.get(key)
  if (known) return known
  let attempt = 0
  const started = performance.now()
  const response = await withRetry(() => { attempt++; return openai.embeddings.create({ model: EMBEDDING_MODEL, input: text }) }, { maxRetries: 1, timeoutMs: 15_000 })
  await recordUsage(context, {
    provider: 'openai', model: EMBEDDING_MODEL, task: 'search', status: 'ok', attempt, latency: performance.now() - started,
    usage: { input: response.usage?.prompt_tokens ?? null, cached: null, cacheWrite: null, output: 0, reasoning: null },
  })
  const vector = JSON.stringify(response.data[0].embedding)
  vectors.set(key, vector)
  return vector
}

/** Skips passages that mostly repeat one already chosen; chunks overlap. */
function distinct(list: Excerpt[]): Excerpt[] {
  const kept: Excerpt[] = []
  for (const e of list) {
    const middle = e.content.slice(Math.floor(e.content.length / 2) - 40, Math.floor(e.content.length / 2) + 40)
    if (!kept.some((k) => k.content === e.content || (middle.length > 40 && k.content.includes(middle)))) kept.push(e)
  }
  return kept
}

export async function searchLibrary(query: string, campaign: Campaign, game: ServerGame, count: number, context: CallContext): Promise<string[]> {
  try {
    const allowed = await libraryKey(campaign, game)
    if (!allowed || !query.trim()) return []
    const key = `${allowed}|${hash(query)}|${count}`
    let results = found.get(key)
    if (!results) {
      const args = { query_embedding: await vectorOf(query.slice(0, 6000), context), match_campaign_id: campaign.id, match_user_id: campaign.user_id, match_count: count + 2 }
      let { data, error } = await supabaseAdmin.rpc('match_library', args)
      // Before migration 019 the only game is D&D, and the old search is right for it.
      if (error?.code === 'PGRST202' && game.info.id === 'dnd') ({ data, error } = await supabaseAdmin.rpc('match_documents_with_rulebooks', args))
      if (error) return []
      results = distinct(((data ?? []) as Excerpt[]).filter((r) => r.similarity > RELEVANT)).slice(0, count)
      found.set(key, results)
    }
    return results.map((r) => {
      const page = r.metadata?.page_start && r.metadata.page_end && r.metadata.page_end - r.metadata.page_start <= 3 ? `, PDF page ${r.metadata.page_start}` : ''
      return `${r.metadata?.filename ? `(${r.metadata.filename}${page})\n` : ''}${r.content}`
    })
  } catch (err) {
    console.error('Library search failed:', err instanceof Error ? err.message : 'unknown')
    return []
  }
}
