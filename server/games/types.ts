// What the server needs from a game: the words for the model, what the model
// may report, and how the player's saved state is read and changed.
import type { Campaign } from '../../src/types/database'
import type { Change } from '../../src/lib/journal'
import type { GameInfo } from '../../src/games/types'
import type { StoryLanguage } from '../prompts/shared'
import type { GameState } from '../services/world-state'
import type { GameRow } from '../services/game-state'

export interface ImageStyle { portrait: string; portraitStyle: string; place: string; placeStyle: string }

/** What changed in the saved state after a reply. */
export interface ReplyResult { row: Pick<GameRow, 'data' | 'pending' | 'log'>; notes: { text: [string, string]; page: number | null }[]; motif?: string }

/** For games whose rules are calculated by the app. */
export interface ServerEngine {
  create(input: unknown, rules: string[]): { data: unknown; name: string; role: string }
  /** The player's view. Must not contain anything hidden. */
  view(campaign: Campaign, row: GameRow): unknown
  act(campaign: Campaign, row: GameRow, id: string, action: unknown): ReplyResult['row']
  roll(campaign: Campaign, row: GameRow, id: string, input: Record<string, unknown>): ReplyResult['row']
  /** The character's name now, for lists. */
  characterName(row: Pick<GameRow, 'data'>): string
  leave(row: GameRow): ReplyResult['row']
  /** Blocks for the model: what is true now, and what was just decided. */
  state(campaign: Campaign, row: GameRow, language: StoryLanguage): string
  resolved(row: GameRow, language: StoryLanguage): string
  /** Facts behind the story the model is about to tell, saved with the message. */
  untold(row: GameRow): unknown[]
  /** What differs between two saved states, as the player may see it. */
  changes(before: Pick<GameRow, 'data'>, after: Pick<GameRow, 'data'>): Change[]
  /** Applies what the game master proposed and marks told results. */
  afterReply(campaign: Campaign, row: GameRow, proposal: Record<string, unknown> | null, told: string[], locationType?: string): ReplyResult
}

export interface ServerGame {
  info: GameInfo
  /** What the narrator is called in transcripts. */
  narrator: string
  /** For the diary: "a D&D adventurer". */
  hero: string
  images: ImageStyle
  instructions(language: StoryLanguage): string
  /** Facts about the campaign that seldom change. Part of the cached prompt. */
  campaign(campaign: Campaign, character: Record<string, unknown> | null): string
  /** Fields of the shared world state this game's model may write. */
  fields: (keyof GameState)[]
  /** Does the model track the oracle's chaos factor? */
  chaos: boolean
  excerptTitle: [open: string, close: string]
  engine: ServerEngine | null
}
