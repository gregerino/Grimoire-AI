// Decides which known person a name refers to. Never merges on its own:
// anything short of one exact match is left for the player to review.

export interface NpcIdentity {
  id: string
  name: string
  merged_into?: string | null
  distinct_from?: string[] | null
}

export type NpcMatch<T> =
  | { kind: 'match'; npc: T }
  | { kind: 'uncertain'; candidates: T[] }
  | { kind: 'none' }

export function normalizeName(name: string): string {
  return name
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
}

const TITLES = new Set(['the', 'a', 'sir', 'lady', 'lord', 'master', 'mistress', 'captain', 'brother', 'sister', 'father', 'mother', 'old', 'young'])

function significantWords(name: string): string[] {
  return normalizeName(name).split(' ').filter((w) => w && !TITLES.has(w))
}

/** One letter added, missing or swapped for another, in words long enough to tell. */
function almostSameWord(a: string, b: string): boolean {
  if (a === b) return true
  if (Math.min(a.length, b.length) < 5 || Math.abs(a.length - b.length) > 1) return false
  let start = 0
  while (start < a.length && a[start] === b[start]) start++
  let end = 0
  while (end < Math.min(a.length, b.length) - start && a.at(-1 - end) === b.at(-1 - end)) end++
  return Math.max(a.length, b.length) - start - end <= 1
}

/** "Sildar" and "Sildar Hallwinter" are similar. "Sildar" and "Gundren" are not. */
export function isSimilarName(a: string, b: string): boolean {
  const wa = significantWords(a)
  const wb = significantWords(b)
  if (wa.length === 0 || wb.length === 0) return false
  const [short, long] = wa.length <= wb.length ? [wa, wb] : [wb, wa]
  return short.every((w) => long.some((other) => almostSameWord(w, other)))
}

/** Follows a player-approved merge to the person that was kept. */
export function resolveMerged<T extends NpcIdentity>(npc: T, all: T[]): T {
  const seen = new Set<string>()
  let current = npc
  while (current.merged_into && !seen.has(current.id)) {
    seen.add(current.id)
    const next = all.find((n) => n.id === current.merged_into)
    if (!next) break
    current = next
  }
  return current
}

export function matchNpc<T extends NpcIdentity>(name: string, npcs: T[], ref?: string | null): NpcMatch<T> {
  if (ref) {
    const cleaned = ref.replace(/^npc:/, '').toLowerCase()
    const byRef = cleaned.length >= 6 ? npcs.filter((n) => n.id.toLowerCase().startsWith(cleaned)) : []
    if (byRef.length === 1) return { kind: 'match', npc: resolveMerged(byRef[0], npcs) }
  }

  const target = normalizeName(name)
  if (!target) return { kind: 'none' }

  const unique = (list: T[]) => [...new Map(list.map((n) => resolveMerged(n, npcs)).map((n) => [n.id, n])).values()]

  const exact = unique(npcs.filter((n) => normalizeName(n.name) === target))
  if (exact.length === 1) return { kind: 'match', npc: exact[0] }
  if (exact.length > 1) return { kind: 'uncertain', candidates: exact }

  const similar = unique(npcs.filter((n) => isSimilarName(n.name, name)))
  return similar.length > 0 ? { kind: 'uncertain', candidates: similar } : { kind: 'none' }
}

/** Pairs worth showing to the player. Pairs already judged are skipped. */
export function findPossibleDuplicates<T extends NpcIdentity>(npcs: T[]): Array<[T, T]> {
  const active = npcs.filter((n) => !n.merged_into)
  const pairs: Array<[T, T]> = []
  for (let i = 0; i < active.length; i++) {
    for (let j = i + 1; j < active.length; j++) {
      const [a, b] = [active[i], active[j]]
      if (a.distinct_from?.includes(b.id) || b.distinct_from?.includes(a.id)) continue
      if (isSimilarName(a.name, b.name)) pairs.push([a, b])
    }
  }
  return pairs
}
