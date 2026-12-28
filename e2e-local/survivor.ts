import { BIO } from '../src/games/last-standing/data'
import { createSurvivor } from '../src/games/last-standing/state'
import { sevenSessions, USER, uuid, type Tables } from './setup'

export const LS = uuid(5)
export const DND = uuid(1)
export const lsPlay = `/campaign/${LS}/play`

const character = { journal: { name: 'Vera' }, tier: 'novice' as const, classId: 'smuggler', bio: Object.fromEntries(BIO.map((q) => [q.id, q.options[0].id])) }

/** One campaign in each game, the D&D one played last. */
export function bothGames(): Tables {
  const seed = sevenSessions()
  seed.campaigns.push({
    id: LS, user_id: USER, name: 'Efter tystnaden', character_name: 'Vera', character_class: 'Smuggler', system_id: 'last-standing', ruleset_version: 'core-1',
    schema_version: 1, game_settings: { rules: [], language: 'sv' }, created_at: new Date(Date.now() - 90 * 86_400_000).toISOString(),
  })
  seed.game_states = [{ campaign_id: LS, system_id: 'last-standing', ruleset_version: 'core-1', schema_version: 1, data: createSurvivor(character, []), pending: null, log: [], version: 1 }]
  return seed
}
