// Who travels with the player: loading, saving and telling. The rules of each
// game are in games/party. Everything a turn decides is saved once, together,
// under ids made from the turn, so the same turn never rolls twice.
import type { ServerGame } from '../games/types'
import { dndParty } from '../games/party/dnd'
import { lastStandingParty } from '../games/party/last-standing'
import { unchanged, type Act, type Applied, type Context, type Item, type PartyData, type PartyEngine } from '../games/party/types'
import { isHere, isMember, join, openPeriod, part, passAway, propose, reunite, revive, separate, setTask, settle, wait, type Members } from '../../src/games/party/membership'
import { PROFILE_VERSION, ROLES, type MemberView, type PartyRules, type PartyView, type PublicEvent, type When } from '../../src/games/party/types'
import { RuleError } from '../../src/games/rule-error'
import type { LogEntry } from '../../src/games/last-standing/view'
import type { Change } from '../../src/lib/journal'
import { resolveMerged } from '../../src/lib/npc-match'
import { sameScene } from '../../src/lib/places'
import type { AiProvider, Campaign, Npc, NpcInteractionLog, WorldLocation } from '../../src/types/database'
import { askModel, type CallContext } from '../lib/ai'
import { TASK_OUTPUT } from '../lib/budget'
import { jsonIn, list, object, oneOf, words, type Raw } from '../lib/read'
import { supabaseAdmin } from '../lib/supabase-admin'
import { planInstructions, profileInstructions } from '../prompts/party'
import type { StoryLanguage } from '../prompts/shared'
import { loadGame, MissingTable, type GameRow } from './game-state'
import { loadNpcMemories } from './npc-memory'
import { loadSessionTalk } from './scene-memory'

const ENGINES: Record<PartyRules, PartyEngine> = { 'dnd-2024': dndParty, 'last-standing-d10': lastStandingParty }
/** Which rules each game may use, and the editions that need no choice. */
const SUPPORT: Record<string, { rules: PartyRules; editions: string[] }> = {
  dnd: { rules: 'dnd-2024', editions: ['5.5e'] }, 'last-standing': { rules: 'last-standing-d10', editions: ['core-1'] },
}

export interface PartyRow { campaign_id: string; system_id: string; ruleset_version: string; rules: PartyRules; profile_version: number; version: number; data: PartyData }
export class StaleParty extends Error {}
/** The saved group belongs to another game or edition. Nothing is rolled or written. */
export class WrongRules extends Error {}

const BLANK: PartyData = { members: {}, profiles: {}, secrets: {}, rules: {}, untold: [] }
const MISSING = new Set(['PGRST205', '42P01', 'PGRST202', '42883'])
const systemOf = (c: Campaign) => c.system_id ?? 'dnd'
const editionOf = (c: Campaign) => c.ruleset_version ?? SUPPORT[systemOf(c)]?.editions[0] ?? ''

/** Null for an edition nobody has chosen rules for. Such a group can be read but not played. */
export function rulesOf(campaign: Campaign, row: PartyRow | null): PartyRules | null {
  const support = SUPPORT[systemOf(campaign)]
  if (!support) return null
  if (row?.rules === support.rules) return row.rules
  return support.editions.includes(editionOf(campaign)) ? support.rules : null
}
export const choicesFor = (campaign: Campaign): PartyRules[] => { const s = SUPPORT[systemOf(campaign)]; return s ? [s.rules] : [] }

export async function loadParty(campaign: Campaign): Promise<PartyRow | null> {
  const { data, error } = await supabaseAdmin.from('party_states').select('*').eq('campaign_id', campaign.id).maybeSingle()
  if (error) throw MISSING.has(error.code) ? new MissingTable(error.message) : new Error(error.message)
  if (!data) return null
  const row = { ...data, data: { ...BLANK, ...data.data } } as PartyRow
  if (row.system_id !== systemOf(campaign) || row.ruleset_version !== editionOf(campaign)) throw new WrongRules()
  return row
}
const npcsOf = async (campaignId: string) => ((await supabaseAdmin.from('npcs').select('*').eq('campaign_id', campaignId)).data ?? []) as Npc[]

/** Two entries the player has said are one person share one place in the group. */
function follow(data: PartyData, npcs: Npc[]): PartyData {
  const moved = npcs.filter((n) => n.merged_into && (data.members[n.id] || data.profiles[n.id]))
  if (moved.length === 0) return data
  const next = structuredClone(data)
  for (const n of moved) {
    const to = resolveMerged(n, npcs).id
    for (const part of [next.members, next.profiles, next.secrets] as Record<string, unknown>[]) {
      if (part[n.id] !== undefined && part[to] === undefined) part[to] = part === next.members ? { ...part[n.id] as object, npcId: to } : part[n.id]
      delete part[n.id]
    }
  }
  return next
}

