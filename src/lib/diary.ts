import { normalizeName, resolveMerged, type NpcIdentity } from './npc-match'

export interface DiaryLink {
  kind: 'npc' | 'location'
  id: string
}

export type DiarySegment = { text: string; link?: DiaryLink }

export interface LinkIndex {
  pattern: RegExp | null
  targets: Map<string, DiaryLink>
}

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/**
 * Names that may become links. A name shared by several people or places is
 * left as plain text: a wrong link is worse than none.
 */
export function buildLinkIndex(npcs: NpcIdentity[], locations: { id: string; name: string; discovered: boolean }[]): LinkIndex {
  const found = new Map<string, { name: string; link: DiaryLink } | null>()
  const add = (name: string, link: DiaryLink) => {
    const key = normalizeName(name)
    if (key.length < 3) return
    const existing = found.get(key)
    if (existing === undefined) found.set(key, { name: name.trim(), link })
    else if (existing && existing.link.id !== link.id) found.set(key, null)
  }

  for (const npc of npcs) add(npc.name, { kind: 'npc', id: resolveMerged(npc, npcs).id })
  // Diaries mostly use first names.
  for (const npc of npcs) {
    const [first, ...rest] = npc.name.trim().split(/\s+/)
    if (rest.length > 0 && first.length > 3) add(first, { kind: 'npc', id: resolveMerged(npc, npcs).id })
  }
  for (const place of locations) if (place.discovered) add(place.name, { kind: 'location', id: place.id })

  const entries = [...found].flatMap(([key, value]) => (value ? [{ key, ...value }] : []))
  if (entries.length === 0) return { pattern: null, targets: new Map() }
  const names = entries.map((e) => escape(e.name)).sort((a, b) => b.length - a.length)
  return {
    // Case matters, so that "The Keep" is a place and "the keep" is a word.
    pattern: new RegExp(`(?<![\\p{L}\\p{N}])(?:${names.join('|')})(?![\\p{L}\\p{N}])`, 'gu'),
    targets: new Map(entries.map((e) => [e.key, e.link])),
  }
}

/** Splits one paragraph into text and links. Each name is linked once. */
export function linkNames(paragraph: string, { pattern, targets }: LinkIndex): DiarySegment[] {
  if (!pattern) return [{ text: paragraph }]
  const segments: DiarySegment[] = []
  const linked = new Set<string>()
  let end = 0
  for (const match of paragraph.matchAll(pattern)) {
    const link = targets.get(normalizeName(match[0]))
    if (!link || linked.has(link.id)) continue
    linked.add(link.id)
    if (match.index > end) segments.push({ text: paragraph.slice(end, match.index) })
    segments.push({ text: match[0], link })
    end = match.index + match[0].length
  }
  if (end < paragraph.length) segments.push({ text: paragraph.slice(end) })
  return segments
}

/** True when something was saved while this session was being played. */
export function happenedDuring(createdAt: string, session: { started_at: string; ended_at: string | null }): boolean {
  const at = new Date(createdAt).getTime()
  const end = session.ended_at ? new Date(session.ended_at).getTime() : Infinity
  return at >= new Date(session.started_at).getTime() && at <= end
}
