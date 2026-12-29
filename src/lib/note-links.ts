// Finds the people and places a note is about, in the browser only: a draft is
// never sent anywhere to be matched. Everything found is a suggestion.
import { namedIn } from './journal'
import { normalizeName, resolveMerged, shortName, type NpcIdentity } from './npc-match'

export type LinkKind = 'npc' | 'location'
export interface Linkable { kind: LinkKind; id: string; name: string }
interface Place { id: string; name: string }

export const linkables = (npcs: NpcIdentity[], places: Place[]): Linkable[] => [
  ...npcs.filter((n) => !n.merged_into).map((n) => ({ kind: 'npc' as const, id: n.id, name: n.name })),
  ...places.map((p) => ({ kind: 'location' as const, id: p.id, name: p.name })),
]

const unique = (list: Linkable[]) => [...new Map(list.map((x) => [x.id, x])).values()]

/** Everyone and everywhere whose name clearly stands in the text. Words such as "he" or "the man" match nobody. */
export function suggestLinks(text: string, npcs: NpcIdentity[], places: Place[]): Linkable[] {
  const person = (n: NpcIdentity): Linkable => { const kept = resolveMerged(n, npcs); return { kind: 'npc', id: kept.id, name: kept.name } }
  const full = namedIn(text, npcs)
  const words = new Set(text.split(/[^\p{L}\p{N}'’-]+/u))
  const inFull = ` ${full.map((n) => normalizeName(n.name)).join(' ')} `
  // A first name must be written as a name, and not already belong to a full name in the text.
  const short = npcs.filter((n) => { const s = shortName(n.name); return !!s && words.has(s) && !inFull.includes(` ${normalizeName(s)} `) })
  return unique([...full.map(person), ...short.map(person), ...namedIn(text, places).map((p) => ({ kind: 'location' as const, id: p.id, name: p.name }))])
}

/** The @ being written at the cursor, with what follows it. */
export function mentionAt(text: string, caret: number): { start: number; query: string } | null {
  const found = /(?:^|[\s(])@([^@\n]{0,40})$/u.exec(text.slice(0, caret))
  return found ? { start: caret - found[1].length - 1, query: found[1] } : null
}

/** Names where some word begins with what was written, best first. */
export function matchLinks(query: string, all: Linkable[], max = 8): Linkable[] {
  const needle = normalizeName(query)
  if (!needle) return all.slice(0, max)
  const rank = (name: string) => { const n = normalizeName(name); return n.startsWith(needle) ? 2 : ` ${n}`.includes(` ${needle}`) ? 1 : 0 }
  return all.map((x) => ({ x, r: rank(x.name) })).filter((m) => m.r > 0).sort((a, b) => b.r - a.r).slice(0, max).map((m) => m.x)
}
