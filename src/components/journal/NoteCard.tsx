import type { ReactNode } from 'react'
import { MessageSquareText, Pencil, Pin, PinOff } from 'lucide-react'
import { useJournal } from '@/hooks/useJournal'
import { useTr } from '@/lib/i18n'
import { sourceOf, type JournalEntry } from '@/lib/journal'
import { CERTAIN, dayLabel, KINDS, summaryOf, VISIBLE } from '@/lib/journal-labels'
import { chapterNumber } from '@/lib/now'
import { resolveMerged } from '@/lib/npc-match'

const action = 'inline-flex min-h-10 items-center gap-1.5 rounded-sm text-sm text-stone hover:text-gold focus-ring'
export const nameLink = 'rounded-sm text-left text-parchment underline decoration-gold/60 underline-offset-4 hover:text-gold focus-ring'

/** One note, the same wherever it is shown. */
export function NoteCard({ entry }: { entry: JournalEntry }) {
  const tr = useTr()
  const { npcs, places, quests, sessions, entries, nav, edit, change } = useJournal()
  const kind = KINDS[entry.kind]
  const certain = entry.certainty && CERTAIN[entry.certainty]
  const Icon = certain ? certain.icon : kind.icon
  const { icon: Eye, label: visible } = VISIBLE[entry.visibility]
  const source = sourceOf(entry)
  const person = (id: string) => { const n = npcs.find((x) => x.id === id); return n ? resolveMerged(n, npcs) : null }
  const speaker = entry.speaker_npc_id ? person(entry.speaker_npc_id) : null
  const place = places.find((p) => p.id === entry.location_id)
  const number = entry.session_id ? chapterNumber(sessions, entry.session_id) : null
  const people = [...new Map(entry.npc_ids.flatMap((id) => { const n = person(id); return n ? [[n.id, n] as const] : [] })).values()]
  const links: { key: string; name: string; open: () => void }[] = [
    ...people.map((n) => ({ key: n.id, name: n.name, open: () => nav.openTarget('npc', n.id) })),
    ...places.filter((p) => entry.location_ids.includes(p.id)).map((p) => ({ key: p.id, name: p.name, open: () => nav.openTarget('location', p.id) })),
    ...quests.filter((q) => entry.quest_ids.includes(q.id)).map((q) => ({ key: q.id, name: q.title, open: () => nav.openTarget(q.priority === 'personal' ? 'goal' : 'quest', q.id) })),
  ]
  // A contradiction is shown from both notes.
  const against = entries.filter((e) => e.id !== entry.id && (entry.conflict_ids.includes(e.id) || e.conflict_ids.includes(entry.id)))
  const meta: ReactNode[] = [
    <span key="kind" className="inline-flex items-center gap-1 text-gold"><Icon className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />{certain ? `${tr(...certain.label)}` : tr(...kind.label)}</span>,
    ...(place ? [place.name] : []),
    ...(entry.world_day != null ? [dayLabel(entry.world_day, null, tr)] : []),
    ...(entry.pinned ? [<span key="pin" className="inline-flex items-center gap-1"><Pin className="h-3.5 w-3.5 fill-current" aria-hidden="true" />{tr('Fäst', 'Pinned')}</span>] : []),
  ]

  return (
    <article className="space-y-1.5 py-4 [overflow-wrap:anywhere]" data-entry={entry.id}>
      <p className="flex flex-wrap items-center gap-x-1.5 text-sm text-stone">
        {meta.map((m, i) => <span key={i} className="inline-flex items-center gap-1.5">{i > 0 && <span aria-hidden="true">·</span>}{m}</span>)}
      </p>
      {entry.quote && <blockquote className="line-clamp-6 whitespace-pre-line border-l-2 border-gold/50 pl-3 font-body text-lg italic leading-snug text-parchment-dark">{entry.quote}</blockquote>}
      {entry.comment && <p className="whitespace-pre-line font-body text-lg leading-snug text-parchment">{entry.comment}</p>}
      {(entry.source_kind || speaker) && (
        <p className="text-sm text-stone">
          {tr('Källa', 'Source')}: {[
            speaker && `${tr('enligt', 'according to')} ${speaker.name}`,
            entry.source_kind && (source ? (number ? `${tr('kapitel', 'chapter')} ${number}` : tr('samtalet', 'the conversation')) : tr('finns inte längre', 'no longer exists')),
          ].filter(Boolean).join(', ')}
        </p>
      )}
      {links.length > 0 && (
        <p className="flex flex-wrap gap-x-3 gap-y-1 text-base">
          {links.map((l) => <button key={l.key} onClick={l.open} className={nameLink}>{l.name}</button>)}
        </p>
      )}
      {against.map((e) => (
        <p key={e.id} className="text-sm text-stone">{tr('Säger emot', 'Contradicts')}: <button onClick={() => edit(e)} className={nameLink}>{summaryOf(e)}</button></p>
      ))}
      <div className="flex flex-wrap items-center gap-x-4">
        {source && (entry.source_kind || number) && (
          <button onClick={() => nav.openSource(source)} className={action}>
            <MessageSquareText className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />{entry.source_kind === 'message' ? tr('Visa samtalet', 'Show the conversation') : tr('Visa kapitlet', 'Show the chapter')}
          </button>
        )}
        <button onClick={() => edit(entry)} className={action} aria-label={`${tr('Ändra', 'Edit')}: ${summaryOf(entry)}`}><Pencil className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />{tr('Ändra', 'Edit')}</button>
        <button onClick={() => void change(entry, { pinned: !entry.pinned })} className={action} aria-label={`${entry.pinned ? tr('Lossa', 'Unpin') : tr('Fäst', 'Pin')}: ${summaryOf(entry)}`}>
          {entry.pinned ? <PinOff className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" /> : <Pin className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />}{entry.pinned ? tr('Lossa', 'Unpin') : tr('Fäst', 'Pin')}
        </button>
        <span className={`ml-auto inline-flex items-center gap-1 text-sm ${entry.visibility === 'shared' ? 'text-gold' : 'text-stone'}`}><Eye className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />{tr(...visible)}</span>
      </div>
    </article>
  )
}
