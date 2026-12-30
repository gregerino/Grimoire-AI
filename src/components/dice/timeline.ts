// When each part of a throw is shown, and where. Shared by the text and the
// dice, and free of three.js so that the page can start without it.
import type { Die, Throw } from '@/games/dice'

export type DiceSpeed = 'normal' | 'fast' | 'off'
export const DICE_SPEED_KEY = 'dice-animation'
export interface Times {
  /** The last die lies still. */
  land: number
  /** Bonuses and the sum. */
  sum: number
  /** How it went. */
  outcome: number
  /** Everything is told, and the rest of the page may show it too. */
  settle: number
  /** The layer begins to fade, and is gone. */
  fade: number
  end: number
}
/** One die with nothing to add and no known outcome: "You rolled 13". */
export const isPlain = (t: Pick<Throw, 'dice' | 'bonus' | 'success' | 'math' | 'total'>) => t.dice.length === 1 && t.bonus.length === 0 && t.success === null && !t.math && t.total === t.dice[0].value
/** Nothing is added up: one die, or a pair where one counts. */
export const isBare = (t: Pick<Throw, 'dice' | 'bonus' | 'math' | 'total'>) => t.dice.filter((d) => d.counts).length === 1 && t.bonus.length === 0 && !t.math && t.total !== null

const STAGGER = 55
export const staggerOf = (count: number) => (count > 1 ? Math.min(STAGGER, 330 / (count - 1)) : 0)
export function timesOf(t: Throw, speed: DiceSpeed, still: boolean): Times {
  if (still) return { land: 0, sum: 0, outcome: 0, settle: 0, fade: 1700, end: 1900 }
  const late = Math.round(staggerOf(t.dice.length) * (t.dice.length - 1))
  const plan = (land: number, rest: number, sum: number, stay: number, fade: number): Times => {
    const at = land + (speed === 'normal' ? late : 0)
    const adding = isPlain(t) || isBare(t) ? at : at + rest
    const outcome = t.success === null ? adding : Math.max(adding, at + rest) + sum
    const settle = Math.max(outcome, isPlain(t) ? at : at + rest)
    return { land: at, sum: adding, outcome, settle, fade: settle + stay, end: settle + stay + fade }
  }
  if (speed === 'fast') return plan(330, 60, 40, 170, 100)
  return t.auto ? plan(640, 120, 60, 420, 150) : plan(1050, 250, 170, 660, 200)
}

export interface Spot { x: number; y: number; size: number }
export interface Area { width: number; height: number }
export interface Layout { spots: Spot[]; /** How many dice there was no room for. */ hidden: number; x: number; top: number; bottom: number; width: number }

/** Text above and below the dice. */
const HEAD = 46
const FOOT = 84
/** Where the story column ends, so a throw can land just to the right of it. */
const STORY = 744

/** The free part of the page in, a place for each die out. */
export function layoutOf(dice: Die[], area: Area): Layout {
  const wide = area.width >= 640
  const count = dice.length
  const gap = wide ? 20 : 12
  // A pair has a word under the die that counts.
  const foot = FOOT + (dice.some((d) => !d.counts) ? 24 : 0)
  const room = Math.max(44, area.height - HEAD - foot)
  const across = area.width - (wide ? 80 : 32)
  const most = Math.min(room, wide ? 168 : 122, across)
  const least = wide ? 58 : 48
  let size = most
  let columns = 1
  let rows = count
  // The largest size where all of them fit, in as many rows as that takes.
  for (; size >= least; size -= 2) {
    columns = Math.max(1, Math.floor((across + gap) / (size + gap)))
    rows = Math.ceil(count / columns)
    // More dice are smaller, so that a handful never fills the page.
    if (rows * (size + gap) - gap <= room && size <= most * (count === 1 ? 1 : count === 2 ? 0.92 : count <= 4 ? 0.78 : 0.62)) break
  }
  if (size < least) {
    size = Math.min(least, most)
    columns = Math.max(1, Math.floor((across + gap) / (size + gap)))
    rows = Math.min(rows, Math.max(1, Math.floor((room + gap) / (size + gap))))
  }
  const shown = Math.min(count, columns * rows)
  const used = Math.min(columns, Math.ceil(shown / rows))
  const width = used * (size + gap) - gap
  const height = rows * (size + gap) - gap
  const beside = STORY + width / 2 + 16
  const x = wide && beside < area.width * 0.72 ? beside : area.width / 2
  const middle = Math.max(HEAD + height / 2, HEAD + (area.height - HEAD - foot) / 2)
  const spots = Array.from({ length: shown }, (_, i): Spot => {
    const row = Math.floor(i / used)
    const inRow = Math.min(used, shown - row * used)
    return { x: x + (i % used - (inRow - 1) / 2) * (size + gap), y: middle + (row - (rows - 1) / 2) * (size + gap), size }
  })
  return { spots, hidden: count - shown, x, top: middle - height / 2, bottom: middle + height / 2, width }
}

/** More dice than this are listed on a row of their own. */
export const MANY = 8
const minus = (n: number) => (n < 0 ? `−${-n}` : String(n))
/** "13 + 4 = 17". Only numbers the game has given. Null when there is nothing to add up. */
export function sumOf(t: Pick<Throw, 'dice' | 'bonus' | 'total' | 'math'>): string | null {
  if (t.total === null) return null
  if (t.math) return t.math
  const counted = t.dice.filter((d) => d.counts).map((d) => d.value)
  const parts = [...counted, ...t.bonus.map((b) => b.value)]
  if (parts.reduce((a, b) => a + b, 0) !== t.total || parts.length < 2) return null
  // A long row of dice is told as one number.
  if (counted.length > MANY && t.bonus.length === 0) return null
  const dice = counted.length > MANY ? [counted.reduce((a, b) => a + b, 0)] : counted
  return `${dice.join(' + ')}${t.bonus.map((b) => (b.value < 0 ? ` − ${-b.value}` : ` + ${b.value}`)).join('')} = ${minus(t.total)}`
}
