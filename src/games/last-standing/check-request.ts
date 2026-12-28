// A check the player asks for. The line is saved and sent just as it is shown,
// so asking again after a broken connection sends the same request. The prompt
// in server/prompts/gm-last-standing.ts tells the game master how to read it.
import type { Bilingual } from '../types'
import { SKILL_NAMES, type SkillId } from './data'
import type { GameView } from './view'

export function checkRequest(skill: SkillId, what: string): Bilingual {
  const line = (name: string) => (what.trim() ? `🎲 ${name}: ${what.trim()}` : `🎲 ${name}`)
  return [line(SKILL_NAMES[skill][0]), line(SKILL_NAMES[skill][1])]
}

/** Not while something else has to be settled first, nor in an open fight, which has its own rolls. */
export const canRequestCheck = ({ survivor, pending, untold }: Pick<GameView, 'survivor' | 'pending' | 'untold'>): boolean =>
  !survivor.dead && !untold && pending?.kind !== 'roll' && survivor.encounter?.awareness !== 'detected'