export const minutes = (c: Pick<Campaign, 'world_day' | 'world_hour'>) => (((c.world_day ?? 1) - 1) * 24 + (c.world_hour ?? 8)) * 60
const randomDie = (sides: number) => Math.floor(Math.random() * sides) + 1

export async function contextOf(campaign: Campaign, game: GameRow | null): Promise<Context> {
  const dnd = systemOf(campaign) === 'dnd'
  const [sheet, items] = dnd ? await Promise.all([
    supabaseAdmin.from('character_sheets').select('*').eq('campaign_id', campaign.id).maybeSingle(), supabaseAdmin.from('inventory_items').select('*').eq('campaign_id', campaign.id),
  ]) : [{ data: null }, { data: [] }]
  return { campaign, game, sheet: object(sheet.data?.data), items: (items.data ?? []) as Item[], now: minutes(campaign), rng: randomDie }
}

// ── Saving ─────────────────────────────────────────────────
export interface Turn { sessionId: string | null; turnId: string | null }
interface Changed { row: PartyRow; game: GameRow | null; events: PublicEvent[]; changes: Change[]; applied: Applied; already: boolean; npcs: Npc[]; ctx: Context }

const healthOf = (engine: PartyEngine, data: PartyData, id: string) => (data.profiles[id] ? engine.card(data.profiles[id].profile, data, id).health : null)
const PRESENCE: Record<string, [string, string]> = { here: ['är med dig', 'is with you'], waiting: ['väntar', 'is waiting'], separated: ['är skild från dig', 'is separated from you'], left: ['har lämnat dig', 'has left you'], dead: ['är död', 'is dead'] }

/** What the journal says has changed about companions. */
function partyChanges(engine: PartyEngine, before: PartyData, after: PartyData, npcs: Npc[]): Change[] {
  return Object.keys(after.members).flatMap((id): Change[] => {
    const name = npcs.find((n) => n.id === id)?.name
    if (!name) return []
    const target = { type: 'npc' as const, id }
    const [was, is] = [before.members[id], after.members[id]]
    const [from, to] = [healthOf(engine, before, id)?.current, healthOf(engine, after, id)?.current]
    return [
      ...(isMember(was) !== isMember(is) || (isMember(is) && was?.presence !== is.presence) ? [{ key: `party:${id}`, title: [`${name} ${PRESENCE[is.presence][0]}`, `${name} ${PRESENCE[is.presence][1]}`] as [string, string], target }] : []),
      ...(from !== undefined && to !== undefined && from !== to ? [{ key: `party:${id}:health`, title: [`${name}: hälsa`, `${name}: health`] as [string, string], from, to, target }] : []),
      ...is.agreements.filter((a) => a.status !== was?.agreements.find((x) => x.id === a.id)?.status && a.status !== 'declined').map((a) => ({
        key: `agreement:${a.id}`, text: a.text, target,
        title: ({ proposed: [`${name}: villkor`, `${name}: condition`], active: [`Överenskommelse med ${name}`, `Agreement with ${name}`], kept: ['Överenskommelse hållen', 'Agreement kept'], broken: ['Överenskommelse bruten', 'Agreement broken'], declined: ['', ''] } as Record<string, [string, string]>)[a.status],
      })),
    ]
  })
}

/**
 * Loads, decides and saves as one. If another tab was faster it is decided
 * again from what is true now. If the same events are already saved, those are
 * returned and nothing happens.
 */
