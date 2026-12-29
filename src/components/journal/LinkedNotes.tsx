import { useState } from 'react'
import { Lock, Plus } from 'lucide-react'
import { NoteForm } from '@/components/side/NoteForm'
import { NoteRow } from '@/components/side/NoteRow'
import { useJournal, type DraftKey } from '@/hooks/useJournal'
import { useTr } from '@/lib/i18n'
import { placeIdsOf, type EntryKind } from '@/lib/journal'
import { resolveMerged } from '@/lib/npc-match'

interface Props {
  /** Exactly one of these says what the notes belong to. */
  npcId?: string
  locationId?: string
  questId?: string
  title?: string
  kinds?: EntryKind[]
  max?: number
  /** False when another part of the page has the button. */
  add?: boolean
}

const FIRST = 5

/** The player's notes about one person, place or quest, written and changed where they are read. */
export function LinkedNotes({ npcId, locationId, questId, title, kinds, max = Infinity, add = true }: Props) {
  const tr = useTr()
  const { status, entries, npcs, drafts, here } = useJournal()
  const key: DraftKey = npcId ? `npc:${npcId}` : locationId ? `location:${locationId}` : `quest:${questId}`
  const [adding, setAdding] = useState(0)
  const [all, setAll] = useState(false)
  if (status !== 'ready') return null
  const isPerson = (id: string | null) => { const n = npcs.find((x) => x.id === id); return !!n && resolveMerged(n, npcs).id === npcId }
  const linked = entries
    .filter((e) => !kinds || kinds.includes(e.kind))
    .filter((e) =>
      npcId ? isPerson(e.speaker_npc_id) || e.npc_ids.some(isPerson)
      : locationId ? placeIdsOf(e).includes(locationId)
      : !!questId && e.quest_ids.includes(questId))
    .sort((a, b) => Number(b.pinned) - Number(a.pinned))
    .slice(0, max)
  if (linked.length === 0 && !add) return null
  const shown = all ? linked : linked.slice(0, FIRST)
  const about = npcId ?? locationId
  // Something half-written is shown again when the player comes back.
  const open = add && (adding > 0 || !!drafts[key])

  return (
    <section aria-label={title ?? tr('Mina anteckningar', 'My notes')}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="side-heading">{title ?? tr('Mina anteckningar', 'My notes')}</h3>
        {add && linked.every((e) => e.visibility === 'private') && <span className="inline-flex items-center gap-1.5 text-base text-parchment-dark"><Lock className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />{tr('Bara jag', 'Only me')}</span>}
      </div>
      {shown.length > 0 && (
        <div className={locationId ? 'mt-1 divide-y divide-navy border-b border-navy' : 'mt-2 space-y-1.5'}>
          {shown.map((e) => <div key={e.id} className={locationId ? '' : 'rounded-r-md border-l-[3px] border-gold bg-gold/10 pl-3 pr-1'}><NoteRow entry={e} about={about} bare={locationId ? 'icon' : 'text'} /></div>)}
        </div>
      )}
      {linked.length > FIRST && <button onClick={() => setAll(!all)} className="min-h-11 rounded-sm text-base text-gold underline underline-offset-4 focus-ring">{all ? tr('Visa färre', 'Show fewer') : `${tr('Visa alla', 'Show all')} (${linked.length})`}</button>}
      {open ? (
        <div className="mt-2">
          <NoteForm
            draftKey={key} focus={adding}
            start={{ session_id: here.session_id, world_day: here.world_day, world_hour: here.world_hour, ...(npcId && { npc_ids: [npcId] }), ...(locationId && { location_ids: [locationId] }), ...(questId && { quest_ids: [questId] }) }}
            onSaved={() => setAdding(0)} onCancel={() => setAdding(0)}
          />
        </div>
      ) : add && (
        <button onClick={() => setAdding((n) => n + 1)} className="mt-1 inline-flex min-h-11 items-center gap-2 rounded-sm text-lg text-gold hover:text-gold-light focus-ring">
          <Plus className="h-5 w-5" strokeWidth={1.5} aria-hidden="true" />{tr('Anteckna', 'Take a note')}
        </button>
      )}
    </section>
  )
}
