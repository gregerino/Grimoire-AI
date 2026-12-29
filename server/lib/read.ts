// Reading what a model wrote. Everything is checked and cut to size here, and
// anything unexpected becomes the fallback.
export type Raw = Record<string, unknown>
export const object = (v: unknown): Raw | null => (v && typeof v === 'object' && !Array.isArray(v) ? v as Raw : null)
export const list = (v: unknown, max: number): unknown[] => (Array.isArray(v) ? v.slice(0, max) : [])
export const whole = (v: unknown, min: number, max: number, or: number) => (Number.isFinite(Number(v)) && v !== null && v !== '' ? Math.max(min, Math.min(max, Math.round(Number(v)))) : or)
export const oneOf = <T extends string>(v: unknown, options: readonly T[], or: T): T => (options.includes(v as T) ? v as T : or)
export const words = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '')
export const texts = (v: unknown, max: number, length = 60) => list(v, max).map((x) => words(x, length)).filter(Boolean)
/** "2d6 + 1d4", at most twenty dice. Null when it is anything else. */
export function diceText(v: unknown): string | null {
  const parts = words(v, 40).replace(/\s/g, '').toLowerCase().split('+').filter(Boolean)
  const counts = parts.map((p) => p.match(/^(\d{0,2})d(4|6|8|10|12|20)$/))
  if (parts.length === 0 || counts.some((m) => !m)) return null
  return counts.reduce((sum, m) => sum + Number(m![1] || 1), 0) <= 20 ? parts.join('+') : null
}
/** The first JSON object in a reply, with or without a code fence. */
export function jsonIn(text: string): Raw | null {
  const [from, to] = [text.indexOf('{'), text.lastIndexOf('}')]
  if (from < 0 || to < from) return null
  try { return object(JSON.parse(text.slice(from, to + 1))) } catch { return null }
}