async function change(campaign: Campaign, turn: Turn, prefix: string, later: boolean, work: (data: PartyData, ctx: Context, engine: PartyEngine, npcs: Npc[]) => Applied): Promise<Changed | null> {
  for (let tries = 0; ; tries++) {
    const [row, game, npcs] = await Promise.all([loadParty(campaign), systemOf(campaign) === 'dnd' ? null : loadGame(campaign), npcsOf(campaign.id)])
    const rules = rulesOf(campaign, row)
    if (!rules || (systemOf(campaign) !== 'dnd' && !game)) return null
    const engine = ENGINES[rules]
    const ctx = await contextOf(campaign, game)
    const before = follow(row?.data ?? BLANK, npcs)
    const applied = work(before, ctx, engine, npcs)

    const at: When = { day: campaign.world_day ?? 1, hour: campaign.world_hour ?? 8, sessionId: turn.sessionId }
    const died = Object.keys(applied.data.profiles).filter((id) => engine.dead(applied.data.profiles[id].profile) && applied.data.members[id] && applied.data.members[id].presence !== 'dead')
    const members = died.reduce<Members>((all, id) => (openPeriod(all[id]) ? passAway(all, id, at) : { ...all, [id]: { ...all[id], presence: 'dead', task: null } }), applied.data.members)
    const events: PublicEvent[] = applied.events.map((e, i) => ({
      id: `${prefix}${i}`, turnId: turn.turnId, sessionId: turn.sessionId, actorId: e.actor, targetId: e.target, kind: e.kind, title: e.title, facts: e.facts, success: e.success, day: at.day, hour: at.hour,
    }))
    const data: PartyData = { ...applied.data, members, untold: later ? [...applied.data.untold, ...events].slice(-12) : applied.data.untold }
    const changes = partyChanges(engine, before, data, npcs)
    const next: PartyRow = { campaign_id: campaign.id, system_id: systemOf(campaign), ruleset_version: editionOf(campaign), rules, profile_version: PROFILE_VERSION, version: (row?.version ?? 0) + 1, data }
    const same = events.length === 0 && !applied.game && applied.playerHp === null && applied.items.length === 0 && JSON.stringify(data) === JSON.stringify(row?.data ?? BLANK)
    if (same) return { row: row ?? { ...next, version: 0 }, game, events, changes: [], applied, already: false, npcs, ctx }

    const { error } = await supabaseAdmin.rpc('save_party_turn', {
      p_campaign_id: campaign.id,
      p_party: { system_id: next.system_id, ruleset_version: next.ruleset_version, rules, profile_version: PROFILE_VERSION, version: row?.version ?? 0, data },
      p_events: events.map((e, i) => ({
        id: e.id, turn_id: e.turnId, session_id: e.sessionId, actor_id: e.actorId, target_id: e.targetId, kind: e.kind, world_day: e.day, world_hour: e.hour, location_id: campaign.current_location_id ?? null, public: e,
        // What changed is kept with the first event, for a reply that is written on a second attempt.
        secret: { ...applied.events[i].secret, ...(i === 0 && { changes }) },
      })),
      p_game: applied.game && game ? { version: game.version, data: applied.game.data, pending: applied.game.pending ?? null, log: applied.game.log } : null,
      p_player_hp: applied.playerHp, p_items: applied.items,
    })
    if (!error) {
      if (died.length) await supabaseAdmin.from('npcs').update({ is_alive: false }).eq('campaign_id', campaign.id).in('id', died)
      return { row: next, game: applied.game && game ? { ...game, ...applied.game, version: game.version + 1 } : game, events, changes, applied, already: false, npcs, ctx }
    }
    if (error.code === '23505' && row) return { row, game, events: [], changes: [], applied: unchanged(row.data), already: true, npcs, ctx }
    if (MISSING.has(error.code)) throw new MissingTable(error.message)
    if (error.code !== 'PT409' && error.code !== '23505') throw new Error(error.message)
    if (tries >= 4) throw new StaleParty()
  }
}

interface EventRow { id: string; public: PublicEvent; secret: { changes?: Change[] } | null }
async function eventsOf(campaignId: string, turnId: string, prefix: string): Promise<{ events: PublicEvent[]; changes: Change[] }> {
  const { data } = await supabaseAdmin.from('party_events').select('*').eq('campaign_id', campaignId).eq('turn_id', turnId)
  const rows = ((data ?? []) as EventRow[]).filter((e) => e.id.startsWith(prefix)).sort((a, b) => Number(a.id.slice(prefix.length)) - Number(b.id.slice(prefix.length)))
  return { events: rows.map((r) => r.public), changes: rows.flatMap((r) => r.secret?.changes ?? []) }
}

const anyone = (row: PartyRow | null) => !!row && Object.values(row.data.members).some(isMember)

/** Time and attacks that wait. Returns the game as it is now, or null when there is no group. */
export async function settleParty(campaign: Campaign, sessionId: string | null = null): Promise<{ row: PartyRow; game: GameRow | null; changes: Change[] } | null> {
  try {
    if (!anyone(await loadParty(campaign))) return null
    return await change(campaign, { sessionId, turnId: null }, `settle:${crypto.randomUUID()}:`, true, (data, ctx, engine) => engine.settle(data, ctx))
  } catch (err) {
    // The game itself never stops because of the group.
    if (!(err instanceof MissingTable) && !(err instanceof WrongRules)) console.error('Could not settle the group:', err instanceof Error ? err.message : 'unknown')
    return null
  }
}

// ── Before the story: what the companions do ───────────────
export interface PartyTurn {
  /** For the model that tells the story. */
  block: string
  events: PublicEvent[]
  changes: Change[]
  game: GameRow | null
  damage: Applied['damage']; healing: Applied['healing']
  told: string[]
}
export interface TurnInput extends Turn { campaign: Campaign; game: ServerGame; message: string; provider: AiProvider; language: StoryLanguage; context: CallContext }

const ASKS = /sällskap|slå följe|(?:följ|kom|gå|res)a?r? med|come with|join (?:me|us)|travel with|company|övertala|övertyga|persuade|convince/i
const ref = (id: string) => id.slice(0, 8)

function find<T extends { id: string }>(value: unknown, people: T[]): T | null {
  const text = words(value, 40).replace(/^npc:/, '')
  const found = text.length >= 8 ? people.filter((p) => p.id.startsWith(text)) : []
  return found.length === 1 ? found[0] : null
}

