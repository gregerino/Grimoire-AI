import { NotebookPen } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { useJournal } from '@/hooks/useJournal'
import { useTr } from '@/lib/i18n'
import type { EntryKind } from '@/lib/journal'
import { resolveMerged } from '@/lib/npc-match'
import { NoteCard } from './NoteCard'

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

/** The player's notes about one person, place or quest. */
export function LinkedNotes({ npcId, locationId, questId, title, kinds, max = 20, add = true }: Props) {
  const tr = useTr()
  const { status, entries, npcs, compose } = useJournal()
  if (status !== 'ready') return null
  const isPerson = (id: string | null) => { const n = npcs.find((x) => x.id === id); return !!n && resolveMerged(n, npcs).id === npcId }
  const linked = entries
    .filter((e) => !kinds || kinds.includes(e.kind))
    .filter((e) =>
      npcId ? isPerson(e.speaker_npc_id) || e.npc_ids.some(isPerson)
      : locationId ? e.location_id === locationId || e.location_ids.includes(locationId)
      : !!questId && e.quest_ids.includes(questId))
    .sort((a, b) => Number(b.pinned) - Number(a.pinned))
  if (linked.length === 0 && !add) return null

  return (
    <section>
      <div className="flex flex-wrap items-center justify-between gap-2">
        {linked.length > 0 && <h4 className="font-display text-lg text-parchment">{title ?? tr('Dina anteckningar', 'Your notes')}</h4>}
        {add && (
          <Button size="sm" variant="ghost" className={`h-10 ${linked.length === 0 ? '-ml-3' : ''}`} icon={<NotebookPen className="h-4 w-4" aria-hidden="true" />}
            onClick={() => compose({ ...(npcId && { npc_ids: [npcId] }), ...(locationId && { location_ids: [locationId] }), ...(questId && { quest_ids: [questId] }) })}>
            {tr('Anteckna', 'Take a note')}
          </Button>
        )}
      </div>
      {linked.length > 0 && <div className="divide-y divide-gold/15">{linked.slice(0, max).map((e) => <NoteCard key={e.id} entry={e} />)}</div>}
    </section>
  )
}
