// What companions have in common in every game: who they are to the group,
// what was agreed and where they are. Their numbers belong to each game.
// Shared by client and server: use relative imports only.
import type { Throw } from '../dice'
import type { Bilingual } from '../types'

/** Which rules a companion's numbers follow. Saved with every event. */
export type PartyRules = 'dnd-2024' | 'last-standing-d10'
export const PROFILE_VERSION = 1

export const ROLES = ['companion', 'ally', 'escort'] as const
export type Role = (typeof ROLES)[number]
export type Presence = 'here' | 'waiting' | 'separated' | 'left' | 'dead'

/** A moment in the story. */
export interface When { day: number; hour: number; sessionId: string | null }
export interface Period {
  role: Role
  start: When
  /** When a temporary ally goes their own way. */
  until: string | null
  end?: When
  endReason?: string
}
export interface Agreement {
  id: string
  text: string
  /** Proposed until both have said yes. Then it is a promise that can be kept or broken. */
  status: 'proposed' | 'active' | 'kept' | 'broken' | 'declined'
  by: 'npc' | 'player'
  made: When
  settled?: When
}
export interface Member {
  npcId: string
  presence: Presence
  /** The place they wait at, or where they were last known to be. */
  placeId: string | null
  /** What they are doing right now, as the player can see it. */
  task: string | null
  /** One per time they have travelled together. The last may still be open. */
  periods: Period[]
  agreements: Agreement[]
}

export interface PartyFact { text: Bilingual; page: number | null; calc?: string; throws?: Throw[] }

/** What is saved about one thing that happened, as the player may see it. */
export interface PublicEvent {
  id: string
  turnId: string | null
  sessionId: string | null
  actorId: string | null
  targetId: string | null
  kind: string
  title: Bilingual
  facts: PartyFact[]
  success: boolean | null
  day: number
  hour: number
}

export interface SkillLine { id: string; name: Bilingual; value: string }
export interface Meter { current: number; max: number }

/** A companion's numbers in Last Standing. */
export interface SurvivorCard {
  rules: 'last-standing-d10'
  health: Meter
  down: boolean
  classId: string
  skills: SkillLine[]
  wounds: Bilingual[]
  /** Only once it is known. */
  infection: Bilingual | null
  weapons: { name: string; loaded: number | null; capacity: number | null; ammo: string | null; reserve: number | null; inHand: boolean }[]
  items: { key: string; name: Bilingual; count: number }[]
  packLines: number
}
/** A companion's numbers in D&D 2024. */
export interface AdventurerCard {
  rules: 'dnd-2024'
  /** Null when the player does not know the numbers. */
  health: Meter | null
  look: Bilingual | null
  tempHp: number
  ac: number | null
  speed: number | null
  initiative: number | null
  conditions: string[]
  concentration: string | null
  /** How it stands at 0 HP. */
  zero: null | { state: 'dying' | 'stable' | 'knocked-out'; successes: number; failures: number }
  zeroHp: 'death' | 'saves' | null
  abilities: { id: string; score: number; modifier: number }[]
  skills: SkillLine[]
  saves: SkillLine[]
  tools: string[]
  senses: string[]
  languages: string[]
  defenses: Bilingual[]
  attacks: { name: string; bonus: number; damage: string; range: string }[]
  spells: { name: string; detail: Bilingual }[]
  slots: { level: number; current: number; max: number }[]
  resources: { name: string; current: number; max: number }[]
  hitDice: { die: number; current: number; max: number } | null
  items: { name: string; count: number }[]
  /** The costs of this turn, only in a fight. */
  turn: { action: boolean; bonus: boolean; reaction: boolean; initiative: number | null } | null
}
export type Card = SurvivorCard | AdventurerCard

export interface MemberView extends Omit<Member, 'periods' | 'agreements'> {
  /** Null for someone who has only been asked, or has asked. */
  role: Role | null
  until: string | null
  since: When | null
  agreements: Agreement[]
  /** Null until the game master has given the person numbers. */
  card: Card | null
  needsCare: boolean
}
export interface PartyView {
  /** Null while nobody has chosen which rules an unknown edition should use. */
  rules: PartyRules | null
  choices: PartyRules[]
  version: number
  player: { name: string; health: Meter | null; ac: number | null }
  /** The order of a D&D fight, by person id, 'player' or enemy id. */
  initiative: Record<string, number> | null
  members: MemberView[]
  events: PublicEvent[]
}