function membersBlock(row: PartyRow, engine: PartyEngine, ctx: Context, npcs: Npc[], places: { id: string; name: string }[], logs: NpcInteractionLog[]): string {
  const { members, profiles } = row.data
  const lines = Object.values(members).flatMap((m) => {
    const npc = npcs.find((n) => n.id === m.npcId)
    const now = m.presence === 'dead' ? null : openPeriod(m)
    const here: boolean = isHere(m)
    if (!npc || (!now && !m.agreements.some((a) => a.status === 'proposed'))) return []
    const place = places.find((p) => p.id === m.placeId)?.name
    const head = `- ${npc.name} [npc:${ref(npc.id)}] ${now ? `${now.role}${now.until ? ` until: ${now.until}` : ''}` : 'does not travel with the player'}, ${here ? 'here' : now ? `NOT here (${m.presence}${place ? `, ${place}` : ''})` : 'has been asked'}`
    return [
      head, now && profiles[npc.id] && `  ${engine.describe(row.data, ctx, npc.id)}`, m.task && `  now: ${m.task}`,
      ...m.agreements.filter((a) => a.status === 'proposed' || a.status === 'active').map((a) => `  ${a.status === 'active' ? 'agreed' : `condition from ${a.by === 'npc' ? npc.name : 'the player'}, not agreed yet`} [id ${a.id}]: ${a.text}`),
      ...(here ? logs.filter((l) => l.npc_id === npc.id).slice(0, 3).map((l) => `  remembers: ${l.summary}`) : []),
    ].filter(Boolean)
  })
  return lines.join('\n')
}
const linesOf = (events: PublicEvent[], language: StoryLanguage) => {
  const pick = (t: [string, string]) => t[language === 'sv' ? 0 : 1]
  return events.flatMap((e) => [`${pick(e.title)}${e.success == null ? '' : e.success ? ': it works' : ': it does not work'}`, ...e.facts.map((f) => `- ${pick(f.text)}`)])
}

async function lastTalk(sessionId: string | null, count: number): Promise<string> {
  if (!sessionId) return ''
  const { memory, messages } = await loadSessionTalk(sessionId)
  return [memory.text, ...messages.slice(-count).map((m) => `${m.role === 'user' ? 'PLAYER' : 'GM'}: ${m.content.slice(0, 3000)}`)].filter(Boolean).join('\n\n')
}

/** Gives someone numbers once. Saved numbers, such as those of a sidekick, are used as they are. */
export async function ensureProfile(input: Omit<TurnInput, 'message' | 'language'>, npcId: string): Promise<void> {
  const { campaign } = input
  const row = await loadParty(campaign)
  const rules = rulesOf(campaign, row)
  const npc = (await npcsOf(campaign.id)).find((n) => n.id === npcId)
  if (!rules || !npc || row?.data.profiles[npcId]) return
  const engine = ENGINES[rules]
  const ctx = await contextOf(campaign, rules === 'dnd-2024' ? null : await loadGame(campaign))
  const [logs, talk, { data: sidekicks }] = await Promise.all([
    loadNpcMemories(campaign.id), lastTalk(input.sessionId, 6), rules === 'dnd-2024' ? supabaseAdmin.from('sidekicks').select('*').eq('campaign_id', campaign.id) : { data: [] },
  ])
  const own = ((sidekicks ?? []) as Raw[]).find((s) => s.npc_id === npcId)
  const { text } = await askModel({
    task: 'party', provider: input.provider, context: input.context, maxOutput: TASK_OUTPUT.party,
    system: [{ text: profileInstructions(engine.profileGuide(ctx), input.game.info.name) }],
    messages: [{ role: 'user', text: [
      `[PERSON]\nName: ${npc.name}`, npc.race && `Kind: ${npc.race}`, npc.occupation && `Occupation: ${npc.occupation}`, npc.description && `Description: ${npc.description}`, npc.backstory && `Background: ${npc.backstory}`,
      ...logs.filter((l) => l.npc_id === npcId).slice(0, 5).map((l) => `Remembers: ${l.summary}`), campaign.dm_notes && `[DM NOTES]\n${campaign.dm_notes}`,
      own && `[SAVED NUMBERS: use them]\n${JSON.stringify({ base: own.base_creature, stats: own.stats, hp: own.current_hp, maxHp: own.max_hp, ac: own.ac, speed: own.speed, features: own.features })}`, talk && `[LATEST SCENE]\n${talk}`,
    ].filter(Boolean).join('\n') }],
  })
  const raw = jsonIn(text)
  if (!raw) throw new Error('The profile could not be read')
  const known = own ? { ...raw, source: own.base_creature ?? 'Sidekick', abilities: own.stats, hp: own.current_hp, maxHp: own.max_hp, ac: own.ac, speed: own.speed } : raw
  await change(campaign, { sessionId: input.sessionId, turnId: null }, `profile:${npcId}:`, false, (data, now, e) => (data.profiles[npcId] ? unchanged(data) : unchanged({
    ...data, profiles: { ...data.profiles, [npcId]: { version: PROFILE_VERSION, source: words(known.source, 80) || 'game master', profile: e.profile(known, npc, now) } },
  })))
}

