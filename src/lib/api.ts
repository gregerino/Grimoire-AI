import type { Action, RollInput } from '@/games/last-standing/engine'
import type { GameView, LogEntry } from '@/games/last-standing/view'
import type { PartyRules, PartyView, PublicEvent } from '@/games/party/types'
import type { Bilingual } from '@/games/types'
import type { AiLevel, AiSettings } from '@/lib/ai-levels'
import type { Change, EntryInput, JournalEntry, JournalState, SearchHit, TurnChanges } from '@/lib/journal'
import type { Cast } from '@/stores/diceStore'
import type { BookKind, Campaign, PlayerThread } from '@/types/database'

const API_BASE = import.meta.env.VITE_API_URL || '/api'

/** Every call to the server carries the player's login; without it the server answers 401. */
async function apiFetch(url: string, options?: RequestInit): Promise<Response> {
  const { supabase } = await import('./supabase')
  const { data } = await supabase.auth.getSession()
  const token = data.session?.access_token
  return fetch(url, { ...options, headers: { ...options?.headers, ...(token && { Authorization: `Bearer ${token}` }) } })
}

async function jsonFetch(url: string, options?: RequestInit) {
  const res = await apiFetch(url, {
    ...options,
    headers: { 'Content-Type': 'application/json', ...options?.headers },
  })
  if (!res.ok) {
    throw new ApiError(res.status, await res.json().catch(() => ({ error: res.statusText })))
  }
  return res.json()
}

/** An answer that was not a success, with what the server said about it. */
export class ApiError extends Error {
  status: number
  code: string | null
  /** Set when a game rule said no, in both languages and with a printed page. */
  rule: RuleNote | null
  body: Record<string, unknown>
  constructor(status: number, body: Record<string, unknown>) {
    super(typeof body.error === 'string' ? body.error : 'Request failed')
    this.status = status
    this.code = typeof body.code === 'string' ? body.code : null
    this.rule = Array.isArray(body.text) ? { text: body.text as unknown as Bilingual, page: (body.page as number | null) ?? null } : null
    this.body = body
  }
}
export interface RuleNote { text: Bilingual; page: number | null }

// --- Games with rules calculated by the app ---

export interface NewGameCampaign {
  id: string; system_id: string; name: string; description: string; setting: string
  character: unknown; rules: string[]; language: 'sv' | 'en'; ai_provider?: string
}
export const createGameCampaign = (input: NewGameCampaign): Promise<{ campaign: Campaign }> =>
  jsonFetch(`${API_BASE}/game`, { method: 'POST', body: JSON.stringify(input) })
export const getGame = (campaignId: string): Promise<{ game: GameView }> => jsonFetch(`${API_BASE}/game/${campaignId}`)

const gameStep = (step: 'action' | 'roll' | 'leave') => (campaignId: string, body: object): Promise<{ game: GameView }> =>
  jsonFetch(`${API_BASE}/game/${campaignId}/${step}`, { method: 'POST', body: JSON.stringify(body) })
interface StepId { actionId: string; expectedVersion: number }
export const gameAct: (campaignId: string, body: StepId & { action: Action }) => Promise<{ game: GameView }> = gameStep('action')
export const gameRoll: (campaignId: string, body: StepId & RollInput & { rollId: string }) => Promise<{ game: GameView }> = gameStep('roll')
export const gameLeave: (campaignId: string, body: { expectedVersion: number }) => Promise<{ game: GameView }> = gameStep('leave')

// --- AI settings and use ---

export interface UsageGroup {
  provider: string; model: string; modelName: string; systemId: string | null; task: string
  calls: number; failed: number; retries: number; withoutNumbers: number
  input: number | null; cached: number | null; cacheWrite: number | null; output: number | null; reasoning: number | null; cost: number | null; medianMs: number | null
}
export interface UsageReport {
  days: number; available: boolean; groups: UsageGroup[]
  models: { provider: string; id: string; name: string; price: { input: number; cached: number; cacheWrite: number; output: number } | null; checked: string; source: string }[]
}
export const getUsage = (days: number): Promise<UsageReport> => jsonFetch(`${API_BASE}/ai/usage?days=${days}`)
export interface AiSettingsReport { settings: AiSettings; models: { id: string; provider: string; name: string; budgets: Record<AiLevel, number> }[] }
export const getAiSettings = (): Promise<AiSettingsReport> => jsonFetch(`${API_BASE}/ai/settings`)
export const saveAiSettings = (settings: AiSettings): Promise<{ settings: AiSettings }> =>
  jsonFetch(`${API_BASE}/ai/settings`, { method: 'PUT', body: JSON.stringify(settings) })

