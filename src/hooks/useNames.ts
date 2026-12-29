import { useMemo } from 'react'
import { buildLinkIndex, type LinkIndex } from '@/lib/diary'
import type { Npc, WorldLocation } from '@/types/database'

/** The names that may be links in the story. Stays the same object while the names do. */
export function useNames(npcs: Npc[], places: WorldLocation[]): LinkIndex {
  const key = JSON.stringify([
    npcs.map((n) => [n.id, n.name, n.merged_into ?? null]).sort((a, b) => String(a[0]).localeCompare(String(b[0]))),
    places.map((p) => [p.id, p.name, p.discovered]).sort((a, b) => String(a[0]).localeCompare(String(b[0]))),
  ])
  return useMemo(() => {
    const [people, spots] = JSON.parse(key) as [[string, string, string | null][], [string, string, boolean][]]
    return buildLinkIndex(people.map(([id, name, merged_into]) => ({ id, name, merged_into })), spots.map(([id, name, discovered]) => ({ id, name, discovered })))
  }, [key])
}