function readPlan(raw: Raw | null, engine: PartyEngine, row: PartyRow, npcs: Npc[]): { round: boolean; acts: Act[]; refused: string[] } {
  const refused: string[] = []
  // A plan for other rules is thrown away whole, before any die is rolled.
  if (!raw || (raw.rules !== undefined && raw.rules !== engine.rules)) return { round: false, acts: [], refused }
  const here = npcs.filter((n) => isHere(row.data.members[n.id]) && row.data.profiles[n.id])
  const acts = list(raw.acts, 8).flatMap((v): Act[] => {
    const a = object(v)
    const what = words(a?.do, 20)
    if (!a || !engine.acts.includes(what)) return []
    const id = (value: unknown, people: Npc[]): string | null => {
      const text = words(value, 100)
      const npc = find(value, npcs)
      if (npc) {
        if (people.some((p) => p.id === npc.id)) return npc.id
        refused.push(`${npc.name} is not here.`)
        return null
      }
      return text
    }
    const who = id(a.who, here)
    const target = id(a.target, what === 'influence' ? npcs.filter((n) => n.is_alive !== false) : here)
    return who && target !== null ? [{ who, do: what, target, raw: a }] : []
  })
  return { round: raw.round === true, acts, refused }
}

/** Decides what companions do before the story is written. Null when nobody is concerned. */
export async function partyTurn(input: TurnInput): Promise<PartyTurn | null> {
  const { campaign, language } = input
  let row: PartyRow | null
  try { row = await loadParty(campaign) } catch (err) {
    if (err instanceof MissingTable || err instanceof WrongRules) return null
    throw err
  }
  const rules = rulesOf(campaign, row)
  if (!rules) return null
  const asks = rules === 'dnd-2024' && ASKS.test(input.message)
  if (!asks && !Object.values(row?.data.members ?? {}).some((m) => m.agreements.some((a) => a.status === 'proposed') || isMember(m))) return null
  const engine = ENGINES[rules]
  const turnId = input.turnId ?? crypto.randomUUID()
  const prefix = `${turnId}:p`

  let events: PublicEvent[] = []
  let refused: string[] = []
  let damage: Applied['damage'] = []
  let healing: Applied['healing'] = []
  const earlier = await eventsOf(campaign.id, turnId, prefix)
  let { changes } = earlier
  if (earlier.events.length > 0) ({ events } = earlier)
  else {
    const settled = await settleParty(campaign, input.sessionId)
    changes = [...settled?.changes ?? []]
    row = settled?.row ?? row
    for (const m of Object.values(row?.data.members ?? {})) if (isHere(m) && !row!.data.profiles[m.npcId]) {
      await ensureProfile(input, m.npcId).catch((err) => console.error('Could not make a profile:', err instanceof Error ? err.message : 'unknown'))
      row = await loadParty(campaign)
    }
  }
  const npcs = await npcsOf(campaign.id)
  const ctx = await contextOf(campaign, rules === 'dnd-2024' ? null : await loadGame(campaign))
  const [{ data: places }, logs] = await Promise.all([supabaseAdmin.from('world_locations').select('*').eq('campaign_id', campaign.id), loadNpcMemories(campaign.id)])
  const current: PartyRow = row ?? { campaign_id: campaign.id, system_id: systemOf(campaign), ruleset_version: editionOf(campaign), rules, profile_version: PROFILE_VERSION, version: 0, data: BLANK }
  const active = Object.values(current.data.members).some((m) => isHere(m) && current.data.profiles[m.npcId])

  if (earlier.events.length === 0 && (active || asks) && !engine.waits(ctx)) {
    try {
      const others = asks ? npcs.filter((n) => !n.merged_into && n.is_alive !== false && !isMember(current.data.members[n.id]) && (!n.location_id || !campaign.current_location_id || sameScene(n.location_id, campaign.current_location_id, places ?? []))) : []
      const { text } = await askModel({
        task: 'party', provider: input.provider, context: input.context, maxOutput: TASK_OUTPUT.party,
        system: [{ text: planInstructions(engine, input.game.info.name), cache: true }],
        messages: [{ role: 'user', text: [
          `[COMPANIONS]\n${membersBlock(current, engine, ctx, npcs, places ?? [], logs) || '(nobody)'}`,
          others.length > 0 && `[OTHERS HERE]\n${others.slice(0, 10).map((n) => `- ${n.name} [npc:${ref(n.id)}] (${n.disposition})${logs.filter((l) => l.npc_id === n.id).slice(0, 2).map((l) => `\n  remembers: ${l.summary}`).join('')}`).join('\n')}`,
          `[SITUATION]\n${engine.scene(current.data, ctx)}`, `[LATEST SCENE]\n${(await lastTalk(input.sessionId, 4)) || '(the beginning)'}`, `[THE PLAYER NOW]\n${input.message}`,
        ].filter(Boolean).join('\n\n') }],
      })
      const plan = readPlan(jsonIn(text), engine, current, npcs)
      refused = plan.refused
      if (plan.acts.length > 0 || plan.round) {
        const done = await change(campaign, { sessionId: input.sessionId, turnId }, prefix, false, (data, now, e) => e.run(data, now, plan))
        if (done?.already) ({ events, changes } = await eventsOf(campaign.id, turnId, prefix))
        else if (done) {
          ({ events } = done)
          changes = [...changes, ...done.changes]
          refused = [...refused, ...done.applied.refused]
          ;({ damage, healing } = done.applied)
          row = done.row
        }
      }
    } catch (err) {
      // Without a plan the companions wait. The story goes on.
      console.error('Could not plan for companions:', err instanceof Error ? err.message : 'unknown')
    }
  }

  const now = await loadParty(campaign) ?? current
  const game = rules === 'dnd-2024' ? null : await loadGame(campaign)
  const untold = now.data.untold
  const all = [...untold, ...events]
  const described = membersBlock(now, engine, { ...ctx, game }, npcs, places ?? [], logs)
  const situation = rules === 'dnd-2024' ? engine.scene(now.data, ctx) : ''
  return {
    events: all, changes, game, damage, healing, told: untold.map((e) => e.id),
    block: [
      described && `[COMPANIONS: final, calculated by the app]\n${described}\n[END COMPANIONS]`,
      situation && active && `[COMPANIONS: the fight and help, as the app has it]\n${situation}\n[END]`,
      (all.length > 0 || refused.length > 0) && ['[COMPANIONS THIS TURN: already decided, tell it as it is]', ...linesOf(all, language), ...refused.map((r) => `Not possible: ${r}`), '[END COMPANIONS THIS TURN]'].join('\n'),
      active && all.length === 0 && refused.length === 0 && '[COMPANIONS THIS TURN]\nNobody did anything that needed the rules.\n[END COMPANIONS THIS TURN]',
    ].filter(Boolean).join('\n\n'),
  }
}