// --- Sessions ---

export function createSession(campaignId: string) {
  return jsonFetch(`${API_BASE}/session`, {
    method: 'POST',
    body: JSON.stringify({ campaign_id: campaignId }),
  })
}

export function listSessions(campaignId: string) {
  return jsonFetch(`${API_BASE}/session/list/${campaignId}`)
}

export function updateSession(sessionId: string, updates: Record<string, unknown>) {
  return jsonFetch(`${API_BASE}/session/${sessionId}`, {
    method: 'PATCH',
    body: JSON.stringify(updates),
  })
}

export function summarizeSession(sessionId: string, campaignId: string, characterName?: string) {
  return jsonFetch(`${API_BASE}/session/${sessionId}/summarize`, {
    method: 'POST',
    body: JSON.stringify({ campaign_id: campaignId, character_name: characterName }),
  })
}

export function saveMessage(sessionId: string, campaignId: string, role: string, content: string, turnId?: string) {
  return jsonFetch(`${API_BASE}/session/${sessionId}/message`, {
    method: 'POST',
    body: JSON.stringify({ campaign_id: campaignId, role, content, turn_id: turnId }),
  })
}

export function getMessages(sessionId: string) {
  return jsonFetch(`${API_BASE}/session/${sessionId}/messages`)
}

export async function uploadPdf(
  file: File,
  campaignId: string,
  userId: string
) {
  const safeName = sanitizeFilename(file.name)
  const basePath = `${userId}/${campaignId}/${Date.now()}-${safeName}`

  const { supabase } = await import('./supabase')
  const totalChunks = Math.ceil(file.size / CHUNK_SIZE)

  for (let i = 0; i < totalChunks; i++) {
    const start = i * CHUNK_SIZE
    const end = Math.min(start + CHUNK_SIZE, file.size)
    const chunk = file.slice(start, end)
    const path = totalChunks === 1 ? basePath : `${basePath}/part-${i}`
    const contentType = totalChunks === 1 ? 'application/pdf' : 'application/octet-stream'

    const { error } = await supabase.storage
      .from('pdfs')
      .upload(path, chunk, { contentType })
    if (error) throw new Error(`Storage upload failed (${i + 1}/${totalChunks}): ${error.message}`)
  }

  return jsonFetch(`${API_BASE}/pdf/process`, {
    method: 'POST',
    body: JSON.stringify({
      campaign_id: campaignId,
      storage_path: basePath,
      filename: safeName,
      total_chunks: totalChunks > 1 ? totalChunks : undefined,
    }),
  })
}

export async function listPdfs(campaignId: string) {
  const res = await apiFetch(`${API_BASE}/pdf/list/${campaignId}`)

  if (!res.ok) {
    const err = await res.json()
    throw new Error(err.error || 'Failed to list PDFs')
  }

  return res.json()
}

export async function deletePdf(pdfId: string) {
  const res = await apiFetch(`${API_BASE}/pdf/${pdfId}`, { method: 'DELETE' })

  if (!res.ok) {
    const err = await res.json()
    throw new Error(err.error || 'Failed to delete PDF')
  }

  return res.json()
}

export async function ragSearch(query: string, campaignId: string) {
  const res = await apiFetch(`${API_BASE}/rag/search`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ query, campaign_id: campaignId }),
  })

  if (!res.ok) {
    const err = await res.json()
    throw new Error(err.error || 'Search failed')
  }

  return res.json()
}

// --- Rulebooks ---

function sanitizeFilename(name: string): string {
  return name
    .normalize('NFKD')
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/\s/g, ' ')
    .replace(/[^\w .\-()]/g, '_')
}

const CHUNK_SIZE = 5 * 1024 * 1024

export interface BookSorting { system_id: string | null; ruleset_version?: string | null; kind?: BookKind | null }
export const sortRulebook = (id: string, sorting: BookSorting) =>
  jsonFetch(`${API_BASE}/rulebook/${id}`, { method: 'PATCH', body: JSON.stringify(sorting) })

