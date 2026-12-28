// The saved state of a game whose rules the app calculates. One row holds the
// character, the waiting roll and the recent results, so a change is saved
// completely or not at all. Every write names the version it was based on.
import { supabaseAdmin } from '../lib/supabase-admin'

export interface GameRow {
  campaign_id: string
  system_id: string
  ruleset_version: string
  schema_version: number
  version: number
  data: unknown
  pending: unknown
  log: unknown[]
}

export class StaleState extends Error {}
export class MissingTable extends Error {}

const NOT_THERE = new Set(['PGRST205', '42P01'])

export async function loadGame(campaign: { id: string; system_id?: string | null }): Promise<GameRow | null> {
  const { data, error } = await supabaseAdmin.from('game_states').select('*').eq('campaign_id', campaign.id).eq('system_id', campaign.system_id ?? '').maybeSingle()
  if (error) throw NOT_THERE.has(error.code) ? new MissingTable(error.message) : new Error(error.message)
  return data as GameRow | null
}

export async function saveGame(row: GameRow, next: Pick<GameRow, 'data' | 'pending' | 'log'>): Promise<GameRow> {
  const { data, error } = await supabaseAdmin
    .from('game_states')
    .update({ data: next.data, pending: next.pending ?? null, log: next.log, version: row.version + 1 })
    .eq('campaign_id', row.campaign_id)
    .eq('version', row.version)
    .select('*')
    .maybeSingle()
  if (error) throw new Error(error.message)
  if (!data) throw new StaleState()
  return data as GameRow
}

/** Changes the state, starting over if another tab was faster. */
export async function changeGame(campaign: { id: string; system_id?: string | null }, change: (row: GameRow) => Pick<GameRow, 'data' | 'pending' | 'log'> | null): Promise<GameRow | null> {
  for (let tries = 0; ; tries++) {
    const row = await loadGame(campaign)
    const next = row && change(row)
    if (!row || !next) return row
    try {
      return await saveGame(row, next)
    } catch (err) {
      if (!(err instanceof StaleState) || tries >= 4) throw err
    }
  }
}
