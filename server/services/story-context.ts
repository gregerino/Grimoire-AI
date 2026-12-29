// Chooses what the model gets to read for one turn. The order is fixed: what
// never changes first (reused from the provider's cache), then the talk, then
// what is true right now together with the player's words.
import type { AiProvider, Campaign } from '../../src/types/database'
import type { ServerGame } from '../games/types'
import { MAX_PLAYER_CHARS, type StoryBudget } from '../lib/budget'
import { estimateTokens, modelOf } from '../lib/models'
import type { CallContext, Part, Talk } from '../lib/ai'
import { supabaseAdmin } from '../lib/supabase-admin'
import type { StoryLanguage } from '../prompts/shared'
import type { GameRow } from './game-state'
import { searchLibrary } from './library'
import { sharedNotesBlock } from './journal'
import { loadNpcMemories, loadNpcs, npcPromptBlock } from './npc-memory'
import { loadSessionTalk } from './scene-memory'
import { loadThreads, threadPromptBlock } from './story-threads'

export class TooLong extends Error {}

export interface StoryRequest { system: Part[]; messages: Talk[]; knownText: string }

const words = (text: string) => new Set(text.toLowerCase().match(/[\p{L}\p{N}]{4,}/gu) ?? [])

/** The memories that touch the scene, then the important and the newest. */
export function chooseMemories(all: { content: string; category?: string | null; importance?: string | null }[], scene: string, count: number): string[] {
  const here = words(scene)
  return all
    .map((m, age) => {
      const own = [...words(m.content)]
      const shared = own.filter((w) => here.has(w)).length
      return { m, age, score: (m.importance === 'high' ? 3 : 0) + Math.min(3, shared) + Math.max(0, 3 - age * 0.3) }
    })
    .sort((a, b) => b.score - a.score || a.age - b.age)
    .slice(0, count)
    .sort((a, b) => b.age - a.age)
    .map(({ m }) => `- ${m.category ? `[${m.category}${m.importance === 'high' ? ' ★' : ''}] ` : ''}${m.content}`)
}

const timeOfDay = (h: number) =>
  h >= 5 && h < 7 ? 'dawn' : h >= 7 && h < 10 ? 'morning' : h >= 10 && h < 14 ? 'midday' : h >= 14 && h < 17 ? 'afternoon'
    : h >= 17 && h < 19 ? 'dusk' : h >= 19 && h < 21 ? 'evening' : h >= 21 || h < 1 ? 'night' : 'midnight'
const standing = (score: number) => (score <= 10 ? 'enemy' : score <= 25 ? 'unfriendly' : score <= 50 ? 'neutral' : score <= 70 ? 'friendly' : score <= 90 ? 'honored' : 'exalted')

interface Place { id: string; name: string; type: string; description: string | null }
interface Quest { title: string; status: string; description: string | null; priority?: string }

const MAX_PLACES = 25

function worldBlock(campaign: Campaign, game: ServerGame, places: Place[], factions: { id: string; name: string }[], reputation: { faction_id: string; score: number }[], quests: Quest[], recent: string): string {
  const here = places.find((p) => p.id === campaign.current_location_id)
  const text = recent.toLowerCase()
  // A long campaign knows many places. Those just mentioned come first.
  const names = [...places].sort((a, b) => Number(text.includes(b.name.toLowerCase())) - Number(text.includes(a.name.toLowerCase()))).slice(0, MAX_PLACES).map((p) => p.name)
  return [
    '[CAMPAIGN CONTEXT: right now]',
    `Time: Day ${campaign.world_day ?? 1}, ${timeOfDay(campaign.world_hour ?? 8)} (hour ${campaign.world_hour ?? 8})`,
    game.chaos && `Chaos Factor: ${campaign.chaos_factor ?? 5}/9`,
    here && `Current Location: ${here.name} (${here.type})${here.description ? `. ${here.description}` : ''}`,
    names.length > 0 && `Known Locations: ${names.join(', ')}`,
    factions.length > 0 && `Faction Standings: ${factions.map((f) => {
      const score = reputation.find((r) => r.faction_id === f.id)?.score ?? 50
      return `${f.name}: ${standing(score)} (${score}/100)`
    }).join(', ')}`,
    quests.length > 0 && `Active Quests & Rumors:\n${quests.map((q) => `  - [${q.priority === 'personal' ? 'personal goal' : q.status}] ${q.title}${q.description ? `: ${q.description}` : ''}`).join('\n')}`,
    '[END CAMPAIGN CONTEXT]',
  ].filter(Boolean).join('\n')
}