export async function uploadRulebook(file: File, userId: string, sorting?: BookSorting) {
  const safeName = sanitizeFilename(file.name)
  const basePath = `${userId}/rulebooks/${Date.now()}-${safeName}`

  const { supabase } = await import('./supabase')
  const totalChunks = Math.ceil(file.size / CHUNK_SIZE)

  for (let i = 0; i < totalChunks; i++) {
    const start = i * CHUNK_SIZE
    const end = Math.min(start + CHUNK_SIZE, file.size)
    const chunk = file.slice(start, end)
    const path = totalChunks === 1 ? basePath : `${basePath}/part-${i}`
    const contentType = totalChunks === 1 ? 'application/pdf' : 'application/octet-stream'

    const { error } = await supabase.storage
      .from('pdfs')
      .upload(path, chunk, { contentType })
    if (error) throw new Error(`Storage upload failed (${i + 1}/${totalChunks}): ${error.message}`)
  }

  return jsonFetch(`${API_BASE}/rulebook/process`, {
    method: 'POST',
    body: JSON.stringify({
      storage_path: basePath,
      filename: safeName,
      total_chunks: totalChunks > 1 ? totalChunks : undefined,
      ...sorting,
    }),
  })
}

export async function listRulebooks(userId: string) {
  const res = await apiFetch(`${API_BASE}/rulebook/list/${userId}`)
  if (!res.ok) {
    const err = await res.json()
    throw new Error(err.error || 'Failed to list rulebooks')
  }
  return res.json()
}

export async function deleteRulebook(rulebookId: string) {
  const res = await apiFetch(`${API_BASE}/rulebook/${rulebookId}`, { method: 'DELETE' })
  if (!res.ok) {
    const err = await res.json()
    throw new Error(err.error || 'Failed to delete rulebook')
  }
  return res.json()
}

export interface GameState {
  hpChange?: number
  conditionsAdded?: string[]
  conditionsRemoved?: string[]
  lootFound?: {
    name: string
    category: string
    rarity?: string
    description?: string
    weight?: number
    value_gp?: number
    value_sp?: number
    value_cp?: number
    properties?: Record<string, unknown>
  }[]
  currencyFound?: { gp?: number; sp?: number; cp?: number }
  timeAdvance?: number
  xpGained?: number
  memoryUpdate?: string
  locationChange?: string
  chaosFactor?: number
  npcMet?: { name: string; race?: string; disposition: string; description?: string } | null
  questUpdate?: {
    title: string
    status: string
    description?: string
    sourceNpcName?: string
    targetLocationName?: string
    reward?: {
      gp?: number
      items?: string[]
      reputation?: { factionName: string; change: number }
      narrative?: string
    }
    update?: string
  } | null
  combatStart?: {
    enemies: Array<{
      name: string
      initiative: number
      hp: { current: number; max: number }
      ac: number
    }>
    playerInitiative?: number
  }
  combatEnd?: boolean
  combatDamage?: Array<{ target: string; amount: number; type?: string }>
  combatHealing?: Array<{ target: string; amount: number }>
  conditionsApplied?: Array<{ target: string; condition: string }>
  conditionsLifted?: Array<{ target: string; condition: string }>
  spellSlotUsed?: { level: number }
  deathSaveResult?: { roll: number }
  restType?: 'short' | 'long'
  hitDiceUsed?: number
  levelUp?: boolean
  speech?: Array<{ speaker: string; text: string }>
  audio?: {
    ambient?: string
    music?: string
    sfx?: string[]
  }
  locationUpdate?: {
    name: string
    type: 'region' | 'city' | 'dungeon' | 'wilderness' | 'building'
    description?: string
    parentName?: string
    terrain?: string
    coordinates?: { x: number; y: number }
    discovered?: boolean
    connectedTo?: string[]
  }
  reputationChange?: {
    factionName: string
    change: number
    reason?: string
  }
  factionMet?: {
    name: string
    description?: string
    alignment?: string
  }
  npcInteraction?: {
    npcName: string
    type: 'conversation' | 'combat' | 'trade' | 'quest' | 'other'
    summary: string
    sentiment?: 'positive' | 'negative' | 'neutral'
  }
  travelStart?: {
    from: string
    to: string
    terrain?: string
    dangerLevel?: number
  }
}

// --- Character ---

export async function saveCharacterSheet(campaignId: string, character: unknown) {
  return jsonFetch(`${API_BASE}/character/save`, {
    method: 'POST',
    body: JSON.stringify({ campaign_id: campaignId, character }),
  })
}