export const asMechanics = (events: PublicEvent[]): LogEntry[] => events.map((e) => ({ id: e.id, title: e.title, facts: e.facts, narrate: true, told: true }))

// ── After the story: who came, who left ────────────────────
function membership(data: PartyData, updates: unknown, npcs: Npc[], places: WorldLocation[], at: When, here: string | null, engine: PartyEngine): { data: PartyData; events: Applied['events']; notes: RuleError[] } {
  let { members, profiles } = data
  const events: Applied['events'] = []
  const notes: RuleError[] = []
  const event = (kind: string, npc: Npc, sv: string, en: string, more?: string) => events.push({ kind, actor: npc.id, target: null, title: [sv, en], facts: more ? [{ text: [more, more], page: null }] : [], success: null })
  // The player must have had the chance to answer.
  const asked = new Set(Object.values(members).flatMap((m) => m.agreements.filter((a) => a.status === 'proposed').map((a) => a.id)))
  for (const v of list(updates, 8)) {
    const u = object(v)
    const npc = u && find(u.npcId, npcs)
    if (!u || !npc) continue
    const who = resolveMerged(npc, npcs)
    const { id, name } = who
    const reason = words(u.reason, 200)
    const place = places.find((p) => p.name.toLowerCase() === words(u.place, 200).toLowerCase())?.id ?? null
    try {
      switch (u.change) {
        case 'join': {
          if (who.is_alive === false) throw new RuleError(`${name} är död.`, `${name} is dead.`)
          if (who.location_id && here && !sameScene(who.location_id, here, places) && !isMember(members[id])) throw new RuleError(`${name} är på en annan plats.`, `${name} is somewhere else.`)
          if (members[id]?.agreements.some((a) => a.status === 'proposed')) throw new RuleError(`${name} väntar på svar om ett villkor.`, `${name} is waiting for an answer about a condition.`)
          const next = join(members, { npcId: id, role: oneOf(u.role, ROLES, 'companion'), until: words(u.until, 200), placeId: here, at })
          if (next !== members) event('join', who, `${name} slår följe med dig`, `${name} joins you`, openPeriod(next[id])?.until ?? undefined)
          members = next
          break
        }
        case 'wait': members = wait(members, id, place ?? here); event('wait', who, `${name} väntar`, `${name} waits`, places.find((p) => p.id === (place ?? here))?.name); break
        case 'separate': members = separate(members, id, place ?? here); event('separate', who, `${name} skiljs från dig`, `${name} is separated from you`); break
        case 'reunite': {
          const next = reunite(members, id, here, (p) => !!here && sameScene(p, here, places))
          if (next !== members) event('reunite', who, `${name} är med dig igen`, `${name} is with you again`)
          members = next
          break
        }
        case 'leave': members = part(members, id, at, reason || 'parted'); event('leave', who, `${name} går sin egen väg`, `${name} goes their own way`, reason); break
        case 'task': members = setTask(members, id, words(u.text, 160)); break
        case 'propose': if (words(u.text, 300)) members = propose(members, id, { id: crypto.randomUUID().slice(0, 8), text: words(u.text, 300), by: oneOf(u.by, ['npc', 'player'], 'npc'), at }); break
        case 'agree': case 'decline': case 'kept': case 'broken': {
          const agreement = members[id]?.agreements.find((a) => a.id === u.id)
          if (u.change === 'agree' && agreement?.by === 'npc' && !asked.has(agreement.id)) throw new RuleError('Svara på villkoret först.', 'Answer the condition first.')
          members = settle(members, id, words(u.id, 20), ({ agree: 'active', decline: 'declined', kept: 'kept', broken: 'broken' } as const)[u.change], at)
          if (agreement) event(`agreement-${u.change}`, who, ({ agree: `Du och ${name} är överens`, decline: 'Villkoret avböjs', kept: `Löftet till ${name} är hållet`, broken: `Löftet till ${name} är brutet` })[u.change], ({ agree: `You and ${name} agree`, decline: 'The condition is declined', kept: `The promise to ${name} is kept`, broken: `The promise to ${name} is broken` })[u.change], agreement.text)
          break
        }
        // Decisions the game master makes in the open, with a reason that is saved.
        case 'return':
          if (!reason || !profiles[id]) break
          profiles = { ...profiles, [id]: { ...profiles[id], profile: engine.revive(profiles[id].profile) } }
          members = revive(members, id, here, at)
          event('return', who, `${name} återvänder`, `${name} returns`, reason)
          break
        case 'zeroHp':
          if (!reason || engine.rules !== 'dnd-2024' || !profiles[id] || !['death', 'saves'].includes(String(u.value))) break
          profiles = { ...profiles, [id]: { ...profiles[id], profile: { ...profiles[id].profile as object, zeroHp: u.value } } }
          event('decision', who, `Spelledaren ändrar vad som händer ${name} vid 0 HP`, `The game master changes what happens to ${name} at 0 HP`, reason)
      }
    } catch (err) {
      if (!(err instanceof RuleError)) throw err
      notes.push(err)
    }
  }
  return { data: { ...data, members, profiles }, events, notes }
}

