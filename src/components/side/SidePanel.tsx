import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'
import { BookOpen, Globe, Loader2, Search, Users, X } from 'lucide-react'
import { GoalsTab } from '@/components/campaign/tabs/GoalsTab'
import { NotesTab } from '@/components/campaign/tabs/NotesTab'
import { QuestTab } from '@/components/campaign/tabs/QuestTab'
import { useCampaignSearch } from '@/hooks/useCampaignSearch'
import { useJournal } from '@/hooks/useJournal'
import { useLocal } from '@/hooks/useLocal'
import { useMediaQuery } from '@/hooks/useMediaQuery'
import { useRealtimeTable } from '@/hooks/useRealtimeTable'
import { useTr } from '@/lib/i18n'
import { FREE_PAGE, type SearchHit } from '@/lib/journal'
import { resolveMerged } from '@/lib/npc-match'
import { back, openTab, previousOf, push, setQuery, SIDE_BY_SIDE, SIDE_TABS as TABS, topOf, type Frame, type Side, type SideTab, type SideView } from '@/lib/side-panel'
import type { NpcInteractionLog, WorldLocation } from '@/types/database'
import { JournalHome, type Part } from './JournalHome'
import { NoteRow } from './NoteRow'
import { BackLink } from './parts'
import { GroupHome, History, Instruct } from './party'
import { PersonCard } from './PersonCard'
import { PlaceCard } from './PlaceCard'
import { SearchResults } from './SearchResults'
import { WorldHome, type Recent } from './WorldHome'

type Label = [sv: string, en: string]
interface Props {
  side: Side
  onSide: (change: (side: Side) => Side) => void
  onClose: () => void
  labels: Record<SideTab, Label>
  chaptersLabel: Label
  part: Part
  /** Counts up when the cursor should be in the quick note, or in the search field. */
  quickFocus: number
  searchFocus: number
  currentChapterId: string | null
  newSince: string | null
  onOpenChapter: (sessionId: string) => void
  onTravelled: () => void
}

const ICONS = { journal: BookOpen, world: Globe, party: Users }
const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform)