export async function getCharacterSheet(campaignId: string) {
  return jsonFetch(`${API_BASE}/character/${campaignId}`)
}

export async function deleteCharacterSheet(campaignId: string) {
  return jsonFetch(`${API_BASE}/character/${campaignId}`, { method: 'DELETE' })
}

export async function syncCharacterFromDndb(campaignId: string, url: string) {
  return jsonFetch(`${API_BASE}/character/sync-dndb`, {
    method: 'POST',
    body: JSON.stringify({ campaign_id: campaignId, url }),
  })
}

// --- Oracle ---

export async function rollFate(odds: string, chaosFactor: number) {
  return jsonFetch(`${API_BASE}/oracle/fate`, {
    method: 'POST',
    body: JSON.stringify({ odds, chaosFactor }),
  })
}

export async function rollEvent() {
  return jsonFetch(`${API_BASE}/oracle/event`, {
    method: 'POST',
    body: JSON.stringify({}),
  })
}

// --- Rest ---

export function performRest(
  campaignId: string,
  type: 'short' | 'long',
  hitDiceUsed?: number,
) {
  return jsonFetch(`${API_BASE}/character/${campaignId}/rest`, {
    method: 'PATCH',
    body: JSON.stringify({ type, hitDiceUsed }),
  })
}

// --- NPC ---

export function aiUpdateNpc(npcId: string, context: string) {
  return jsonFetch(`${API_BASE}/npc/${npcId}/ai-update`, {
    method: 'POST',
    body: JSON.stringify({ context }),
  })
}

// --- Sidekick ---

export function createSidekick(payload: {
  campaign_id: string
  name: string
  kit: 'expert' | 'spellcaster' | 'warrior'
  level: number
  stats: { str: number; dex: number; con: number; int: number; wis: number; cha: number }
}) {
  return jsonFetch(`${API_BASE}/sidekick`, {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

export function levelUpSidekick(sidekickId: string, level: number) {
  return jsonFetch(`${API_BASE}/sidekick/${sidekickId}/level`, {
    method: 'PATCH',
    body: JSON.stringify({ level }),
  })
}

// --- Image Generation ---

export interface PortraitJob { id: string; npc_id: string; status: 'running' | 'ready' | 'accepted' | 'rejected' | 'failed' | 'stale'; url: string | null }
export interface Passage { messageId: string; index: number; text: string }
export const getPortraitJob = (npcId: string): Promise<{ job: PortraitJob | null }> => jsonFetch(`${API_BASE}/image/npc/${npcId}`)
export const getPassages = (npcId: string): Promise<{ passages: Passage[] }> => jsonFetch(`${API_BASE}/image/npc/${npcId}/passages`)
/** Costs money. Answers when the picture is there, or at once if one is already being made. */
export const drawPortrait = (npcId: string, jobId: string, passage?: Pick<Passage, 'messageId' | 'index'>): Promise<{ job: PortraitJob | null; reason?: string }> =>
  jsonFetch(`${API_BASE}/image/npc/${npcId}`, { method: 'POST', body: JSON.stringify({ job_id: jobId, ...(passage && { passage }) }) })
export const answerPortrait = (npcId: string, jobId: string, answer: 'accept' | 'reject'): Promise<{ job: PortraitJob }> =>
  jsonFetch(`${API_BASE}/image/npc/${npcId}/${answer}`, { method: 'POST', body: JSON.stringify({ job_id: jobId }) })

// --- The group ---

export const getParty = (campaignId: string): Promise<{ party: PartyView }> => jsonFetch(`${API_BASE}/party/${campaignId}`)
export const getPartyHistory = (campaignId: string, npcId: string | null): Promise<{ events: PublicEvent[] }> =>
  jsonFetch(`${API_BASE}/party/${campaignId}/history${npcId ? `?npc=${npcId}` : ''}`)
export const choosePartyRules = (campaignId: string, rules: PartyRules, systemId: string): Promise<{ party: PartyView }> =>
  jsonFetch(`${API_BASE}/party/${campaignId}/rules`, { method: 'POST', body: JSON.stringify({ rules, system_id: systemId }) })

export async function generateImage(
  campaignId: string,
  type: 'location',
  data: Record<string, unknown>,
  sessionId?: string | null,
): Promise<{ url: string | null; reason?: string }> {
  return jsonFetch(`${API_BASE}/image/generate`, {
    method: 'POST',
    body: JSON.stringify({ campaign_id: campaignId, session_id: sessionId, type, data }),
  })
}

// --- TTS ---

export async function fetchTtsAudio(text: string, speaker: string, voiceId?: string | null, temperature?: number): Promise<Blob> {
  const res = await apiFetch(`${API_BASE}/tts/stream`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text, speaker, ...(voiceId ? { voiceId } : {}), ...(temperature != null ? { temperature } : {}) }),
  })
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: res.statusText }))
    throw new Error(err.error || 'TTS failed')
  }
  return res.blob()
}