/** The companion's half of lifting each other. The number always comes from here, never from the model. */
export async function boostPartner(campaign: Campaign, turn: Turn, raw: Raw | null, game: GameRow | null): Promise<Change[]> {
  const boost = object(raw?.boost)
  if (!raw || !boost) return []
  delete boost.partner
  raw.boost = boost
  const state = object(game?.data)
  if (!game || object(game.pending)?.kind === 'roll' || state?.encounter || raw.encounter || raw.action || raw.check) return []
  try {
    const row = await loadParty(campaign)
    const npc = row && find(boost.npcId, await npcsOf(campaign.id))
    if (!npc || !isHere(row.data.members[npc.id]) || !row.data.profiles[npc.id]) return []
    let total: number | null = null
    const done = await change(campaign, turn, `${turn.turnId ?? crypto.randomUUID()}:b`, true, (data, ctx, engine) => {
      const out = engine.boost?.(data, ctx, npc.id, boost.lift === true ? 'climbs' : 'lifts')
      if (!out) return unchanged(data)
      ;({ total } = out)
      return out
    })
    if (done && !done.already && total !== null) Object.assign(boost, { partner: total, ally: true })
    return done?.changes ?? []
  } catch (err) {
    if (err instanceof RuleError || err instanceof MissingTable || err instanceof WrongRules) return []
    throw err
  }
}

export async function partyAfterReply(campaign: Campaign, turn: Turn, raw: Raw | null, told: string[]): Promise<{ row: PartyRow; changes: Change[]; notes: RuleError[]; events: PublicEvent[]; needProfile: string[] } | null> {
  let row: PartyRow | null
  try { row = await loadParty(campaign) } catch (err) {
    if (err instanceof MissingTable || err instanceof WrongRules) return null
    throw err
  }
  if (!Array.isArray(raw?.party) && !row) return null
  const { data } = await supabaseAdmin.from('world_locations').select('*').eq('campaign_id', campaign.id)
  const places = ((data ?? []) as WorldLocation[]).filter((p) => p.discovered)
  const here = campaign.current_location_id ?? null
  let notes: RuleError[] = []
  const done = await change(campaign, turn, `${turn.turnId ?? crypto.randomUUID()}:r`, false, (data, ctx, engine, npcs) => {
    const at: When = { day: campaign.world_day ?? 1, hour: campaign.world_hour ?? 8, sessionId: turn.sessionId }
    const out = membership({ ...data, untold: data.untold.filter((e) => !told.includes(e.id)) }, raw?.party, npcs, places, at, here, engine)
    ;({ notes } = out)
    // Those at the player's side go where the player goes.
    const members = Object.fromEntries(Object.entries(out.data.members).map(([id, m]) => [id, isHere(m) && here ? { ...m, placeId: here } : m]))
    const next = engine.reported({ ...out.data, members }, ctx, raw ?? {})
    return { ...next, events: [...out.events, ...next.events] }
  })
  if (!done) return null
  for (const m of Object.values(done.row.data.members)) {
    const npc = done.npcs.find((n) => n.id === m.npcId)
    if (npc && isMember(m) && m.presence !== 'separated' && m.placeId && npc.location_id !== m.placeId) await supabaseAdmin.from('npcs').update({ location_id: m.placeId }).eq('id', npc.id)
    if (npc && m.presence === 'here' && npc.is_alive === false && done.events.some((e) => e.kind === 'return' && e.actorId === npc.id)) await supabaseAdmin.from('npcs').update({ is_alive: true }).eq('id', npc.id)
  }
  return {
    row: done.row, changes: done.changes, notes, events: done.events,
    needProfile: Object.values(done.row.data.members).filter((m) => isHere(m) && !done.row.data.profiles[m.npcId]).map((m) => m.npcId),
  }
}

