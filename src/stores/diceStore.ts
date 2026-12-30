import { create } from 'zustand'
import type { Throw } from '@/games/dice'

/** The id is made where the roll was saved, so the same roll is never shown twice. */
export interface Cast extends Throw { id: string }

interface DiceState {
  /** The campaign whose play view is open and can show dice. */
  campaignId: string | null
  current: Cast | null
  queue: Cast[]
  /** False until the throw has told its result. The rest of the page waits for that. */
  settled: boolean
  /** Returns whether anything new will be shown. */
  present: (campaignId: string, casts: Cast[]) => boolean
  settle: (id: string) => void
  /** The throw has left the page. */
  finish: (id: string) => void
  open: (campaignId: string) => void
  close: (campaignId: string) => void
}

const REMEMBERED = 400
/** Rolls the app made on its own are shown briefly, and never more than this many in a row. */
const MOST_AUTO = 4
/** Kept for as long as the tab is open: an answer fetched again after a reload throws nothing twice. */
const SEEN = 'grimoire-dice-seen'
const seen = new Set<string>((() => { try { return JSON.parse(sessionStorage.getItem(SEEN) ?? '[]') as string[] } catch { return [] } })())
let waiting: (() => void)[] = []

export const isHeld = (s: Pick<DiceState, 'current' | 'queue' | 'settled'>) => (!!s.current && !s.settled) || s.queue.length > 0

export const useDiceStore = create<DiceState>()((set, get) => {
  const next = (queue: Cast[]) => set({ current: queue[0] ?? null, queue: queue.slice(1), settled: false })
  const release = () => {
    if (isHeld(get())) return
    const all = waiting
    waiting = []
    all.forEach((go) => go())
  }
  return {
    campaignId: null, current: null, queue: [], settled: false,
    present: (campaignId, casts) => {
      const fresh = casts.filter((c) => {
        const key = `${campaignId}:${c.id}`
        if (c.dice.length === 0 || seen.has(key)) return false
        seen.add(key)
        return true
      })
      while (seen.size > REMEMBERED) seen.delete(seen.values().next().value!)
      if (fresh.length > 0) try { sessionStorage.setItem(SEEN, JSON.stringify([...seen])) } catch { /* storage blocked: known until the reload */ }
      const s = get()
      if (fresh.length === 0 || s.campaignId !== campaignId) return false
      const queue = [...s.queue]
      for (const cast of fresh) if (!cast.auto || queue.filter((c) => c.auto).length < MOST_AUTO) queue.push(cast)
      // A throw that has said its piece makes room at once.
      if (!s.current || s.settled) next(queue)
      else set({ queue })
      return true
    },
    settle: (id) => { if (get().current?.id === id) { set({ settled: true }); release() } },
    finish: (id) => { if (get().current?.id === id) { next(get().queue); release() } },
    open: (campaignId) => set({ campaignId, current: null, queue: [], settled: false }),
    close: (campaignId) => {
      if (get().campaignId !== campaignId) return
      set({ campaignId: null, current: null, queue: [], settled: false })
      release()
    },
  }
})

/** Made here for rolls that are not saved anywhere, so there is no other id to use. */
export const newCast = (kind: string, cast: Throw): Cast => ({ ...cast, id: `${kind}:${crypto.randomUUID()}` })

/** True while a result must not be shown anywhere else. */
export const useDiceHeld = () => useDiceStore(isHeld)
/** Resolves when every throw so far has told its result, or at once if none is shown. */
export const whenSettled = () => new Promise<void>((go) => { if (isHeld(useDiceStore.getState())) waiting.push(go); else go() })
