// In-memory stand-in for Supabase's REST API. Lets tests run the real
// supabase-js client and the real routes without any network or real data.
import crypto from 'crypto'

export type Row = Record<string, unknown>
export type Tables = Record<string, Row[]>

export const SERVICE_KEY = 'test-service-key'

const DEFAULTS: Record<string, () => Row> = {
  campaigns: () => ({
    description: null, setting: null, character_name: null, character_class: null, character_level: 1,
    ai_provider: 'claude', chaos_factor: 5, current_hp: null, max_hp: null, image_generation_enabled: false,
    current_location_id: null, world_day: 1, world_hour: 8, dm_notes: null, player_notes: '', status: 'active',
    updated_at: new Date().toISOString(),
    system_id: 'dnd', ruleset_version: '5.5e', schema_version: 1, game_settings: {}, scene_motif: null, uses_unsorted_library: false,
  }),
  game_states: () => ({ version: 1, pending: null, log: [], updated_at: new Date().toISOString() }),
  rulebooks: () => ({ status: 'processing', system_id: null, ruleset_version: null, kind: null, content_hash: null }),
  ai_usage: () => ({
    campaign_id: null, session_id: null, turn_id: null, system_id: null, attempt: 1, input_tokens: null, cached_tokens: null,
    cache_write_tokens: null, output_tokens: null, reasoning_tokens: null, latency_ms: null,
  }),
  ai_settings: () => ({ level: 'balanced', per_model: {} }),
  sessions: () => ({ title: null, summary: null, recap: null, open_question: null, scene_memory: null, scene_memory_until: null, started_at: new Date().toISOString(), ended_at: null }),
  messages: () => ({ suggested_actions: [], turn_id: null, mechanics: null, changes: null }),
  journal_entries: () => ({
    kind: 'note', certainty: null, quote: null, comment: '', speaker_npc_id: null, source_kind: null, session_id: null, message_id: null, quote_start: null,
    location_id: null, world_day: null, world_hour: null, npc_ids: [], location_ids: [], quest_ids: [], conflict_ids: [], pinned: false, visibility: 'private',
    updated_at: new Date().toISOString(),
  }),
  journal_state: () => ({ followed_kind: null, followed_id: null, followed_recipe: null, seen_at: null, updated_at: new Date().toISOString() }),
  npcs: () => ({
    description: null, race: null, occupation: null, disposition: 'neutral', is_alive: true, notes: null, location: null,
    backstory: null, relationship: null, portrait_url: null, location_id: null, merged_into: null, distinct_from: [],
  }),
  story_threads: () => ({
    session_id: null, known_to_player: true, trigger_hint: null, dm_secret: null, npc_ids: [], location_id: null,
    due_day: null, status: 'open', outcome: null, resolved_session_id: null,
  }),
  npc_reviews: () => ({ session_id: null, candidate_ids: [], met: null, interaction: null, status: 'open' }),
  quests: () => ({ description: null, status: 'active', priority: 'side', source_npc_id: null, target_location_id: null, reward: null, updates: [], completed_at: null }),
  world_locations: () => ({
    type: 'building', status: 'visited', parent_id: null, description: null, discovered: true, visit_count: 1, image_url: null,
    connected_locations: [], npcs: [], active_quests: [], notes: [], terrain: null, danger_level: 1, coordinates_x: 0, coordinates_y: 0,
  }),
  inventory_items: () => ({ description: null, quantity: 1, category: 'other', is_equipped: false, weight: 0, value_gp: 0, value_sp: 0, value_cp: 0, rarity: 'common', properties: {}, sort_order: 0 }),
  campaign_currency: () => ({ gp: 0, sp: 0, cp: 0 }),
  party_states: () => ({ version: 1, profile_version: 1 }),
  party_events: () => ({ secret: null }),
  npc_appearances: () => ({ message_id: null }),
  npc_image_jobs: () => ({ status: 'running', expected_url: null, appearance_id: null, url: null }),
  campaign_memories: () => ({ session_id: null, category: 'plot', importance: 'medium', source: 'ai' }),
}

const NEW_COLUMNS: Record<string, string[]> = {
  sessions: ['recap', 'open_question'],
  messages: ['suggested_actions'],
  npcs: ['merged_into', 'distinct_from'],
}
const NEW_TABLES = ['story_threads', 'npc_reviews']