/** The end of the previous session, for the first message of a new one. */
async function lastScene(campaignId: string, sessionId: string | undefined, narrator: string): Promise<string> {
  const { data } = await supabaseAdmin.from('messages').select('session_id, role, content').eq('campaign_id', campaignId).order('created_at', { ascending: false }).limit(8)
  return ((data ?? []) as { session_id: string; role: string; content: string }[])
    .filter((m) => m.session_id !== sessionId).slice(0, 6).reverse()
    .map((m) => `${m.role === 'user' ? 'PLAYER' : narrator}: ${m.content.slice(0, 1500)}`).join('\n\n')
}

export async function buildStoryRequest(input: {
  campaign: Campaign; game: ServerGame; state: GameRow | null; provider: AiProvider; budget: StoryBudget; language: StoryLanguage
  message: string; sessionId?: string; turnId?: string; fallbackHistory: { role: string; content: string }[]; context: CallContext
  /** What companions are doing, already decided. */
  companions?: string
}): Promise<StoryRequest> {
  const { campaign, game, state, budget, language, message, sessionId } = input
  if (message.length > MAX_PLAYER_CHARS) throw new TooLong()
  const table = (name: string) => supabaseAdmin.from(name).select('*').eq('campaign_id', campaign.id)

  const [talk, memories, places, factions, reputation, quests, npcs, npcMemories, threads, sheet] = await Promise.all([
    sessionId ? loadSessionTalk(sessionId) : Promise.resolve({ memory: { text: '', until: null }, messages: [] }),
    table('campaign_memories').order('created_at', { ascending: false }).limit(60),
    table('world_locations').eq('discovered', true),
    table('factions'), table('faction_reputation'),
    table('quests').in('status', ['rumor', 'active']),
    loadNpcs(campaign.id), loadNpcMemories(campaign.id), loadThreads(campaign.id),
    game.engine ? Promise.resolve({ data: null }) : table('character_sheets').maybeSingle(),
  ])

  // The saved session is the truth. The browser's copy is only used without one.
  let history = talk.messages.map((m) => ({ role: m.role, text: m.content, turn: m.turn_id }))
  const asked = history.at(-1)
  if (asked?.role === 'user' && (!asked.turn || !input.turnId || asked.turn === input.turnId)) history = history.slice(0, -1)
  if (history.length === 0 && !talk.memory.text) history = input.fallbackHistory.filter((h) => typeof h?.content === 'string').slice(-budget.checkpointAt).map((h) => ({ role: h.role === 'user' ? 'user' as const : 'assistant' as const, text: h.content, turn: null }))

  const opening = history.length === 0 && !talk.memory.text ? await lastScene(campaign.id, sessionId, game.narrator) : ''
  const recent = [opening, talk.memory.text, ...history.slice(-8).map((h) => h.text), message].join('\n')
  const lastReply = history.findLast((h) => h.role === 'assistant')?.text ?? opening
  // "🎲 14" says nothing on its own, so the search also gets the end of the scene.
  const excerpts = await searchLibrary(message.length > 80 ? message : `${lastReply.slice(-300)}\n${message}`, campaign, game, budget.excerpts, input.context)

  const notes = await sharedNotesBlock(campaign.id, input.context.userId, recent.slice(-4000))
  const day = campaign.world_day ?? 1
  const names = new Map(npcs.map((n) => [n.id, n.name]))
  const chosen = chooseMemories((memories.data ?? []) as { content: string }[], recent.slice(-4000), budget.memories)
  const resolved = state && game.engine ? game.engine.resolved(state, language) : ''

  const stable = game.instructions(language)
  const campaignBlock = [
    game.campaign(campaign, game.engine ? state?.data as Record<string, unknown> ?? null : (sheet.data as { data?: Record<string, unknown> } | null)?.data ?? null),
    campaign.dm_notes && `[DM NOTES: follow these instructions for this campaign]\n${campaign.dm_notes}\n[END DM NOTES]`,
    talk.memory.text && `[SCENE MEMORY: what has happened earlier in this session]\n${talk.memory.text}\n[END SCENE MEMORY]`,
  ].filter(Boolean).join('\n\n')

  // Highest priority first. Whatever does not fit is left out whole, from the end.
  const must = [
    state && game.engine ? game.engine.state(campaign, state, language) : '',
    worldBlock(campaign, game, (places.data ?? []) as Place[], factions.data ?? [], reputation.data ?? [], (quests.data ?? []) as Quest[], recent),
    threadPromptBlock(threads, day, names),
    input.companions ?? '',
    resolved,
  ].filter(Boolean)
  const model = modelOf(input.provider)
  const size = (text: string) => estimateTokens(text, model) + 8
  let left = budget.input - size(stable) - size(campaignBlock) - must.reduce((a, b) => a + size(b), 0) - size(message)
  // Even without anything optional it does not fit: say so instead of cutting.
  if (left < 0) throw new TooLong()

  const talkKept: typeof history = []
  for (const h of [...history].reverse()) {
    if (size(h.text) > left) break
    left -= size(h.text)
    talkKept.unshift(h)
  }
  const optional: { key: string; text: string }[] = []
  const add = (key: string, text: string) => {
    if (!text || size(text) > left) return false
    left -= size(text)
    optional.push({ key, text })
    return true
  }
  add('opening', opening && `[WHERE THE STORY LEFT OFF: continue from here, do not introduce the character or the campaign again]\n${opening}\n[END]`)
  add('people', npcPromptBlock(npcs, npcMemories, { locationId: campaign.current_location_id ?? null, recentText: recent.slice(-6000) }, budget.people))
  add('notes', notes)
  for (let n = chosen.length; n > 0; n = Math.floor(n / 2)) {
    if (add('memories', `[CAMPAIGN MEMORY: earlier events]\n${chosen.slice(-n).join('\n')}\n[END CAMPAIGN MEMORY]`)) break
  }
  const [open, close] = game.excerptTitle
  for (let n = excerpts.length; n > 0; n--) if (add('excerpts', `${open}\n${excerpts.slice(0, n).join('\n\n---\n\n')}\n${close}`)) break
  const extra = (key: string) => optional.find((o) => o.key === key)?.text ?? ''

  const now = [extra('excerpts'), extra('memories'), extra('people'), extra('notes'), extra('opening'), ...must, `[PLAYER]\n${message}`].filter(Boolean).join('\n\n')
  // Providers want the talk to begin with the player and to alternate.
  const messages: Talk[] = []
  for (const h of talkKept) {
    const before = messages.at(-1)
    if (!before && h.role === 'assistant') messages.push({ role: 'user', text: '(The story continues.)' })
    if (before?.role === h.role) before.text += `\n\n${h.text}`
    else messages.push({ role: h.role, text: h.text })
  }
  if (messages.at(-1)?.role === 'user') messages.push({ role: 'assistant', text: '(No reply was given.)' })
  if (messages.length > 0) messages.at(-1)!.cache = true

  return {
    system: [{ text: stable, cache: true }, { text: campaignBlock, cache: true }],
    messages: [...messages, { role: 'user', text: now }],
    knownText: [recent, campaign.character_name ?? '', ...names.values(), ...((places.data ?? []) as Place[]).map((p) => p.name), ...((quests.data ?? []) as Quest[]).map((q) => q.title)].join('\n'),
  }
}
