import { gameOf } from '../../src/games/registry'
import { dnd } from './dnd'
import { lastStanding } from './last-standing'
import type { ServerGame } from './types'

const MODULES: Record<string, ServerGame> = { [dnd.info.id]: dnd, [lastStanding.info.id]: lastStanding }

/** The rules a campaign is played with. Throws for a game that is not installed. */
export function gameModule(campaign: { system_id?: string | null; ruleset_version?: string | null }): ServerGame {
  return MODULES[gameOf(campaign).id]
}
export const installedModules = () => Object.values(MODULES)