const GAME_COLUMNS: Record<string, string[]> = {
  campaigns: ['system_id', 'ruleset_version', 'schema_version', 'game_settings', 'scene_motif', 'uses_unsorted_library'],
  messages: ['turn_id', 'mechanics'],
  sessions: ['scene_memory', 'scene_memory_until'],
  rulebooks: ['system_id', 'ruleset_version', 'kind', 'content_hash'],
}
const GAME_TABLES = ['game_states', 'ai_usage', 'ai_settings']
const JOURNAL_COLUMNS: Record<string, string[]> = { messages: ['changes'] }
const JOURNAL_TABLES = ['journal_entries', 'journal_state']
const IMAGE_TABLES = ['character_images']
const PARTY_TABLES = ['party_states', 'party_events', 'npc_appearances', 'npc_image_jobs', 'rpc/save_party_turn']
/** ON DELETE SET NULL, for the links the journal must survive losing. */
const SET_NULL: Record<string, [table: string, column: string][]> = {
  messages: [['journal_entries', 'message_id']],
  sessions: [['journal_entries', 'session_id']],
  npcs: [['journal_entries', 'speaker_npc_id']],
  world_locations: [['journal_entries', 'location_id']],
  quests: [['journal_state', 'followed_id']],
}
/** Row level security without a policy: only the server may read these. */
const HIDDEN = ['story_threads', 'game_states', 'journal_entries', 'journal_state', 'party_states', 'party_events', 'npc_appearances', 'npc_image_jobs']

export class PostgrestEmulator {
  tables: Tables = {}
  /** Every write, for asserting that reading a page changes nothing. */
  writes: { method: string; table: string }[] = []
  /** Set false to behave like a database that has not run migration 018. */
  migrated = true
  /** Set false to behave like a database that has not run migration 019. */
  gamesMigrated = true
  /** Set false to behave like a database that has not run migration 020. */
  journalMigrated = true
  /** Set false to behave like a database that has not run migration 021. */
  imagesMigrated = true
  /** Set false to behave like a database that has not run migration 022. */
  partyMigrated = true
  /** Tables that refuse writes, for testing what happens when saving fails. */
  broken: string[] = []
  private clock = Date.now()

  constructor(seed: Tables = {}) {
    for (const [table, rows] of Object.entries(seed)) this.tables[table] = rows.map((r) => this.complete(table, r))
  }

  private complete(table: string, row: Row): Row {
    // Strictly increasing timestamps keep ordering stable within a millisecond.
    this.clock = Math.max(this.clock + 1, Date.now())
    const full: Row = { id: crypto.randomUUID(), created_at: new Date(this.clock).toISOString(), ...DEFAULTS[table]?.(), ...row }
    for (const col of this.missing(table)) delete full[col]
    return full
  }

  private missing(table: string): string[] {
    return [...(this.migrated ? [] : NEW_COLUMNS[table] ?? []), ...(this.gamesMigrated ? [] : GAME_COLUMNS[table] ?? []), ...(this.journalMigrated ? [] : JOURNAL_COLUMNS[table] ?? [])]
  }

  /** `userId` null means the service role. */
  private visible(table: string, userId: string | null): Row[] {
    const rows = (this.tables[table] ??= [])
    if (userId === null) return rows
    if (HIDDEN.includes(table)) return []
    if (table === 'campaigns') return rows.filter((r) => r.user_id === userId)
    const own = new Set((this.tables.campaigns ?? []).filter((c) => c.user_id === userId).map((c) => c.id))
    return rows.filter((r) => ('campaign_id' in r ? own.has(r.campaign_id as string) : r.user_id === userId))
  }