export interface TtsVoice {
  id: string
  name: string
  description: string
}

export async function fetchTtsVoices(): Promise<TtsVoice[]> {
  const res = await jsonFetch(`${API_BASE}/tts/voices`)
  return res.voices
}

// --- Locations ---

export function listLocations(campaignId: string) {
  return jsonFetch(`${API_BASE}/location/list/${campaignId}`)
}

export function createLocation(data: Record<string, unknown>) {
  return jsonFetch(`${API_BASE}/location`, {
    method: 'POST',
    body: JSON.stringify(data),
  })
}

export function updateLocation(id: string, updates: Record<string, unknown>) {
  return jsonFetch(`${API_BASE}/location/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(updates),
  })
}

export function deleteLocation(id: string) {
  return jsonFetch(`${API_BASE}/location/${id}`, { method: 'DELETE' })
}

export function connectLocations(id: string, otherId: string) {
  return jsonFetch(`${API_BASE}/location/${id}/connect/${otherId}`, {
    method: 'POST',
    body: JSON.stringify({}),
  })
}

// --- Factions ---

export function listFactions(campaignId: string) {
  return jsonFetch(`${API_BASE}/faction/list/${campaignId}`)
}

export function createFaction(data: Record<string, unknown>) {
  return jsonFetch(`${API_BASE}/faction`, {
    method: 'POST',
    body: JSON.stringify(data),
  })
}

export function updateFactionReputation(factionId: string, campaignId: string, change: number) {
  return jsonFetch(`${API_BASE}/faction/${factionId}/reputation`, {
    method: 'PATCH',
    body: JSON.stringify({ campaign_id: campaignId, change }),
  })
}

// --- Travel ---

export function startTravel(campaignId: string, fromId: string, toId: string, sessionId?: string) {
  return jsonFetch(`${API_BASE}/travel/start`, {
    method: 'POST',
    body: JSON.stringify({
      campaign_id: campaignId,
      from_id: fromId,
      to_id: toId,
      session_id: sessionId || null,
    }),
  })
}

// --- Memory ---

export function listMemories(campaignId: string) {
  return jsonFetch(`${API_BASE}/memory/list/${campaignId}`)
}

export function createMemory(data: Record<string, unknown>) {
  return jsonFetch(`${API_BASE}/memory`, {
    method: 'POST',
    body: JSON.stringify(data),
  })
}

export function updateMemory(id: string, updates: Record<string, unknown>) {
  return jsonFetch(`${API_BASE}/memory/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(updates),
  })
}

export function deleteMemory(id: string) {
  return jsonFetch(`${API_BASE}/memory/${id}`, { method: 'DELETE' })
}

// --- Tavern ---

export function generateTavern(campaignId: string, regionName?: string) {
  return jsonFetch(`${API_BASE}/tavern/generate`, {
    method: 'POST',
    body: JSON.stringify({ campaign_id: campaignId, region_name: regionName }),
  })
}

// --- Chat ---

export interface ChatRequest {
  message: string
  campaignId: string
  sessionId: string
  history: { role: string; content: string }[]
  provider?: 'claude' | 'openai'
  ttsLanguage?: string
  /** The same for every attempt at one turn, so it is answered only once. */
  turnId?: string
  /** The game this page is showing. The server refuses a turn meant for another. */
  systemId?: string
}

