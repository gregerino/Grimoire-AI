// What each game's rules do for companions. The group itself, who is in it and
// what was agreed, is the same everywhere and lives in services/party.ts.
import type { Members } from '../../../src/games/party/membership'
import type { Card, PartyFact, PartyRules, PartyView, PublicEvent } from '../../../src/games/party/types'
import type { Bilingual } from '../../../src/games/types'
import type { Campaign, Npc } from '../../../src/types/database'
import type { Raw } from '../../lib/read'
import type { GameRow } from '../../services/game-state'

export interface PartyData {
  members: Members
  /** One per person, kept when they leave or die. */
  profiles: Record<string, { version: number; source: string; profile: unknown }>
  /** Only for the server. Never in a view, a prompt or a log. */
  secrets: Record<string, unknown>
  /** What this game remembers between turns: a fight, help given, refusals. */
  rules: Raw
  /** Happened outside a turn, and waits for the next story. */
  untold: PublicEvent[]
}
export interface Item { id: string; name: string; quantity: number }
export interface Context {
  campaign: Campaign
  game: GameRow | null
  /** The player's own D&D sheet. */
  sheet: Raw | null
  items: Item[]
  /** Story time in minutes. */
  now: number
  rng: (sides: number) => number
}
export interface Happening { kind: string; actor: string | null; target: string | null; title: Bilingual; facts: PartyFact[]; success: boolean | null; secret?: Record<string, unknown> }
export interface Applied {
  data: PartyData
  game: Pick<GameRow, 'data' | 'pending' | 'log'> | null
  playerHp: number | null
  items: ({ id: string; delta: number } | { name: string; delta: number })[]
  events: Happening[]
  /** What the rules said no to, for the storyteller. */
  refused: string[]
  /** For the player's combat tracker. */
  damage: { target: string; amount: number }[]
  healing: { target: string; amount: number }[]
}
/** One act the model proposes. `who` and `target` are already real ids. */
export interface Act { who: string; do: string; target: string; raw: Raw }

export interface PartyEngine {
  rules: PartyRules
  /** Does the player have to do something first? */
  waits(ctx: Context): boolean
  profile(raw: Raw, npc: Pick<Npc, 'name'>, ctx: Context): unknown
  /** What the model must answer to give someone numbers. */
  profileGuide(ctx: Context): string
  card(profile: unknown, data: PartyData, id: string): Card
  needsCare(profile: unknown): boolean
  dead(profile: unknown): boolean
  canAct(profile: unknown): boolean
  revive(profile: unknown): unknown
  player(ctx: Context, data: PartyData): PartyView['player']
  initiative(data: PartyData): PartyView['initiative']
  /** The acts of this game, for the model. Acts of another game do not exist. */
  acts: readonly string[]
  guide: string
  describe(data: PartyData, ctx: Context, id: string): string
  /** Enemies and other things a companion can act on. */
  scene(data: PartyData, ctx: Context): string
  run(data: PartyData, ctx: Context, plan: { round: boolean; acts: Act[] }): Applied
  /** Time, and attacks that wait for an answer. Safe to call often. */
  settle(data: PartyData, ctx: Context): Applied
  /** What the story reply reported: a fight that began, damage, a rest. */
  reported(data: PartyData, ctx: Context, report: Raw): Applied
  /** Lifting each other: the companion's roll, to be added to the player's. */
  boost?(data: PartyData, ctx: Context, id: string, partner: 'lifts' | 'climbs'): Applied & { total: number }
}
export const unchanged = (data: PartyData): Applied => ({ data, game: null, playerHp: null, items: [], events: [], refused: [], damage: [], healing: [] })
