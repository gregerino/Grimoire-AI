import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { useLocal } from '@/hooks/useLocal'
import { useAuthStore } from '@/stores/authStore'
import { usePortraitStore } from '@/stores/portraitStore'
import { readLocal, writeLocal } from '@/lib/local'
import { useRealtimeTable } from '@/hooks/useRealtimeTable'
import { ApiError, deleteEntry, getJournal, patchJournalState, putEntry } from '@/lib/api'
import { EMPTY_STATE, namedIn, placeIdsOf, speakerOf, type ChangeTarget, type EntryInput, type Followed, type JournalEntry, type JournalState, type Source, type TurnChanges } from '@/lib/journal'
import type { Passage } from '@/lib/passage'
import { resolveMerged } from '@/lib/npc-match'
import type { Campaign, Npc, Quest, Session, WorldLocation } from '@/types/database'

/** Ways from the journal to the rest of the page. Each page has its own. */
export interface JournalNav {
  openTarget: (type: ChangeTarget, id: string | null) => void
  openSource: (source: Source) => void
  /** Opens the goal form with these words. */
  addGoal: (title: string) => void
  /** Shows the quick note with the cursor in it. */
  openQuickNote: () => void
  /** Opens one saved note, ready to be changed. */
  editNote: (entry: JournalEntry) => void
}

/** A note being written. It is kept in this browser until it is saved. */
export interface NoteDraft {
  id: string
  input: EntryInput
  /** The place in the story where it was begun. */
  at?: string | null
  /** Asks who it is about straight away. */
  linking?: boolean
}
/** Each place a note can be written has a draft of its own, so none writes over another. */
export type DraftKey = 'quick' | `npc:${string}` | `location:${string}` | `quest:${string}` | `edit:${string}`
type Drafts = Partial<Record<DraftKey, NoteDraft>>
export const editKey = (id: string): DraftKey => `edit:${id}`
export type Toast = { kind: 'saved'; entry: JournalEntry } | { kind: 'removed'; entry: JournalEntry } | { kind: 'failed' }

export const written = (d: NoteDraft | null | undefined) => !!d?.input.comment?.trim()
const union = (a: string[] = [], b: string[] = []) => [...new Set([...a, ...b])]

/** One draft per campaign was kept before. It is moved once, so nothing half-written is lost. */
function moveOldDraft(userId: string, campaignId: string) {
  const old = readLocal<(NoteDraft & { existing?: boolean }) | null>(userId, `${campaignId}:note`, null)
  if (!old?.id || !old.input) return
  const drafts = readLocal<Drafts>(userId, `${campaignId}:note-drafts`, {})
  const key: DraftKey = old.existing ? editKey(old.id) : 'quick'
  if (!drafts[key]) writeLocal(userId, `${campaignId}:note-drafts`, { ...drafts, [key]: { id: old.id, input: old.input } })
  writeLocal(userId, `${campaignId}:note`, null)
}

interface Options {
  campaignId: string
  campaign: Campaign | null
  sessions: Session[]
  /** The session being played, if any. */
  sessionId: string | null
  /** False until the story has begun: then there is no day to note. */
  started: boolean
  nav: JournalNav
}