export interface ChatHandlers {
  onChunk: (text: string) => void
  onGameState: (gs: GameState) => void
  onSuggestions: (suggestions: string[]) => void
  /** Saved rolls and rules behind this part of the story. */
  onMechanics?: (entries: LogEntry[]) => void
  onGame?: (game: GameView) => void
  onRuleNote?: (note: RuleNote) => void
  onParty?: (party: PartyView) => void
  /** Finished rolls to show, before anything that tells how they went. */
  onThrows?: (casts: Cast[]) => void
  /** The reply is stored, under this id. */
  onSaved?: (messageId: string) => void
  /** What the turn changed, from saved data. */
  onChanges?: (changes: Change[]) => void
  /** The reply arrived but could not be stored. */
  onSaveFailed: () => void
  onDone: () => void
  onError: (error: unknown) => void
}

/** Streams one reply. Calls exactly one of onDone and onError, and never throws. */
export async function sendChatMessage(request: ChatRequest, handlers: ChatHandlers): Promise<void> {
  try {
    const res = await apiFetch(`${API_BASE}/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message: request.message,
        campaign_id: request.campaignId,
        session_id: request.sessionId,
        history: request.history,
        ...(request.provider && { provider: request.provider }),
        ...(request.ttsLanguage && { ttsLanguage: request.ttsLanguage }),
        ...(request.turnId && { turn_id: request.turnId }),
        ...(request.systemId && { system_id: request.systemId }),
      }),
    })
    if (!res.ok) {
      throw new ApiError(res.status, await res.json().catch(() => ({ error: 'Chat failed' })))
    }
    const reader = res.body?.getReader()
    if (!reader) throw new Error('No response stream')

    const decoder = new TextDecoder()
    let buffer = ''
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      buffer += decoder.decode(value, { stream: true })
      const lines = buffer.split('\n')
      buffer = lines.pop() || ''

      for (const line of lines) {
        if (!line.startsWith('data: ')) continue
        const data = line.slice(6)
        if (data === '[DONE]') {
          handlers.onDone()
          return
        }
        let event: { content?: string; gameState?: GameState; suggestions?: string[]; saveFailed?: boolean; error?: string; mechanics?: LogEntry[]; game?: GameView; ruleNote?: RuleNote; party?: PartyView; throws?: Cast[]; saved?: { id: string }; changes?: Change[] }
        try {
          event = JSON.parse(data)
        } catch {
          continue
        }
        if (event.error) throw new Error(event.error)
        if (event.throws) handlers.onThrows?.(event.throws)
        if (event.content) handlers.onChunk(event.content)
        if (event.suggestions) handlers.onSuggestions(event.suggestions)
        if (event.saved) handlers.onSaved?.(event.saved.id)
        if (event.changes) handlers.onChanges?.(event.changes)
        if (event.saveFailed) handlers.onSaveFailed()
        if (event.gameState) handlers.onGameState(event.gameState)
        if (event.mechanics) handlers.onMechanics?.(event.mechanics)
        if (event.game) handlers.onGame?.(event.game)
        if (event.ruleNote) handlers.onRuleNote?.(event.ruleNote)
        if (event.party) handlers.onParty?.(event.party)
      }
    }
    throw new Error('The reply was cut off')
  } catch (error) {
    handlers.onError(error)
  }
}

// --- Story threads ---

export async function listThreads(campaignId: string): Promise<PlayerThread[]> {
  const { threads } = await jsonFetch(`${API_BASE}/story/${campaignId}/threads`)
  return threads
}

// --- The player's journal ---

const journal = (campaignId: string, path = '') => `${API_BASE}/journal/${campaignId}${path}`

export const getJournal = (campaignId: string): Promise<{ entries: JournalEntry[]; state: JournalState; changes: TurnChanges[] }> => jsonFetch(journal(campaignId))

/** The browser chooses the id, so trying again never makes a second note. */
export const putEntry = async (campaignId: string, id: string, input: EntryInput): Promise<JournalEntry> =>
  (await jsonFetch(journal(campaignId, `/entries/${id}`), { method: 'PUT', body: JSON.stringify(input) })).entry

export const deleteEntry = (campaignId: string, id: string) => jsonFetch(journal(campaignId, `/entries/${id}`), { method: 'DELETE' })

export const patchJournalState = async (campaignId: string, patch: Partial<JournalState>): Promise<JournalState> =>
  (await jsonFetch(journal(campaignId, '/state'), { method: 'PATCH', body: JSON.stringify(patch) })).state

export const searchJournal = async (campaignId: string, query: string): Promise<SearchHit[]> =>
  (await jsonFetch(journal(campaignId, '/search'), { method: 'POST', body: JSON.stringify({ query }) })).hits