/** Initiative the storyteller left out is rolled here, so the page and the server agree. */
export function completeFight(raw: Raw | null, sheet: Raw | null): void {
  const start = object(raw?.combatStart)
  if (!start || typeof start.playerInitiative === 'number') return
  const dex = Number(object(sheet?.stats)?.DEX ?? 10)
  start.playerInitiative = randomDie(20) + Math.floor(((Number.isFinite(dex) ? dex : 10) - 10) / 2)
}
export const companionIds = async (campaign: Campaign): Promise<string[]> => {
  try { return Object.keys((await loadParty(campaign))?.data.members ?? {}) } catch { return [] }
}

// ── What the player sees ───────────────────────────────────
export async function partyView(campaign: Campaign): Promise<PartyView> {
  const row = await loadParty(campaign)
  const rules = rulesOf(campaign, row)
  const [npcs, game, { data: latest }] = await Promise.all([
    npcsOf(campaign.id), systemOf(campaign) === 'last-standing' ? loadGame(campaign) : null,
    supabaseAdmin.from('party_events').select('*').eq('campaign_id', campaign.id).order('created_at', { ascending: false }).limit(5),
  ])
  const data = follow(row?.data ?? BLANK, npcs)
  const ctx = await contextOf(campaign, game)
  // Without chosen rules the group can still be read, in the only way it was ever saved.
  const engine = row ? ENGINES[row.rules] : rules ? ENGINES[rules] : null
  const members = Object.values(data.members).flatMap((m): MemberView[] => {
    if (!npcs.some((n) => n.id === m.npcId)) return []
    const period = openPeriod(m) ?? m.periods.at(-1)
    const profile = data.profiles[m.npcId]?.profile
    const met = m.periods.length > 0
    return [{
      npcId: m.npcId, presence: m.presence, placeId: m.placeId, task: m.task, role: period?.role ?? null, until: period?.until ?? null, since: period?.start ?? null, agreements: m.agreements,
      card: met && profile && engine ? engine.card(profile, data, m.npcId) : null, needsCare: !!(isMember(m) && profile && engine?.needsCare(profile)),
    }]
  })
  return {
    rules, choices: choicesFor(campaign), version: row?.version ?? 0, members, events: ((latest ?? []) as EventRow[]).map((e) => e.public),
    player: engine && (systemOf(campaign) === 'dnd' || game) ? engine.player(ctx, data) : { name: campaign.character_name ?? '', health: null, ac: null },
    initiative: engine?.initiative(data) ?? null,
  }
}

export async function partyHistory(campaignId: string, npcId: string | null): Promise<PublicEvent[]> {
  const { data, error } = await supabaseAdmin.from('party_events').select('*').eq('campaign_id', campaignId).order('created_at', { ascending: false }).limit(200)
  if (error) throw MISSING.has(error.code) ? new MissingTable(error.message) : new Error(error.message)
  return ((data ?? []) as EventRow[]).map((e) => e.public).filter((e) => !npcId || e.actorId === npcId || e.targetId === npcId)
}

/** For an edition the app does not know: which rules companions follow. The campaign itself stays as it is. */
export async function chooseRules(campaign: Campaign, rules: PartyRules): Promise<void> {
  if (!choicesFor(campaign).includes(rules)) throw new WrongRules()
  const row = await loadParty(campaign)
  if (rulesOf(campaign, row)) return
  const { error } = await supabaseAdmin.rpc('save_party_turn', {
    p_campaign_id: campaign.id, p_party: { system_id: systemOf(campaign), ruleset_version: editionOf(campaign), rules, profile_version: PROFILE_VERSION, version: row?.version ?? 0, data: row?.data ?? BLANK },
  })
  if (error) throw MISSING.has(error.code) ? new MissingTable(error.message) : new Error(error.message)
}
