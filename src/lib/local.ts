// What this browser remembers for one player: drafts, tabs, filters and where
// they were reading. Everything here is removed when the player signs out.
const PREFIX = 'grimoire-local:'
/** Keys from before drafts were kept apart per player. */
const OLD = ['grimoire-draft:', 'grimoire-goal-ideas:']

export function readLocal<T>(userId: string, key: string, fallback: T): T {
  try {
    const saved = localStorage.getItem(`${PREFIX}${userId}:${key}`)
    return saved === null ? fallback : (JSON.parse(saved) as T)
  } catch {
    return fallback
  }
}

/** Null removes it. */
export function writeLocal(userId: string, key: string, value: unknown) {
  try {
    if (value === null || value === undefined) localStorage.removeItem(`${PREFIX}${userId}:${key}`)
    else localStorage.setItem(`${PREFIX}${userId}:${key}`, JSON.stringify(value))
  } catch { /* storage blocked: it lives until reload */ }
}

/** Reads a value saved under an old key once, and removes it there. */
export function takeOld(key: string): string | null {
  try {
    const saved = localStorage.getItem(key)
    if (saved !== null) localStorage.removeItem(key)
    return saved
  } catch {
    return null
  }
}

export function clearLocal() {
  try {
    for (const key of Object.keys(localStorage)) if ([PREFIX, ...OLD].some((p) => key.startsWith(p))) localStorage.removeItem(key)
  } catch { /* storage blocked: there is nothing to remove */ }
}
