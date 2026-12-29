// Shared by client and server: use relative imports only.
type Place = { id: string; parent_id?: string | null }

/** Whether a place is this one, or lies inside it: the lower deck of a boat at the pier is at the pier. */
export function isWithin(id: string | null | undefined, outer: string, places: Place[]): boolean {
  const seen = new Set<string>()
  for (let at = id; at && !seen.has(at); at = places.find((p) => p.id === at)?.parent_id) {
    if (at === outer) return true
    seen.add(at)
  }
  return false
}
/** One of them is the other, or lies inside it. */
export const sameScene = (a: string, b: string, places: Place[]) => isWithin(a, b, places) || isWithin(b, a, places)
