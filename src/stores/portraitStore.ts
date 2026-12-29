import { create } from 'zustand'
import { answerPortrait, ApiError, drawPortrait, getPassages, getPortraitJob, type Passage, type PortraitJob } from '@/lib/api'
import { toFantasyError } from '@/lib/errors'

/**
 * Pictures being made, kept here and not on a card: the card may be closed, and
 * the same person can be shown in several panels at once.
 */
export interface Drawing {
  job: PortraitJob | null
  busy: boolean
  /** Places in the story to choose from, when nothing else says how the person looks. */
  passages: Passage[] | null
  problem: 'disabled' | 'failed' | 'stale' | 'needs_migration' | 'unclear' | null
  /** What went wrong, when it was not the picture itself. */
  detail: string | null
}
const IDLE: Drawing = { job: null, busy: false, passages: null, problem: null, detail: null }
const POLL_MS = 3000
const pause = (ms: number) => new Promise((done) => setTimeout(done, ms))

interface State {
  drawings: Record<string, Drawing>
  /** Counts up when a person has a new picture, so every list reads it again. */
  changed: number
  draw: (npcId: string, passage?: Passage) => Promise<void>
  answer: (npcId: string, yes: boolean) => Promise<void>
  /** Picks up a picture begun before a reload, or in another window. */
  look: (npcId: string) => Promise<void>
  dismiss: (npcId: string) => void
}

export const usePortraitStore = create<State>((set, get) => {
  const put = (npcId: string, more: Partial<Drawing>) => set((s) => ({ drawings: { ...s.drawings, [npcId]: { ...IDLE, ...s.drawings[npcId], ...more } } }))
  const of = (npcId: string) => get().drawings[npcId] ?? IDLE

  const settle = async (npcId: string, first: PortraitJob) => {
    let job = first
    while (job.status === 'running') {
      put(npcId, { job, busy: true })
      await pause(POLL_MS)
      job = (await getPortraitJob(npcId).catch(() => null))?.job ?? job
    }
    put(npcId, { job, busy: false, problem: job.status === 'failed' ? 'failed' : job.status === 'stale' ? 'stale' : null })
    if (job.status === 'accepted' || job.status === 'stale') set((s) => ({ changed: s.changed + 1 }))
  }

  return {
    drawings: {},
    changed: 0,

    draw: async (npcId, passage) => {
      if (of(npcId).busy) return
      const id = crypto.randomUUID()
      put(npcId, { job: null, busy: true, problem: null, detail: null })
      try {
        const { job } = await drawPortrait(npcId, id, passage)
        if (!job) return put(npcId, { busy: false, problem: 'disabled' })
        put(npcId, { passages: null })
        await settle(npcId, job)
      } catch (err) {
        if (err instanceof ApiError && err.code === 'no_description') {
          const { passages } = await getPassages(npcId).catch(() => ({ passages: [] }))
          return put(npcId, { busy: false, passages, problem: passage ? 'unclear' : null })
        }
        if (err instanceof ApiError && err.code === 'needs_migration') return put(npcId, { busy: false, problem: 'needs_migration' })
        // The answer may have been lost on the way although the picture is being made.
        const known = (await getPortraitJob(npcId).catch(() => null))?.job
        if (known?.id === id) return settle(npcId, known)
        put(npcId, { busy: false, problem: 'failed', detail: toFantasyError(err) })
      }
    },

    answer: async (npcId, yes) => {
      const { job } = of(npcId)
      if (!job || of(npcId).busy) return
      put(npcId, { busy: true, problem: null })
      try { await settle(npcId, (await answerPortrait(npcId, job.id, yes ? 'accept' : 'reject')).job) } catch (err) {
        // The question stays, so it can be answered again.
        put(npcId, { busy: false, detail: toFantasyError(err) })
      }
    },

    look: async (npcId) => {
      if (get().drawings[npcId]) return
      const job = (await getPortraitJob(npcId).catch(() => null))?.job
      if (job && !get().drawings[npcId] && (job.status === 'running' || job.status === 'ready')) await settle(npcId, job)
    },

    dismiss: (npcId) => put(npcId, { problem: null, passages: null, detail: null }),
  }
})
export const drawingOf = (npcId: string) => (s: State): Drawing => s.drawings[npcId] ?? IDLE
