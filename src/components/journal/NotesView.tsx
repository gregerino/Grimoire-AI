import { useState } from 'react'
import { BookText, NotebookPen, SlidersHorizontal } from 'lucide-react'
import { NotesTab } from '@/components/campaign/tabs/NotesTab'
import { NoteRow } from '@/components/side/NoteRow'
import { Button } from '@/components/ui/Button'
import { useJournal } from '@/hooks/useJournal'
import { useLocal } from '@/hooks/useLocal'
import { useTr } from '@/lib/i18n'
import { ENTRY_KINDS, type EntryKind } from '@/lib/journal'
import { KINDS } from '@/lib/journal-labels'

type Filter = 'all' | 'pinned' | 'shared' | EntryKind
const FIRST = 6

interface Props {
  /** Where there is a panel, the free page is opened in it instead of below the list. */
  onOpenPage?: () => void
}

/** Every note, pinned first and then the newest, and the way to the free page. */
export function NotesView({ onOpenPage }: Props) {
  const tr = useTr()
  const { campaignId, status, entries, compose, reload } = useJournal()
  const [filter, setFilter] = useLocal<Filter>(`${campaignId}:notes-filter`, 'all')
  const [filtering, setFiltering] = useState(filter !== 'all')
  const [all, setAll] = useState(!onOpenPage)
  const [page, setPage] = useLocal(`${campaignId}:free-page`, true)
  const found = entries
    .filter((e) => filter === 'all' || (filter === 'pinned' ? e.pinned : filter === 'shared' ? e.visibility === 'shared' : e.kind === filter))
    .sort((a, b) => Number(b.pinned) - Number(a.pinned))
  const shown = all ? found : found.slice(0, FIRST)
  const filters: [Filter, string][] = [['all', tr('Alla', 'All')], ...ENTRY_KINDS.map((k): [Filter, string] => [k, tr(...KINDS[k].plural)]), ['pinned', tr('Fästa', 'Pinned')], ['shared', tr('Delade', 'Shared')]]
  const link = 'inline-flex min-h-11 items-center gap-2 rounded-sm text-base text-gold underline-offset-4 hover:underline focus-ring'

  return (
    <div className="space-y-4">
      {status === 'ready' && (
        <section aria-label={tr('Mina anteckningar', 'My notes')}>
          <div className="flex flex-wrap items-center justify-between gap-x-3">
            <h3 className="side-heading">{tr('Mina anteckningar', 'My notes')}</h3>
            {entries.length > 1 && (
              <button onClick={() => { setFiltering(!filtering); if (filtering) setFilter('all') }} aria-expanded={filtering} className="inline-flex min-h-10 items-center gap-1.5 rounded-sm text-base text-stone hover:text-gold focus-ring">
                <SlidersHorizontal className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />{tr('Filtrera', 'Filter')}
              </button>
            )}
          </div>
          {!onOpenPage && <Button variant="outline" className="my-2 h-11" icon={<NotebookPen className="h-4 w-4" aria-hidden="true" />} onClick={() => compose()}>{tr('Ny anteckning', 'New note')}</Button>}
          {filtering && (
            <div role="group" aria-label={tr('Visa', 'Show')} className="my-2 flex flex-wrap gap-1.5">
              {filters.map(([id, label]) => (
                <button key={id} aria-pressed={filter === id} onClick={() => setFilter(id)} className={`min-h-10 rounded-md border px-3 text-base focus-ring ${filter === id ? 'border-gold text-parchment' : 'border-navy text-stone hover:text-parchment'}`}>{label}</button>
              ))}
            </div>
          )}
          {shown.length > 0
            ? <div className="divide-y divide-navy border-b border-navy">{shown.map((e) => <NoteRow key={e.id} entry={e} />)}</div>
            : <p className="py-2 text-lg text-stone">{entries.length > 0 ? tr('Inga anteckningar av den här sorten.', 'No notes of this type.') : tr('Inget antecknat än. Skriv ovanför, eller markera ord i berättelsen. Bara du kan läsa, tills du väljer att dela.', 'Nothing noted yet. Write above, or mark words in the story. Only you can read it, until you choose to share.')}</p>}
          <div className="flex flex-wrap gap-x-6">
            {!all && found.length > FIRST && <button onClick={() => setAll(true)} className={link}>{tr('Visa alla', 'Show all')} ({found.length})</button>}
            {onOpenPage && <button onClick={onOpenPage} className={link}><BookText className="h-5 w-5" strokeWidth={1.5} aria-hidden="true" />{tr('Fri sida för längre text', 'Free page for longer text')}</button>}
          </div>
        </section>
      )}
      <JournalTrouble status={status} onRetry={() => void reload()} />
      {onOpenPage && status !== 'ready' && <button onClick={onOpenPage} className={link}><BookText className="h-5 w-5" strokeWidth={1.5} aria-hidden="true" />{tr('Fri sida för längre text', 'Free page for longer text')}</button>}
      {!onOpenPage && (
        <section>
          <button onClick={() => setPage(!page)} aria-expanded={page} className="mb-2 min-h-10 rounded-sm text-base text-gold underline underline-offset-4 focus-ring">{page ? tr('Dölj den fria sidan', 'Hide the free page') : tr('Visa den fria sidan', 'Show the free page')}</button>
          {page && <NotesTab campaignId={campaignId} compact />}
        </section>
      )}
    </div>
  )
}

export function JournalTrouble({ status, onRetry }: { status: string; onRetry: () => void }) {
  const tr = useTr()
  if (status === 'missing') return <p role="alert" className="text-base text-parchment-dark">{tr('Databasen saknar migration 020. Snabbanteckningar och följda uppdrag fungerar när den har körts.', 'The database lacks migration 020. Quick notes and followed quests work once it has been run.')}</p>
  if (status !== 'failed') return null
  return (
    <div role="alert" className="flex flex-wrap items-center gap-3 text-base text-parchment-dark">
      {tr('Dina anteckningar kunde inte hämtas. De finns kvar.', 'Your notes could not be loaded. They are still there.')}
      <Button size="sm" variant="outline" className="h-10" onClick={onRetry}>{tr('Försök igen', 'Try again')}</Button>
    </div>
  )
}
