import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { useLocal } from '@/hooks/useLocal'
import { useRealtimeTable } from '@/hooks/useRealtimeTable'
import { ApiError, deleteEntry, getJournal, patchJournalState, putEntry } from '@/lib/api'
import { EMPTY_STATE, namedIn, speakerOf, type ChangeTarget, type EntryInput, type Followed, type JournalEntry, type JournalState, type Source, type TurnChanges } from '@/lib/journal'
import type { Passage } from '@/lib/passage'
import { resolveMerged } from '@/lib/npc-match'
import type { Campaign, Npc, Quest, Session, WorldLocation } from '@/types/database'

/** Ways from the journal to the rest of the page. Each page has its own. */
export interface JournalNav {
  openTarget: (type: ChangeTarget, id: string | null) => void
  openSource: (source: Source) => void
  /** Opens the goal form with these words. */
  addGoal: (title: string) => void
  openNotes: () => void
}

/** A note being written. It is kept in the browser until it is saved. */
export interface NoteDraft {
  id: string
  existing: boolean
  input: EntryInput
  /** Shows the links straight away. */
  linking?: boolean
}
export type Toast = { kind: 'saved'; entry: JournalEntry } | { kind: 'removed'; entry: JournalEntry } | { kind: 'failed' }

const written = (d: NoteDraft | null) => !!d?.input.comment?.trim()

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
  const [draft, setDraft] = useLocal<NoteDraft | null>(`${campaignId}:note`, null)
  const [editorOpen, setEditorOpen] = useState(false)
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

  const show = (next: NoteDraft) => { setWaiting(null); setDraft(next); setEditorOpen(true) }
  /** Opens the note field. A note that is not saved yet is never written over. */
  const compose = (input: EntryInput = {}, linking = false) => {
    setToast(null)
    const plain = !input.quote && !input.comment
    if (draft && written(draft)) {
      if (plain && !Object.keys(input).length) return setEditorOpen(true)
      if (!draft.existing && !draft.input.quote && input.quote) return show({ ...draft, linking, input: { ...input, comment: draft.input.comment } })
      setWaiting({ id: crypto.randomUUID(), existing: false, input: { ...here, ...input }, linking })
      return setEditorOpen(true)
    }
    show({ id: crypto.randomUUID(), existing: false, input: { ...(input.quote ? {} : here), ...input }, linking })
  }
  const edit = (entry: JournalEntry) => {
    setToast(null)
    if (draft && written(draft) && draft.id !== entry.id) { setWaiting({ id: entry.id, existing: true, input: entry }); return setEditorOpen(true) }
    show(draft?.id === entry.id ? draft : { id: entry.id, existing: true, input: entry })
  }
  const closeEditor = (discard: boolean) => {
    if (discard) setDraft(null)
    setWaiting(null)
    setEditorOpen(false)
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
      if (written(draft)) setWaiting({ id, existing: false, input })
      else setDraft({ id, existing: false, input })
      setEditorOpen(true)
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
    draft, setDraft, editorOpen, waiting, compose, edit, closeEditor, keepDraft: () => setWaiting(null), continueWaiting: () => waiting && show(waiting), quickSave, about,
  }
}

export type Journal = ReturnType<typeof useJournalData>
export const JournalContext = createContext<Journal | null>(null)

export function useJournal(): Journal {
  const journal = useContext(JournalContext)
  if (!journal) throw new Error('useJournal needs a JournalContext')
  return journal
}
