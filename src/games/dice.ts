// What a finished roll looks like to the player. Made where the dice are
// rolled, so nothing about it has to be guessed when it is shown.
// Shared by client and server: use relative imports only.
import type { Bilingual } from './types'

export interface Die {
  sides: number
  value: number
  /** False for the die that lost to the other one of a pair. */
  counts: boolean
  /** Rolled before, and compared with the new one. It is not thrown again. */
  earlier?: boolean
}
export interface Throw {
  title: Bilingual
  dice: Die[]
  bonus: { label: Bilingual; value: number }[]
  /** Null when the dice answer different questions and have no sum. */
  total: number | null
  /** How the total was reached, when it is more than the dice and the bonuses added up. */
  math?: string
  success: boolean | null
  crit: 'success' | 'failure' | null
  /** Rolled by the app on its own, not because the player pressed a button. Shown more briefly. */
  auto?: boolean
}

export const DICE = [4, 6, 8, 10, 12, 20]
/** Some tables have a number of rows that no die has. Those are not shown as a die. */
export const isDie = (sides: number) => DICE.includes(sides)

/** Dice the app rolls on the way, such as a table. Undefined when there is no such die. */
export function sideRoll(title: Bilingual, rolled: [sides: number, value: number][]): Throw[] | undefined {
  if (!rolled.every(([sides]) => isDie(sides))) return undefined
  return [{ title, dice: rolled.map(([sides, value]) => ({ sides, value, counts: true })), bonus: [], total: rolled.length === 1 ? rolled[0][1] : null, success: null, crit: null, auto: true }]
}
