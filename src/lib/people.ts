import type { Npc, NpcInteractionLog, WorldLocation } from '@/types/database'
import { normalizeName, resolveMerged } from './npc-match'

/** Memories stay with the entry they were saved on and are shown together. Newest first. */
export function memoriesByPerson(logs: NpcInteractionLog[], npcs: Npc[]): Map<string, NpcInteractionLog[]> {
  const byNpc = new Map<string, NpcInteractionLog[]>()
  for (const log of logs) {
    const owner = npcs.find((n) => n.id === log.npc_id)
    if (!owner) continue
    const { id } = resolveMerged(owner, npcs)
    byNpc.set(id, [...(byNpc.get(id) ?? []), log])
  }
  for (const list of byNpc.values()) list.sort((a, b) => b.created_at.localeCompare(a.created_at))
  return byNpc
}

/** Entries the player has said are the same person. */
export const aliasesOf = (npc: Npc, npcs: Npc[]) => npcs.filter((n) => n.id !== npc.id && n.merged_into && resolveMerged(n, npcs).id === npc.id)

/** Where someone was last known to be. An older entry may only have the name of the place. */
export const placeOf = (npc: Npc, places: WorldLocation[]) =>
  places.find((p) => p.id === npc.location_id) ?? (npc.location ? places.find((p) => normalizeName(p.name) === normalizeName(npc.location!)) : undefined)

/** Whether a place is this one, or lies inside it: the lower deck of a boat at the pier is at the pier. */
export function isWithin(id: string | null | undefined, outer: string, places: WorldLocation[]): boolean {
  const seen = new Set<string>()
  for (let at = id; at && !seen.has(at); at = places.find((p) => p.id === at)?.parent_id) {
    if (at === outer) return true
    seen.add(at)
  }
  return false
}

/** With `places`, also those in a place inside this one. */
export const peopleAt = (place: WorldLocation, npcs: Npc[], places: WorldLocation[] = []) =>
  npcs.filter((n) => !n.merged_into && (isWithin(n.location_id, place.id, places) || (place.npcs ?? []).some((id) => { const x = npcs.find((m) => m.id === id); return !!x && resolveMerged(x, npcs).id === n.id && !n.location_id })))

/** People met at a place who are somewhere else now. */
export function metAt(place: WorldLocation, npcs: Npc[], logs: NpcInteractionLog[], places: WorldLocation[] = []): Npc[] {
  const now = new Set(peopleAt(place, npcs, places).map((n) => n.id))
  const met = logs.filter((l) => l.location_id === place.id).flatMap((l) => { const n = npcs.find((x) => x.id === l.npc_id); return n ? [resolveMerged(n, npcs)] : [] })
  return [...new Map(met.map((n) => [n.id, n])).values()].filter((n) => !now.has(n.id))
}

/** Known places with a known connection: a road, the area around it, or what lies inside it. */
export const nearby = (place: WorldLocation, places: WorldLocation[]) => places.filter((p) =>
  p.id !== place.id && p.discovered && ((place.connected_locations ?? []).includes(p.id) || (p.connected_locations ?? []).includes(place.id) || p.id === place.parent_id || p.parent_id === place.id))