export function useJournalData({ campaignId, campaign, sessions, sessionId, started, nav }: Options) {
  const [entries, setEntries] = useState<JournalEntry[]>([])
  const [state, setState] = useState<JournalState>(EMPTY_STATE)
  const [changes, setChanges] = useState<TurnChanges[]>([])
  /** missing: migration 020 has not been run, so nothing here can be saved. */
  const [status, setStatus] = useState<'loading' | 'ready' | 'missing' | 'failed'>('loading')
  const userId = useAuthStore((st) => st.user?.id ?? '')
  useState(() => moveOldDraft(userId, campaignId))
  const [drafts, setDrafts] = useLocal<Drafts>(`${campaignId}:note-drafts`, {})
  /** Another note the player asked for while one was unsaved. */
  const [waiting, setWaiting] = useState<NoteDraft | null>(null)
  const [toast, setToast] = useState<Toast | null>(null)
  const npcTable = useRealtimeTable<Npc>({ table: 'npcs', campaignId })
  const placeTable = useRealtimeTable<WorldLocation>({ table: 'world_locations', campaignId, only: 'discovered' })
  const questTable = useRealtimeTable<Quest>({ table: 'quests', campaignId })
  const npcs = npcTable.rows
  const quests = questTable.rows
  const places = useMemo(() => placeTable.rows.filter((p) => p.discovered), [placeTable.rows])

  const alive = useRef(true)
  useEffect(() => {
    alive.current = true
    return () => { alive.current = false }
  }, [])

  const load = useCallback(async () => {
    try {
      const saved = await getJournal(campaignId)
      if (!alive.current) return
      setEntries(saved.entries)
      setState(saved.state)
      setChanges(saved.changes)
      setStatus('ready')
    } catch (err) {
      if (alive.current) setStatus((now) => (err instanceof ApiError && err.code === 'needs_migration' ? 'missing' : now === 'ready' ? now : 'failed'))
    }
  }, [campaignId])
  useEffect(() => { void load() }, [load])

  const { refetch: refetchNpcs } = npcTable
  // A picture made in any panel is the same picture everywhere.
  const pictures = usePortraitStore((st) => st.changed)
  useEffect(() => { if (pictures > 0) void refetchNpcs() }, [pictures, refetchNpcs])
  const { refetch: refetchPlaces } = placeTable
  const { refetch: refetchQuests } = questTable
  /** After a turn, or after an edit in one of the tabs. */
  const refresh = useCallback(async () => {
    await Promise.all([load(), refetchNpcs(), refetchPlaces(), refetchQuests()])
  }, [load, refetchNpcs, refetchPlaces, refetchQuests])

  /** Throws if it could not be saved. */
  const save = async (id: string, input: EntryInput): Promise<JournalEntry> => {
    const entry = await putEntry(campaignId, id, input)
    if (alive.current) setEntries((prev) => [entry, ...prev.filter((e) => e.id !== id)].sort((a, b) => b.created_at.localeCompare(a.created_at)))
    return entry
  }
  const change = async (entry: JournalEntry, input: EntryInput) => {
    try { await save(entry.id, input) } catch { setToast({ kind: 'failed' }) }
  }
  const remove = async (entry: JournalEntry) => {
    try {
      await deleteEntry(campaignId, entry.id)
      setEntries((prev) => prev.filter((e) => e.id !== entry.id))
      setToast({ kind: 'removed', entry })
      return true
    } catch {
      setToast({ kind: 'failed' })
      return false
    }
  }
  const undo = async () => {
    if (!toast || toast.kind === 'failed') return
    const { entry, kind } = toast
    setToast(null)
    try {
      if (kind === 'removed') await save(entry.id, entry)
      else {
        await deleteEntry(campaignId, entry.id)
        setEntries((prev) => prev.filter((e) => e.id !== entry.id))
      }
    } catch { setToast({ kind: 'failed' }) }
  }

  const patchState = async (patch: Partial<JournalState>) => {
    const before = state
    setState({ ...before, ...patch })
    try {
      const saved = await patchJournalState(campaignId, patch)
      if (alive.current) setState(saved)
    } catch {
      if (!alive.current) return
      setState(before)
      if (!('seen_at' in patch)) setToast({ kind: 'failed' })
    }
  }

  const here: EntryInput = {
    session_id: sessionId,
    location_id: campaign?.current_location_id && places.some((p) => p.id === campaign.current_location_id) ? campaign.current_location_id : null,
    ...(started && campaign && { world_day: campaign.world_day, world_hour: campaign.world_hour }),
  }
  /** Everything the app knows about a passage. Place and time are only known for the latest reply. */
  const about = (p: Passage, latest: boolean): EntryInput => {
    const kept = npcs.filter((n) => !n.merged_into)
    const ids = (list: { id: string }[]) => list.map((x) => x.id)
    const now = { location_id: here.location_id, world_day: here.world_day, world_hour: here.world_hour }
    return {
      ...(latest && now),
      quote: p.quote, quote_start: p.start, source_kind: p.kind, session_id: p.sessionId, message_id: p.messageId,
      speaker_npc_id: speakerOf(p.paragraph, p.quote, kept)?.id ?? null,
      npc_ids: [...new Set(namedIn(p.quote, npcs).map((n) => resolveMerged(n, npcs).id))],
      location_ids: ids(namedIn(p.quote, places)),
      quest_ids: ids(quests.filter((q) => namedIn(p.quote, [{ id: q.id, name: q.title }]).length > 0)),
    }
  }

  /** Null removes it. */
  const putDraft = (key: DraftKey, next: NoteDraft | null) => setDrafts((all) => {
    const left = { ...all }
    if (next) left[key] = next
    else delete left[key]
    return left
  })
  /** What a new note from the scene begins with: the place and time right now. */
  const quickStart: EntryInput = { ...here, location_ids: here.location_id ? [here.location_id] : [] }
  const saved = drafts.quick
  // Links left behind without any words belong to the place the player has moved on from.
  const quick = saved && (written(saved) || saved.input.quote || (saved.at ?? null) === here.location_id || saved.linking) ? saved : undefined

  /** Opens the quick note, with words from the story if there are any. A note that is not saved yet is never written over. */
  const compose = (input: EntryInput = {}, linking = false) => {
    setToast(null)
    if (input.quote || input.comment) {
      const next: NoteDraft = { id: crypto.randomUUID(), input: { ...(input.quote ? {} : quickStart), ...input }, linking }
      if (!written(quick)) putDraft('quick', next)
      else if (!quick!.input.quote && input.quote) {
        const own = quick!.input
        putDraft('quick', { ...next, id: quick!.id, input: {
          ...input, comment: own.comment, visibility: own.visibility, pinned: own.pinned,
          npc_ids: union(own.npc_ids, input.npc_ids), quest_ids: union(own.quest_ids, input.quest_ids),
          location_id: input.location_id ?? own.location_id, location_ids: union(placeIdsOf(own), input.location_ids),
        } })
      } else setWaiting(next)
    }
    nav.openQuickNote()
  }

  /** Saves without asking anything. If it fails the note opens, with nothing lost. */
  const saving = useRef(false)
  const quickSave = async (input: EntryInput) => {
    if (saving.current) return
    saving.current = true
    const id = crypto.randomUUID()
    try {
      setToast({ kind: 'saved', entry: await save(id, input) })
    } catch {
      setToast({ kind: 'failed' })
      if (written(quick)) setWaiting({ id, input })
      else putDraft('quick', { id, input })
      nav.openQuickNote()
    } finally {
      saving.current = false
    }
  }

  const unseen = useMemo(() => changes.filter((t) => !state.seen_at || Date.parse(t.created_at) > Date.parse(state.seen_at)), [changes, state.seen_at])

  return {
    campaignId, campaign, sessions, sessionId, started, nav, status, entries, state, changes, unseen, npcs, places, quests,
    loading: npcTable.loading || questTable.loading || placeTable.loading,
    questTable, npcTable, refresh, reload: load,
    save, change, remove, undo, toast, setToast,
    follow: (followed: Followed | null) => patchState({ followed }),
    followRecipe: (recipe: string | null) => patchState({ recipe }),
    markSeen: (at: string) => patchState({ seen_at: at }),
    drafts: { ...drafts, quick } as Drafts, putDraft, here, quickStart, compose, edit: nav.editNote, quickSave, about,
    waiting, keepDraft: () => setWaiting(null), continueWaiting: () => { if (waiting) putDraft('quick', waiting); setWaiting(null) },
  }
}

export type Journal = ReturnType<typeof useJournalData>
export const JournalContext = createContext<Journal | null>(null)

export function useJournal(): Journal {
  const journal = useContext(JournalContext)
  if (!journal) throw new Error('useJournal needs a JournalContext')
  return journal
}