  async handle(req: { method: string; url: string; headers: Headers; body?: string }, userId: string | null): Promise<Response> {
    const url = new URL(req.url)
    const table = url.pathname.split('/rest/v1/')[1]
    const json = (status: number, body: unknown) =>
      new Response(status === 204 ? null : JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

    if (!this.partyMigrated && PARTY_TABLES.includes(table)) return json(404, { code: table.startsWith('rpc/') ? 'PGRST202' : 'PGRST205', message: `Could not find '${table}'` })
    if (table === 'rpc/save_party_turn') return this.saveParty(JSON.parse(req.body ?? '{}'), json)
    if (table.startsWith('rpc/')) return json(200, [])
    if ((!this.migrated && NEW_TABLES.includes(table)) || (!this.gamesMigrated && GAME_TABLES.includes(table)) || (!this.journalMigrated && JOURNAL_TABLES.includes(table)) || (!this.imagesMigrated && IMAGE_TABLES.includes(table))) return json(404, { code: 'PGRST205', message: `Could not find the table '${table}'` })

    const matches = this.filter(url.searchParams)
    const single = req.headers.get('accept')?.includes('vnd.pgrst.object') ?? false
    const wantsRows = req.headers.get('prefer')?.includes('return=representation') ?? false
    const reply = (rows: Row[]) => {
      if (!single) return json(200, rows)
      if (rows.length === 1) return json(200, rows[0])
      return json(406, { code: 'PGRST116', message: 'JSON object requested, multiple (or no) rows returned', details: `The result contains ${rows.length} rows` })
    }

    if (req.method === 'GET') {
      let rows = this.visible(table, userId).filter(matches)
      for (const part of (url.searchParams.get('order') ?? '').split(',').filter(Boolean).reverse()) {
        const [col, dir] = part.split('.')
        rows = [...rows].sort((a, b) => {
          const order = a[col]! < b[col]! ? -1 : a[col]! > b[col]! ? 1 : 0
          return dir === 'desc' ? -order : order
        })
      }
      const limit = url.searchParams.get('limit')
      return reply(limit ? rows.slice(0, Number(limit)) : rows)
    }

    if (this.broken.includes(table)) return json(500, { code: 'XX000', message: 'simulated failure' })
    this.writes.push({ method: req.method, table })
    const body = req.body ? (JSON.parse(req.body) as Row | Row[]) : {}
    const incoming = Array.isArray(body) ? body : [body]
    if (incoming.some((r) => this.missing(table).some((c) => c in r))) {
      return json(400, { code: 'PGRST204', message: 'Could not find the column in the schema cache' })
    }

    if (req.method === 'POST') {
      const conflict = url.searchParams.get('on_conflict')?.split(',')
      const all = (this.tables[table] ??= [])
      // The unique index idx_messages_turn.
      if (table === 'messages' && incoming.some((r) => r.turn_id && all.some((m) => m.turn_id === r.turn_id && m.session_id === r.session_id && m.role === r.role))) {
        return json(409, { code: '23505', message: 'duplicate key value violates unique constraint "idx_messages_turn"' })
      }
      if (table === 'journal_entries' && !conflict && incoming.some((r) => all.some((e) => e.id === r.id))) {
        return json(409, { code: '23505', message: 'duplicate key value violates unique constraint "journal_entries_pkey"' })
      }
      // The unique index idx_npc_image_jobs_one, and the primary key.
      if (table === 'npc_image_jobs' && incoming.some((r) => all.some((j) => j.id === r.id || (j.npc_id === r.npc_id && j.status === 'running')))) {
        return json(409, { code: '23505', message: 'duplicate key value violates unique constraint "idx_npc_image_jobs_one"' })
      }
      const saved = incoming.map((row) => {
        const existing = conflict && all.find((r) => conflict.every((c) => r[c] === row[c]))
        if (existing) return Object.assign(existing, row)
        const created = this.complete(table, { ...(table === 'campaigns' && userId ? { user_id: userId } : {}), ...row })
        all.push(created)
        return created
      })
      return wantsRows ? reply(saved) : json(201, null)
    }

    const targets = this.visible(table, userId).filter(matches)
    if (req.method === 'PATCH') {
      if (table === 'campaigns' && 'system_id' in incoming[0] && targets.some((r) => r.system_id !== incoming[0].system_id)) {
        return json(400, { code: '23514', message: 'A campaign cannot change game' })
      }
      for (const row of targets) Object.assign(row, incoming[0])
      return wantsRows ? reply(targets) : json(204, null)
    }
    if (req.method === 'DELETE') {
      this.tables[table] = this.tables[table].filter((r) => !targets.includes(r))
      const gone = new Set(targets.map((r) => r.id))
      for (const [other, column] of SET_NULL[table] ?? []) for (const row of this.tables[other] ?? []) if (gone.has(row[column])) row[column] = null
      return wantsRows ? reply(targets) : json(204, null)
    }
    return json(405, { message: 'Method not supported' })
  }

  /** The function save_party_turn: everything is checked before anything is written. */
  private saveParty(p: { p_campaign_id: string; p_party: Row; p_events?: Row[]; p_game?: Row | null; p_player_hp?: number | null; p_items?: { id?: string; name?: string; delta: number }[] }, json: (status: number, body: unknown) => Response): Response {
    if (this.broken.includes('party_states')) return json(500, { code: 'XX000', message: 'simulated failure' })
    const own = (table: string) => (this.tables[table] ??= []).filter((r) => r.campaign_id === p.p_campaign_id)
    const stale = (what: string) => json(409, { code: 'PT409', message: `stale ${what}` })
    const [party] = own('party_states')
    if (p.p_party.version === 0 ? party : party?.version !== p.p_party.version) return stale('party')
    const [game] = own('game_states')
    if (p.p_game && game?.version !== p.p_game.version) return stale('game')
    const items = p.p_items ?? []
    if (items.some((i) => i.id && !own('inventory_items').some((x) => x.id === i.id && (x.quantity as number) + i.delta >= 0))) return stale('item')
    const events = p.p_events ?? []
    if (events.some((e) => own('party_events').some((x) => x.id === e.id))) return json(409, { code: '23505', message: 'duplicate key value violates unique constraint "party_events_pkey"' })

    this.writes.push({ method: 'RPC', table: 'party_states' })
    const version = (p.p_party.version as number) + 1
    if (party) Object.assign(party, { data: p.p_party.data, version })
    else this.tables.party_states.push(this.complete('party_states', { ...p.p_party, campaign_id: p.p_campaign_id, version }))
    if (p.p_game) Object.assign(game, { data: p.p_game.data, pending: p.p_game.pending ?? null, log: p.p_game.log, version: (game.version as number) + 1 })
    if (p.p_player_hp != null) {
      for (const c of this.tables.campaigns ?? []) if (c.id === p.p_campaign_id) c.current_hp = p.p_player_hp
      for (const s of own('character_sheets')) { const hp = (s.data as { hp?: { current?: number } }).hp; if (hp && 'current' in hp) hp.current = p.p_player_hp }
    }
    for (const i of items) {
      const mine = i.id && this.tables.inventory_items.find((x) => x.id === i.id)
      if (!mine) { this.tables.inventory_items.push(this.complete('inventory_items', { campaign_id: p.p_campaign_id, name: i.name, quantity: i.delta })); continue }
      mine.quantity = (mine.quantity as number) + i.delta
      if (mine.quantity === 0) this.tables.inventory_items = this.tables.inventory_items.filter((x) => x !== mine)
    }
    for (const e of events) this.tables.party_events.push(this.complete('party_events', { ...e, campaign_id: p.p_campaign_id, rules: p.p_party.rules }))
    return json(200, version)
  }

  private filter(params: URLSearchParams): (row: Row) => boolean {
    const tests: ((row: Row) => boolean)[] = []
    for (const [column, expression] of params) {
      if (['select', 'order', 'limit', 'offset', 'on_conflict', 'columns'].includes(column)) continue
      const [, op, value] = expression.match(/^(\w+)\.([\s\S]*)$/) ?? []
      if (op === 'eq') tests.push((r) => String(r[column]) === value)
      else if (op === 'neq') tests.push((r) => String(r[column]) !== value)
      else if (op === 'gt') tests.push((r) => String(r[column]) > value)
      else if (op === 'gte') tests.push((r) => String(r[column]) >= value)
      else if (op === 'is') tests.push((r) => (value === 'null' ? r[column] == null : String(r[column]) === value))
      else if (op === 'ilike') tests.push((r) => String(r[column]).toLowerCase() === value.toLowerCase())
      else if (op === 'in') {
        const options = value.slice(1, -1).split(',').map((v) => v.replace(/^"|"$/g, ''))
        tests.push((r) => options.includes(String(r[column])))
      } else throw new Error(`Emulator does not support ${column}=${expression}`)
    }
    return (row) => tests.every((test) => test(row))
  }

  /** A fetch for createClient(url, key, { global: { fetch } }). Test tokens look like "user:<id>". */
  fetch: typeof fetch = async (input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
    const headers = new Headers(init?.headers)
    const token = headers.get('authorization')?.replace('Bearer ', '') ?? ''
    if (url.includes('/auth/v1/user')) {
      const id = token.startsWith('user:') ? token.slice(5) : null
      return new Response(JSON.stringify(id ? { id, aud: 'authenticated', email: 'player@example.test' } : { message: 'invalid token' }), { status: id ? 200 : 401 })
    }
    const userId = token.startsWith('user:') ? token.slice(5) : null
    return this.handle({ method: init?.method ?? 'GET', url, headers, body: init?.body as string | undefined }, userId)
  }
}
