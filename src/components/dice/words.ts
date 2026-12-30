// What a throw says in words, on the page and to a screen reader.
import type { Throw } from '@/games/dice'
import type { Bilingual } from '@/games/types'
import { isPlain, sumOf } from './timeline'

const list = (values: number[]) => values.join(', ')
/** The first thing to read: what the dice show. */
export function shownText(t: Throw): Bilingual {
  const values = t.dice.map((d) => d.value)
  if (t.auto) return values.length === 1 ? [`Slaget visar ${values[0]}`, `The roll shows ${values[0]}`] : [`Tärningarna visar ${list(values)}`, `The dice show ${list(values)}`]
  return [`Du slog ${list(values)}`, `You rolled ${list(values)}`]
}
export const countedOf = (t: Throw) => t.dice.filter((d) => d.counts).map((d) => d.value)
export const isPair = (t: Throw) => t.dice.some((d) => !d.counts)

export function outcomeText(t: Throw): Bilingual | null {
  if (t.success === null) return t.crit === 'success' ? ['Kritisk', 'Critical'] : null
  const how: Bilingual = t.success ? ['Lyckat', 'Success'] : ['Misslyckat', 'Failure']
  return t.crit ? [`${how[0]} (kritiskt)`, `${how[1]} (critical)`] : how
}
/** "13 + 4 = 17", or only the number the game gave when its parts are not known. */
export const resultText = (t: Throw) => sumOf(t) ?? (t.total !== null && !isPlain(t) ? String(t.total) : null)

/** Everything in one go, for a screen reader. */
export function spokenText(t: Throw): Bilingual {
  const say = (at: 0 | 1) => {
    const parts = [t.title[at], shownText(t)[at]]
    if (isPair(t)) parts.push(`${list(countedOf(t))} ${at ? 'counts' : 'räknas'}`)
    const result = resultText(t)
    if (result) parts.push(result)
    const outcome = outcomeText(t)
    if (outcome) parts.push(outcome[at])
    return `${parts.join('. ')}.`
  }
  return [say(0), say(1)]
}