/** Journal, world and group in one panel. Steps on the way stay in the page, so going back changes nothing. */
export function SidePanel({ side, onSide, onClose, labels, chaptersLabel, part, quickFocus, searchFocus, currentChapterId, newSince, onOpenChapter, onTravelled }: Props) {
  const tr = useTr()
  const { campaignId, npcs, entries, nav, refresh } = useJournal()
  const { rows: logs } = useRealtimeTable<NpcInteractionLog>({ table: 'npc_interaction_logs', campaignId })
  const { rows: allPlaces, refetch: refetchPlaces } = useRealtimeTable<WorldLocation>({ table: 'world_locations', campaignId })
  const [recent, setRecent] = useLocal<Recent[]>(`${campaignId}:recent`, [])
  const wide = useMediaQuery(SIDE_BY_SIDE)
  const id = useId()
  const box = useRef<HTMLElement>(null)
  const field = useRef<HTMLInputElement>(null)
  const scrollers = useRef(new Map<number, HTMLDivElement>())
  const scrolled = useRef(new Map<string, number>())
  const focused = useRef(new Map<number, HTMLElement>())
  const [active, setActive] = useState(0)

  const top = topOf(side)
  const searching = top.query.trim() !== ''
  const search = useCampaignSearch(top.query)
  const at = Math.min(active, Math.max(0, search.hits.length - 1))
  const placesChanged = () => { void refetchPlaces(); void refresh() }

  // --- What was opened last ---
  const { view } = top
  const seen = view.kind === 'person' || view.kind === 'place' ? `${view.kind}:${view.id}` : null
  useEffect(() => {
    if (!seen) return
    const [kind, ...rest] = seen.split(':')
    const now: Recent = { kind: kind as Recent['kind'], id: rest.join(':') }
    setRecent((all) => [now, ...all.filter((r) => r.id !== now.id)].slice(0, 12))
  }, [seen, setRecent])

  // --- Scroll and focus belong to a step ---
  const spot = `${top.key}${searching ? ':search' : ''}`
  useLayoutEffect(() => {
    const el = scrollers.current.get(top.key)
    if (el && (scrolled.current.has(spot) || searching)) el.scrollTop = scrolled.current.get(spot) ?? 0
  }, [spot, top.key, searching])
  const shown = useRef<number | null>(null)
  useEffect(() => {
    const first = shown.current === null
    if (shown.current === top.key) return
    shown.current = top.key
    const here = document.activeElement
    if (here?.closest('[role="tablist"]')) return
    const known = focused.current.get(top.key)
    if (known?.isConnected && known.offsetParent) return known.focus({ preventScroll: true })
    // The quick note has already taken the cursor.
    if (here && scrollers.current.get(top.key)?.contains(here)) return
    if (top.view.kind !== 'home' || !wide || !first) (scrollers.current.get(top.key) ?? box.current)?.focus({ preventScroll: true })
  }, [top.key, top.view.kind, wide])
  useEffect(() => {
    if (!searchFocus) return
    field.current?.focus({ preventScroll: true })
    field.current?.select()
  }, [searchFocus])

  // --- Moving about ---
  const goBack = () => onSide(back)
  const open = (next: SideView) => onSide((s) => push(s, next))
  const openHit = (hit: SearchHit) => {
    switch (hit.group) {
      case 'people': return nav.openTarget('npc', hit.id)
      case 'places': return nav.openTarget('location', hit.id)
      case 'quests': return nav.openTarget('quest', hit.id)
      case 'goals': return nav.openTarget('goal', hit.id)
      case 'chapters': return onOpenChapter(hit.session_id ?? hit.id)
      case 'talk': return nav.openSource({ kind: 'message', sessionId: hit.session_id!, messageId: hit.id, words: search.ready!.query })
      default: return open(hit.id === FREE_PAGE ? { kind: 'page' } : { kind: 'note', id: hit.id })
    }
  }
  const onSearchKey = (e: KeyboardEvent) => {
    if (e.nativeEvent.isComposing) return
    if (e.key === 'Enter' && search.hits[at] && !search.waiting) { e.preventDefault(); return openHit(search.hits[at]) }
    const step = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0
    if (!step || search.hits.length === 0) return
    e.preventDefault()
    const next = (at + step + search.hits.length) % search.hits.length
    setActive(next)
    document.getElementById(`${id}-${next}`)?.scrollIntoView({ block: 'nearest' })
  }
  const onKey = (e: KeyboardEvent) => {
    // Dialogs opened from the panel handle Escape themselves.
    if (e.key !== 'Escape' || !box.current?.contains(e.target as Node)) return
    if (searching) { onSide((s) => setQuery(s, '')); field.current?.focus() }
    else if (previousOf(side)) goBack()
    else onClose()
  }
  const onTabKey = (e: KeyboardEvent) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return
    e.preventDefault()
    const next = TABS[(TABS.indexOf(side.tab) + (e.key === 'ArrowRight' ? 1 : -1) + TABS.length) % TABS.length]
    onSide((s) => openTab(s, next))
    document.getElementById(`${id}-tab-${next}`)?.focus()
  }

  /** What the way back is called, from where the player came. */
  const nameOf = (frame: Frame, from: SideView): string => {
    if (frame.query.trim()) return `${tr('Sökningen', 'The search')} ”${frame.query.trim()}”`
    const v = frame.view
    switch (v.kind) {
      case 'home': return frame.tab !== 'world' ? tr(...labels[frame.tab]) : from.kind === 'person' ? tr('Alla personer', 'All people') : from.kind === 'place' ? tr('Alla platser', 'All places') : tr(...labels.world)
      case 'person': { const n = npcs.find((x) => x.id === v.id); return n ? resolveMerged(n, npcs).name : tr('Alla personer', 'All people') }
      case 'place': return allPlaces.find((p) => p.id === v.id)?.name ?? tr('Alla platser', 'All places')
      case 'instruct': return tr('Ge instruktion', 'Give instruction')
      case 'history': return tr('Historiken', 'The history')
      case 'note': return tr('Anteckningen', 'The note')
      case 'page': return tr('Fri sida', 'Free page')
      default: return tr('Uppdrag och mål', 'Quests and goals')
    }
  }
  const gone = (text: string) => <p className="text-lg text-stone">{text}</p>

  const content = (frame: Frame) => {
    const v = frame.view
    switch (v.kind) {
      case 'home': if (frame.tab === 'party') return <GroupHome />
        return frame.tab === 'journal'
        ? <JournalHome section={v.section} quickFocus={frame.key === top.key ? quickFocus : 0} part={part} chaptersLabel={chaptersLabel} currentChapterId={currentChapterId} onOpenChapter={onOpenChapter} onOpenPage={() => open({ kind: 'page' })} />
        : <WorldHome section={v.section} part={part} allPlaces={allPlaces} logs={logs} recent={recent} newSince={newSince} onPlacesChanged={placesChanged} />
      case 'person': {
        const row = npcs.find((n) => n.id === v.id)
        return row ? <PersonCard key={resolveMerged(row, npcs).id} npc={resolveMerged(row, npcs)} logs={logs} onGone={goBack} onOpenChapter={onOpenChapter} /> : gone(tr('Personen finns inte kvar. Dina anteckningar ligger i journalen.', 'This person no longer exists. Your notes are in the journal.'))
      }
      case 'place': {
        const place = allPlaces.find((p) => p.id === v.id)
        return place ? <PlaceCard key={place.id} place={place} logs={logs} onChanged={placesChanged} onTravelled={onTravelled} /> : gone(tr('Platsen finns inte kvar. Dina anteckningar ligger i journalen.', 'This place no longer exists. Your notes are in the journal.'))
      }
      case 'instruct': return <Instruct id={v.id} />
      case 'history': return <History key={v.id} id={v.id} />
      case 'note': {
        const entry = entries.find((e) => e.id === v.id)
        return entry ? <NoteRow key={`${entry.id}:${v.edit}`} entry={entry} open editing={v.edit} /> : gone(tr('Anteckningen är borttagen.', 'The note has been deleted.'))
      }
      case 'quest': return <><h2 className="side-title mb-4">{tr('Uppdrag', 'Quests')}</h2><QuestTab focusId={v.id} /></>
      case 'goal': return <><h2 className="side-title mb-4">{tr('Mål', 'Goals')}</h2><GoalsTab key={v.draft} campaignId={campaignId} draft={v.draft ?? null} focusId={v.id} />{part('goals')}</>
      case 'page': return (
        <>
          <h2 className="side-title">{tr('Fri sida', 'Free page')}</h2>
          <p className="mb-4 mt-1 text-base text-stone">{tr('En lång text för dig själv. Spelledaren läser den aldrig.', 'One long text for yourself. The game master never reads it.')}</p>
          <NotesTab campaignId={campaignId} compact />
        </>
      )
    }
  }

  // A step can be on the way in several tabs. It is shown once, as the open tab has it.
  const frames = [...new Map([...TABS.filter((t) => t !== side.tab).flatMap((t) => side.stacks[t]), ...side.stacks[side.tab]].map((f) => [f.key, f])).values()].sort((a, b) => a.key - b.key)
  const before = previousOf(side)

  return (
    <aside
      ref={box}
      tabIndex={-1}
      role={wide ? undefined : 'dialog'}
      aria-modal={wide ? undefined : true}
      aria-label={tr(...labels[side.tab])}
      onKeyDown={onKey}
      onFocusCapture={(e) => { if (e.target !== box.current) focused.current.set(top.key, e.target as HTMLElement) }}
      className="side-panel absolute inset-0 z-40 flex min-w-0 flex-col bg-dark-navy outline-none min-[60rem]:static min-[60rem]:z-10 min-[60rem]:h-auto min-[60rem]:w-[43%] min-[60rem]:min-w-[25rem] min-[60rem]:max-w-[40rem] min-[60rem]:shrink-0"
    >
      <div className="shrink-0 px-5 pt-3 md:px-[1.875rem]">
        <div className="@container flex items-stretch border-b border-navy">
          <div role="tablist" aria-label={tr('Panelens flikar', 'Panel tabs')} className="flex min-w-0 flex-1">
            {TABS.map((tab) => {
              const Icon = ICONS[tab]
              const on = side.tab === tab
              return (
                <button
                  key={tab} id={`${id}-tab-${tab}`} role="tab" aria-selected={on} aria-controls={`${id}-panel`} tabIndex={on ? 0 : -1}
                  onKeyDown={onTabKey} onClick={() => onSide((s) => openTab(s, tab))}
                  className={`side-tab -mb-px flex min-h-14 min-w-0 items-center gap-1.5 border-b-4 px-1.5 focus-ring @min-[26rem]:gap-2 @min-[26rem]:px-2.5 @min-[34rem]:px-4 ${on ? 'border-gold text-parchment' : 'border-transparent text-parchment-dark hover:text-parchment'}`}
                >
                  <Icon className={`h-[1.125rem] w-[1.125rem] shrink-0 @min-[26rem]:h-6 @min-[26rem]:w-6 ${on ? 'text-gold' : ''}`} strokeWidth={1.5} aria-hidden="true" /><span className="truncate">{tr(...labels[tab])}</span>
                </button>
              )
            })}
          </div>
          <button onClick={onClose} className="-mr-2 flex h-14 w-11 shrink-0 items-center justify-center rounded-md text-parchment hover:text-gold focus-ring" aria-label={tr('Stäng', 'Close')}>
            <X className="h-7 w-7" strokeWidth={1.5} aria-hidden="true" />
          </button>
        </div>
        <div className="my-4 flex min-h-12 items-center gap-3 rounded-md border border-stone/60 px-3 focus-within:border-gold">
          <Search className="h-5 w-5 shrink-0 text-parchment" strokeWidth={1.5} aria-hidden="true" />
          <input
            ref={field} type="text" role="combobox" autoComplete="off" maxLength={80} enterKeyHint="search"
            aria-label={tr('Sök i kampanjen', 'Search the campaign')} placeholder={tr('Sök i kampanjen', 'Search the campaign')}
            aria-expanded={searching && search.hits.length > 0} aria-controls={`${id}-list`} aria-activedescendant={searching && search.hits.length > 0 ? `${id}-${at}` : undefined}
            aria-keyshortcuts="Meta+K Control+K"
            value={top.query} onKeyDown={onSearchKey}
            onChange={(e) => { const { value } = e.target; setActive(0); scrolled.current.delete(`${top.key}:search`); onSide((s) => setQuery(s, value)) }}
            className="min-h-11 min-w-0 flex-1 bg-transparent text-lg text-parchment placeholder-stone outline-none"
          />
          {search.waiting && <Loader2 className="h-4 w-4 shrink-0 animate-spin text-stone" aria-hidden="true" />}
          {top.query
            ? <button onClick={() => { onSide((s) => setQuery(s, '')); field.current?.focus() }} aria-label={tr('Rensa sökningen', 'Clear the search')} className="-mr-2 flex h-11 w-10 shrink-0 items-center justify-center rounded-md text-stone hover:text-parchment focus-ring"><X className="h-5 w-5" strokeWidth={1.5} aria-hidden="true" /></button>
            : <kbd aria-hidden="true" className="hidden shrink-0 rounded border border-stone/60 px-2 py-0.5 text-sm text-parchment-dark min-[60rem]:block">{isMac ? '⌘ K' : 'Ctrl K'}</kbd>}
        </div>
      </div>
      <div id={`${id}-panel`} role="tabpanel" aria-labelledby={`${id}-tab-${side.tab}`} className="min-h-0 flex-1">
        {frames.map((frame) => {
          const on = frame.key === top.key
          return (
            <div
              key={frame.key} hidden={!on} tabIndex={-1}
              ref={(el) => { if (el) scrollers.current.set(frame.key, el); else scrollers.current.delete(frame.key) }}
              onScroll={(e) => { if (on) scrolled.current.set(spot, e.currentTarget.scrollTop) }}
              className="h-full overflow-y-auto overscroll-contain px-5 pb-10 pt-1 outline-none md:px-[1.875rem]"
            >
              {on && searching && <SearchResults id={id} search={search} active={at} onActive={setActive} onOpen={openHit} />}
              <div hidden={on && searching}>
                {on && before && <BackLink label={nameOf(before, top.view)} onClick={goBack} />}
                {content(frame)}
              </div>
            </div>
          )
        })}
      </div>
    </aside>
  )
}
