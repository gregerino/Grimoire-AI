import { NotebookPen } from 'lucide-react'
import { NotesTab } from '@/components/campaign/tabs/NotesTab'
import { Button } from '@/components/ui/Button'
import { useJournal } from '@/hooks/useJournal'
import { useLocal } from '@/hooks/useLocal'
import { useTr } from '@/lib/i18n'
import { ENTRY_KINDS, type EntryKind } from '@/lib/journal'
import { KINDS } from '@/lib/journal-labels'
import { NoteCard } from './NoteCard'

type Filter = 'all' | 'pinned' | EntryKind

/** Every note, and the free page that was there before. */
export function NotesView() {
  const tr = useTr()
  const { campaignId, status, entries, compose, reload } = useJournal()
  const [filter, setFilter] = useLocal<Filter>(`${campaignId}:notes-filter`, 'all')
  const [page, setPage] = useLocal(`${campaignId}:free-page`, true)
  const shown = entries
    .filter((e) => filter === 'all' || (filter === 'pinned' ? e.pinned : e.kind === filter))
    .sort((a, b) => Number(b.pinned) - Number(a.pinned))
  const filters: [Filter, string][] = [['all', tr('Alla', 'All')], ...ENTRY_KINDS.map((k): [Filter, string] => [k, tr(...KINDS[k].plural)]), ['pinned', tr('Fästa', 'Pinned')]]

  return (
    <div className="space-y-5">
      {status === 'ready' && (
        <section aria-label={tr('Anteckningar', 'Notes')} className="space-y-3">
          <h3 className="font-display text-xl text-parchment">{tr('Anteckningar', 'Notes')}</h3>
          <Button variant="outline" className="h-11" icon={<NotebookPen className="h-4 w-4" aria-hidden="true" />} onClick={() => compose()}>{tr('Ny anteckning', 'New note')}</Button>
          {entries.length > 0 && (
            <div role="group" aria-label={tr('Visa', 'Show')} className="flex flex-wrap gap-1.5">
              {filters.map(([id, label]) => (
                <button key={id} aria-pressed={filter === id} onClick={() => setFilter(id)} className={`min-h-10 rounded-md border px-3 text-sm focus-ring ${filter === id ? 'border-gold text-parchment' : 'border-navy text-stone hover:text-parchment'}`}>{label}</button>
              ))}
            </div>
          )}
          {shown.length > 0
            ? <div className="divide-y divide-gold/15 border-y border-gold/15">{shown.map((e) => <NoteCard key={e.id} entry={e} />)}</div>
            : <p className="text-base text-stone">{entries.length > 0 ? tr('Inga anteckningar av den här sorten.', 'No notes of this type.') : tr('Markera ord i berättelsen, eller skriv fritt. Anteckningarna är bara dina tills du delar dem.', 'Mark words in the story, or write freely. Notes are only yours until you share them.')}</p>}
        </section>
      )}
      <JournalTrouble status={status} onRetry={() => void reload()} />
      <section>
        <button onClick={() => setPage(!page)} aria-expanded={page} className="mb-2 min-h-10 rounded-sm text-base text-gold underline underline-offset-4 focus-ring">{page ? tr('Dölj den fria sidan', 'Hide the free page') : tr('Visa den fria sidan', 'Show the free page')}</button>
        {page && <NotesTab campaignId={campaignId} compact />}
      </section>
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
