import { useState } from 'react'
import { ChevronUp, Pencil, Pin, Share2 } from 'lucide-react'
import { NoteCard } from '@/components/journal/NoteCard'
import { editKey, useJournal } from '@/hooks/useJournal'
import { useTr } from '@/lib/i18n'
import { placeIdsOf, type JournalEntry } from '@/lib/journal'
import { CERTAIN, dayLabel, KINDS, summaryOf } from '@/lib/journal-labels'
import { resolveMerged } from '@/lib/npc-match'
import { NoteForm } from './NoteForm'

interface Props {
  entry: JournalEntry
  /** The person or place the list is about, which then goes without saying. */
  about?: string
  /** On a card: only the words, and what sets the note apart. The day and links are in the whole note. */
  bare?: 'icon' | 'text'
  /** Shown whole from the start. */
  open?: boolean
  /** Ready to be changed from the start. */
  editing?: boolean
}

/** One note in a list: a line that opens to the whole note, and is changed where it stands. */
export function NoteRow({ entry, about, bare, open: opened = false, editing: started = false }: Props) {
  const tr = useTr()
  const { drafts, npcs, places } = useJournal()
  const [open, setOpen] = useState(opened)
  // A change that was never saved is still being made.
  const [editing, setEditing] = useState(started || !!drafts[editKey(entry.id)])

  if (editing) return (
    <article data-entry={entry.id} className="py-3">
      <NoteForm draftKey={editKey(entry.id)} start={entry} entry={entry} focus={1} onSaved={() => setEditing(false)} onCancel={() => setEditing(false)} />
    </article>
  )
  if (open) return (
    <div>
      <NoteCard entry={entry} onEdit={() => setEditing(true)} />
      {!opened && (
        <button onClick={() => setOpen(false)} className="-mt-2 mb-2 inline-flex min-h-10 items-center gap-1 rounded-sm text-base text-stone hover:text-gold focus-ring">
          <ChevronUp className="h-4 w-4" aria-hidden="true" />{tr('Visa mindre', 'Show less')}
        </button>
      )}
    </div>
  )

  const certain = entry.certainty && CERTAIN[entry.certainty]
  const kind = KINDS[entry.kind]
  const Icon = entry.pinned ? Pin : certain ? certain.icon : kind.icon
  // A plain note says nothing about its type. The rest do, so a theory is never taken for a fact.
  const type = certain ? tr(...certain.label) : entry.kind !== 'note' ? tr(...kind.label) : null
  const names = [
    ...placeIdsOf(entry).filter((x) => x !== about).flatMap((x) => places.find((p) => p.id === x)?.name ?? []),
    ...new Set(entry.npc_ids.flatMap((x) => { const n = npcs.find((y) => y.id === x); const kept = n && resolveMerged(n, npcs); return kept && kept.id !== about ? [kept.name] : [] })),
  ]
  const meta = [entry.world_day != null && dayLabel(entry.world_day, null, tr), names[0]].filter(Boolean).join(' · ')
  return (
    <article data-entry={entry.id} className="@container group flex items-start">
      <button onClick={() => setOpen(true)} aria-expanded={false} className="flex min-h-12 min-w-0 flex-1 flex-wrap items-start gap-x-3 rounded-sm py-3 text-left focus-ring">
        {(bare !== 'text' || type || entry.pinned) && <Icon className={`mt-1 h-5 w-5 shrink-0 ${entry.pinned ? 'text-gold' : 'text-parchment-dark'}`} strokeWidth={1.5} aria-hidden="true" />}
        <span className="min-w-0 flex-1 basis-40">
          <span className={`line-clamp-3 whitespace-pre-line text-lg leading-snug text-parchment [overflow-wrap:anywhere] group-hover:text-gold ${entry.comment.trim() ? '' : 'italic'}`}>
            {entry.pinned && <span className="sr-only">{tr('Fäst', 'Pinned')}. </span>}{entry.comment.trim() || entry.quote}
          </span>
          {(type || entry.visibility === 'shared' || (!bare && names.length > 1)) && (
            <span className="mt-0.5 flex flex-wrap items-center gap-x-2 text-base text-stone">
              {type && <span className="text-gold">{type}</span>}
              {entry.visibility === 'shared' && <span className="inline-flex items-center gap-1 text-gold"><Share2 className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />{tr('Delad med spelledaren', 'Shared with the game master')}</span>}
              {!bare && names.length > 1 && <span>{names.slice(1).join(', ')}</span>}
            </span>
          )}
        </span>
        {meta && !bare && <span className="ml-8 max-w-full truncate pt-0.5 text-base text-parchment-dark @min-[26rem]:ml-0 @min-[26rem]:max-w-[45%]">{meta}</span>}
      </button>
      <button onClick={() => setEditing(true)} aria-label={`${tr('Ändra', 'Edit')}: ${summaryOf(entry)}`} className="flex h-12 w-10 shrink-0 items-center justify-center rounded-sm text-stone hover:text-gold focus-ring">
        <Pencil className="h-[1.125rem] w-[1.125rem]" strokeWidth={1.5} aria-hidden="true" />
      </button>
    </article>
  )
}
