import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'
import { createPortal } from 'react-dom'
import { Loader2, Search, X } from 'lucide-react'
import { useJournal } from '@/hooks/useJournal'
import { searchJournal } from '@/lib/api'
import { useTr } from '@/lib/i18n'
import { SEARCH_GROUPS, type SearchGroup, type SearchHit } from '@/lib/journal'
import { KINDS } from '@/lib/journal-labels'
import { chapterNumber } from '@/lib/now'

const GROUPS: Record<SearchGroup, [sv: string, en: string]> = {
  people: ['Personer', 'People'], places: ['Platser', 'Places'], quests: ['Uppdrag', 'Quests'], goals: ['Mål', 'Goals'],
  clues: ['Ledtrådar', 'Clues'], notes: ['Anteckningar', 'Notes'], talk: ['Samtal', 'Conversations'],
}

/** Search over everything the player knows. The server decides what that is. */
export function SearchDialog({ onClose }: { onClose: () => void }) {
  const tr = useTr()
  const { campaignId, nav, entries, edit, sessions } = useJournal()
  const [query, setQuery] = useState('')
  const [result, setResult] = useState<{ query: string; hits: SearchHit[]; failed?: boolean } | null>(null)
  const [active, setActive] = useState(0)
  const id = useId()
  const list = useRef<HTMLDivElement>(null)
  const box = useRef<HTMLDivElement>(null)
  const back = useRef(document.activeElement as HTMLElement | null)
  const wanted = query.trim()

  useEffect(() => {
    if (wanted.length < 2) return
    let current = true
    const timer = setTimeout(() => {
      searchJournal(campaignId, wanted)
        .then((hits) => { if (current) { setResult({ query: wanted, hits }); setActive(0) } })
        .catch(() => { if (current) setResult({ query: wanted, hits: [], failed: true }) })
    }, 180)
    return () => { current = false; clearTimeout(timer) }
  }, [campaignId, wanted])

  const ready = wanted.length >= 2 && result ? result : null
  const hits = ready ? SEARCH_GROUPS.flatMap((g) => ready.hits.filter((h) => h.group === g)) : []
  const close = () => { onClose(); requestAnimationFrame(() => back.current?.isConnected && back.current.focus()) }

  const open = (hit: SearchHit) => {
    onClose()
    if (hit.group === 'people') nav.openTarget('npc', hit.id)
    else if (hit.group === 'places') nav.openTarget('location', hit.id)
    else if (hit.group === 'quests') nav.openTarget('quest', hit.id)
    else if (hit.group === 'goals') nav.openTarget('goal', hit.id)
    else if (hit.group === 'talk') nav.openSource({ kind: 'message', sessionId: hit.session_id!, messageId: hit.id, words: ready!.query })
    else { const entry = entries.find((e) => e.id === hit.id); if (entry) edit(entry) }
  }

  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') { e.stopPropagation(); return close() }
    if (e.key === 'Tab') {
      const all = box.current!.querySelectorAll<HTMLElement>('input, button:not([tabindex="-1"])')
      const [first, last] = [all[0], all[all.length - 1]]
      if (e.shiftKey ? document.activeElement === first : document.activeElement === last) { e.preventDefault(); (e.shiftKey ? last : first).focus() }
      return
    }
    if (e.key === 'Enter' && !e.nativeEvent.isComposing && hits[active] && ready?.query === wanted) { e.preventDefault(); return open(hits[active]) }
    const step = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0
    if (!step || hits.length === 0) return
    e.preventDefault()
    const next = (active + step + hits.length) % hits.length
    setActive(next)
    list.current?.querySelector(`#${CSS.escape(`${id}-${next}`)}`)?.scrollIntoView({ block: 'nearest' })
  }

  const label = (hit: SearchHit) => hit.title || (hit.kind ? tr(...KINDS[hit.kind].label) : hit.role === 'user' ? tr('Du sa', 'You said') : tr('Ur berättelsen', 'From the story'))
  const where = (hit: SearchHit) => { const n = hit.session_id && chapterNumber(sessions, hit.session_id); return n ? `${tr('kapitel', 'chapter')} ${n}` : hit.session_id ? tr('den här sessionen', 'this session') : null }

  return createPortal(
    <div className="fixed inset-0 z-[65] flex items-start justify-center bg-black/60 md:p-6 md:pt-[10vh]" onClick={(e) => e.target === e.currentTarget && close()}>
      <div ref={box} role="dialog" aria-modal="true" aria-label={tr('Sök i kampanjen', 'Search the campaign')} onKeyDown={onKey} className="flex h-[var(--app-height,100dvh)] w-full max-w-2xl flex-col border-navy bg-dark-navy shadow-card md:h-auto md:max-h-[70vh] md:rounded-xl md:border">
        <div className="flex items-center gap-2 border-b border-navy px-4 py-2">
          <Search className="h-5 w-5 shrink-0 text-stone" strokeWidth={1.5} aria-hidden="true" />
          <input
            autoFocus
            type="text"
            role="combobox"
            aria-expanded={hits.length > 0}
            aria-controls={`${id}-list`}
            aria-activedescendant={hits.length > 0 ? `${id}-${active}` : undefined}
            aria-label={tr('Sök', 'Search')}
            placeholder={tr('Namn, plats, ledtråd eller ord ur berättelsen', 'A name, place, clue or words from the story')}
            autoComplete="off"
            maxLength={80}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="min-h-11 min-w-0 flex-1 bg-transparent text-lg text-parchment placeholder-mist outline-none"
          />
          {ready?.query !== wanted && wanted.length >= 2 && <Loader2 className="h-4 w-4 animate-spin text-stone" aria-hidden="true" />}
          <button onClick={close} className="-mr-2 rounded-md p-2.5 text-stone hover:text-parchment focus-ring" aria-label={tr('Stäng', 'Close')}><X className="h-5 w-5" strokeWidth={1.5} aria-hidden="true" /></button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-2">
          <div ref={list} role="listbox" id={`${id}-list`} aria-label={tr('Träffar', 'Results')}>
            {SEARCH_GROUPS.filter((g) => hits.some((h) => h.group === g)).map((g) => (
              <div key={g} role="group" aria-labelledby={`${id}-${g}`}>
                <p id={`${id}-${g}`} className="px-3 pb-1 pt-3 text-sm font-semibold text-gold">{tr(...GROUPS[g])}</p>
                {hits.map((hit, i) => hit.group === g && (
                  <div
                    key={hit.id} id={`${id}-${i}`} role="option" aria-selected={i === active}
                    onClick={() => open(hit)} onMouseMove={() => setActive(i)}
                    className={`cursor-pointer rounded-md px-3 py-2 [overflow-wrap:anywhere] ${i === active ? 'bg-navy' : ''}`}
                  >
                    <p className="text-base text-parchment">
                      {label(hit)}
                      {hit.alias && <span className="text-stone"> · {tr('även känd som', 'also known as')} {hit.alias}</span>}
                      {where(hit) && <span className="text-stone"> · {where(hit)}</span>}
                    </p>
                    {hit.excerpt && <p className="line-clamp-2 font-body text-base leading-snug text-parchment-dark">{hit.excerpt}</p>}
                  </div>
                ))}
              </div>
            ))}
          </div>
          <p role="status" className={hits.length > 0 ? 'sr-only' : 'px-3 py-4 text-base text-stone'}>
            {!ready ? tr('Skriv minst två tecken.', 'Type at least two characters.')
              : ready.failed ? tr('Sökningen fungerade inte. Försök igen.', 'The search did not work. Try again.')
              : hits.length === 0 ? tr('Inget du känner till passar in.', 'Nothing you know of matches.')
              : `${hits.length} ${tr('träffar', 'results')}`}
          </p>
        </div>
      </div>
    </div>,
    document.body,
  )
}
