import { DND } from './dnd/info'
import { LAST_STANDING } from './last-standing/info'
import type { GameInfo } from './types'

/** Every installed game. See docs/utvecklarguide-nytt-spel.md to add one. */
export const GAMES: GameInfo[] = [DND, LAST_STANDING]

export class UnknownGameError extends Error {
  constructor(systemId: string, detail = '') {
    super(`Unknown game "${systemId}"${detail}`)
  }
}

interface GameRef { system_id?: string | null; ruleset_version?: string | null }

export function findGame(systemId: string): GameInfo | null {
  return GAMES.find((g) => g.id === systemId) ?? null
}

/**
 * The game a campaign belongs to. A campaign without a value was created
 * before games existed, when D&D was the only one. An unknown value is an
 * error and never becomes D&D.
 */
export function gameOf(campaign: GameRef): GameInfo {
  if (campaign.system_id == null) return DND
  const game = findGame(campaign.system_id)
  if (!game) throw new UnknownGameError(campaign.system_id)
  const version = campaign.ruleset_version
  if (version != null && !game.rulesets.some((r) => r.id === version)) throw new UnknownGameError(campaign.system_id, `, version "${version}"`)
  return game
}

/** For lists, where one unreadable campaign must not hide the others. */
export function gameOrNull(campaign: GameRef): GameInfo | null {
  try {
    return gameOf(campaign)
  } catch {
    return null
  }
}

export const hasFeature = (game: GameInfo | null, feature: GameInfo['features'][number]) => !!game?.features.includes(feature)
