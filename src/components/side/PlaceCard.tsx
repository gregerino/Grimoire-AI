import { useState, type FormEvent } from 'react'
import { ClipboardCheck, ImageIcon, Loader2, MapPin, Navigation, Pencil, Plus, X } from 'lucide-react'
import { LinkedNotes } from '@/components/journal/LinkedNotes'
import { nameLink } from '@/components/journal/NoteCard'
import { Button } from '@/components/ui/Button'
import { Lightbox } from '@/components/ui/Lightbox'
import { PLACE_STATUS, PLACE_TYPES, placeStatus, placeType } from '@/components/world/place-labels'
import { useJournal } from '@/hooks/useJournal'
import { generateImage } from '@/lib/api'
import { say } from '@/lib/errors'
import { useDateFormat, useTr } from '@/lib/i18n'
import { questStatusLabel } from '@/lib/labels'
import { resolveMerged } from '@/lib/npc-match'
import { metAt, nearby, peopleAt, placeOf } from '@/lib/people'
import { isWithin } from '@/lib/places'
import { supabase } from '@/lib/supabase'
import type { LocationStatus, LocationType, Npc, NpcInteractionLog, WorldLocation } from '@/types/database'
import { Fold, MoreMenu, PersonRow, PlaceFace, PlaceRow, SmallFold } from './parts'
import { inputClass } from './styles'

interface Props {
  place: WorldLocation
  logs: NpcInteractionLog[]
  onChanged: () => void
  /** The scene has moved. */
  onTravelled: () => void
}

/** One place: who is here, what the player has noted, and where it leads. */
export function PlaceCard({ place, logs, onChanged, onTravelled }: Props) {
  const tr = useTr()
  const dates = useDateFormat()
  const { campaignId, campaign, sessionId, npcs, places, quests, nav } = useJournal()
  const [editing, setEditing] = useState(false)
  const [form, setForm] = useState({ name: place.name, description: place.description ?? '', type: place.type, status: place.status })
  const [note, setNote] = useState('')
  const [drawing, setDrawing] = useState(false)
  const [enlarged, setEnlarged] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [peopleOpen, setPeopleOpen] = useState(true)

  const here = isWithin(campaign?.current_location_id, place.id, places)
  const people = peopleAt(place, npcs, places)
  const met = metAt(place, npcs, logs, places)
  /** Someone further in is shown with where. */
  const inside = (n: Npc) => { const at = placeOf(n, places); return at && at.id !== place.id ? at.name : undefined }
  const near = nearby(place, places)
  const theirs = quests.filter((q) => q.target_location_id === place.id || (place.active_quests ?? []).includes(q.id))
  const talks = logs.filter((l) => l.location_id === place.id).sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 12)
  const notes = place.notes ?? []
  const status = placeStatus(place.status)

  const update = async (fields: Partial<WorldLocation>) => {
    const { error: problem } = await supabase.from('world_locations').update(fields).eq('id', place.id)
    setError(problem ? say('saveFailed') : null)
    if (!problem) onChanged()
    return !problem
  }
  const statusFields = (s: LocationStatus) => ({ status: s, discovered: s !== 'undiscovered', visit_count: s === 'visited' ? Math.max(place.visit_count ?? 0, 1) : place.visit_count })
  const save = async (e: FormEvent) => {
    e.preventDefault()
    if (!form.name.trim()) return
    if (await update({ name: form.name.trim(), description: form.description.trim() || null, type: form.type, ...(form.status !== place.status && statusFields(form.status)) })) setEditing(false)
  }
  const travel = async () => {
    const { error: problem } = await supabase.from('campaigns').update({ current_location_id: place.id }).eq('id', campaignId)
    if (problem) return setError(say('saveFailed'))
    await update(statusFields('visited'))
    onTravelled()
  }
  /** Pictures cost money, so one is only made when the player asks for it. */
  const draw = async () => {
    setDrawing(true)
    setError(null)
    const { url } = await generateImage(campaignId, 'location', { name: place.name, description: place.description || '' }, sessionId).catch(() => ({ url: null }))
    if (!url) setError(tr('Bilden kunde inte skapas.', 'The picture could not be created.'))
    else await update({ image_url: url })
    setDrawing(false)
  }

  return (
    <article className="space-y-5" aria-label={place.name}>
      <div>
        <div className="flex flex-wrap items-start gap-x-5 gap-y-3">
          {place.image_url
            ? <button onClick={() => setEnlarged(true)} className="w-full max-w-64 flex-1 basis-40 rounded-md focus-ring" aria-label={tr(`Visa ${place.name} i större format`, `Enlarge ${place.name}`)}><PlaceFace place={place} className="aspect-[13/6] w-full" /></button>
            : <PlaceFace place={place} className="h-14 w-14" />}
          <div className="min-w-0 flex-1 basis-44">
            <div className="flex items-start gap-2">
              <h2 className="side-title min-w-0 flex-1">{place.name}</h2>
              <MoreMenu label={`${tr('Fler åtgärder', 'More actions')}: ${place.name}`} items={[
                ...(campaign?.current_location_id === place.id ? [] : [{ icon: Navigation, label: tr('Res hit', 'Travel here'), onSelect: () => void travel() }]),
                { icon: Pencil, label: tr('Ändra', 'Edit'), onSelect: () => { setForm({ name: place.name, description: place.description ?? '', type: place.type, status: place.status }); setEditing(true) } },
                { icon: ImageIcon, label: place.image_url ? tr('Skapa ny bild', 'Create a new picture') : tr('Skapa bild', 'Create picture'), onSelect: () => void draw(), disabled: drawing },
              ]} />
            </div>
            <p className="mt-1 flex min-h-8 items-center gap-2.5 text-lg text-parchment">
              <span className={`h-3 w-3 shrink-0 rounded-full ${here ? 'bg-forest-light' : status.dot}`} aria-hidden="true" />{here ? tr('Du är här', 'You are here') : tr(...status.label)}
            </p>
            <p className="text-base text-stone">{here ? `${tr(...placeType(place.type).label)} · ${tr(...status.label)}` : tr(...placeType(place.type).label)}</p>
            {drawing && <p role="status" className="flex items-center gap-2 text-base text-stone"><Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />{tr('Skapar bild', 'Creating picture')}</p>}
          </div>
        </div>
        {place.description && !editing && <p className="mt-3 whitespace-pre-line text-lg leading-snug text-parchment [overflow-wrap:anywhere]">{place.description}</p>}
      </div>

      {error && <p role="alert" className="text-base text-blood-light">{error}</p>}

      {editing && (
        <form className="space-y-3 border-t border-navy pt-4" onSubmit={(e) => void save(e)}>
          <label className="block space-y-1 text-base text-stone"><span>{tr('Namn', 'Name')}</span><input required className={inputClass} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
          <label className="block space-y-1 text-base text-stone"><span>{tr('Beskrivning', 'Description')}</span><textarea rows={3} className={`${inputClass} resize-none`} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></label>
          <div className="grid grid-cols-2 gap-3">
            <label className="block space-y-1 text-base text-stone"><span>{tr('Sort', 'Type')}</span>
              <select className={inputClass} value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value as LocationType })}>{Object.entries(PLACE_TYPES).map(([v, { label }]) => <option key={v} value={v}>{tr(...label)}</option>)}</select>
            </label>
            <label className="block space-y-1 text-base text-stone"><span>{tr('Status', 'Status')}</span>
              <select className={inputClass} value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as LocationStatus })}>{Object.entries(PLACE_STATUS).map(([v, { label }]) => <option key={v} value={v}>{tr(...label)}</option>)}</select>
            </label>
          </div>
          <div className="flex gap-2">
            <Button type="submit">{tr('Spara', 'Save')}</Button>
            <Button type="button" variant="ghost" onClick={() => setEditing(false)}>{tr('Avbryt', 'Cancel')}</Button>
          </div>
        </form>
      )}

      <div className="border-b border-navy">
        <Fold title={tr('Personer här', 'People here')} open={peopleOpen} onToggle={() => setPeopleOpen(!peopleOpen)}>
          {people.length > 0
            ? <ul className="divide-y divide-navy">{people.map((n) => <li key={n.id}><PersonRow npc={n} line={inside(n)} onOpen={() => nav.openTarget('npc', n.id)} /></li>)}</ul>
            : <p className="text-base text-stone">{tr('Du vet inte om att någon är här.', 'You know of nobody here.')}</p>}
        </Fold>
      </div>

      <LinkedNotes locationId={place.id} />

      <div className="border-navy [&:not(:empty)]:border-b">
        {near.length > 0 && (
          <SmallFold title={tr('Närliggande platser', 'Nearby places')} icon={MapPin} count={near.length} start={near.length <= 3}>
            <ul className="divide-y divide-navy">{near.map((p) => <li key={p.id}><PlaceRow place={p} plain here={isWithin(campaign?.current_location_id, p.id, places)} onOpen={() => nav.openTarget('location', p.id)} /></li>)}</ul>
          </SmallFold>
        )}
        {theirs.length > 0 && (
          <SmallFold title={tr('Kopplade uppdrag', 'Linked quests')} icon={ClipboardCheck} count={theirs.length}>
            <ul className="space-y-1">{theirs.map((q) => <li key={q.id} className="flex flex-wrap items-center gap-x-3 text-lg"><button onClick={() => nav.openTarget(q.priority === 'personal' ? 'goal' : 'quest', q.id)} className={`${nameLink} min-h-10 [overflow-wrap:anywhere]`}>{q.title}</button><span className="text-base text-stone">{questStatusLabel(q.status, tr)}</span></li>)}</ul>
          </SmallFold>
        )}
        {(met.length > 0 || talks.length > 0) && (
          <SmallFold title={tr('Tidigare möten här', 'Earlier meetings here')} count={talks.length}>
            {met.length > 0 && <ul className="divide-y divide-navy">{met.map((n) => <li key={n.id}><PersonRow npc={n} onOpen={() => nav.openTarget('npc', n.id)} /></li>)}</ul>}
            <ul className="space-y-3 pt-2">
              {talks.map((l) => {
                const row = npcs.find((n) => n.id === l.npc_id)
                return <li key={l.id}><p className="text-lg leading-snug text-parchment">{l.summary}</p><p className="text-base text-stone">{[row && resolveMerged(row, npcs).name, dates.short(l.created_at)].filter(Boolean).join(' · ')}</p></li>
              })}
            </ul>
          </SmallFold>
        )}
        <SmallFold title={tr('Mer om platsen', 'More about the place')} hint={notes.length > 0 ? `${notes.length} ${notes.length === 1 ? tr('kort notering', 'short note') : tr('korta noteringar', 'short notes')}` : undefined}>
          <div className="space-y-4">
            <p className="text-base text-stone">{tr('Besök', 'Visits')}: {place.visit_count ?? 0}{(place.danger_level ?? 0) > 1 && ` · ${tr('Fara', 'Danger')} ${place.danger_level}/5`}</p>
            <section aria-label={tr('Korta noteringar om platsen', 'Short notes on the place')} className="space-y-2">
              <h4 className="text-lg text-parchment">{tr('Korta noteringar om platsen', 'Short notes on the place')}</h4>
              <p className="text-base text-stone">{tr('Äldre noteringar som bara finns här. Spelledaren läser dem inte.', 'Older notes that are only kept here. The game master does not read them.')}</p>
              {notes.length > 0 && (
                <ul className="divide-y divide-navy">
                  {notes.map((text, i) => (
                    <li key={i} className="flex items-start gap-2 py-1.5 text-lg text-parchment">
                      <span className="min-w-0 flex-1 py-1 [overflow-wrap:anywhere]">{text}</span>
                      <button onClick={() => void update({ notes: notes.filter((_, n) => n !== i) })} aria-label={`${tr('Ta bort notering', 'Remove note')}: ${text}`} className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md text-stone hover:text-blood-light focus-ring"><X className="h-4 w-4" aria-hidden="true" /></button>
                    </li>
                  ))}
                </ul>
              )}
              <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (note.trim()) void update({ notes: [...notes, note.trim()] }).then((saved) => saved && setNote('')) }}>
                <input className={inputClass} placeholder={tr('Kort notering', 'Short note')} aria-label={tr('Kort notering', 'Short note')} value={note} onChange={(e) => setNote(e.target.value)} />
                <button type="submit" disabled={!note.trim()} aria-label={tr('Lägg till notering', 'Add note')} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-md border border-navy text-parchment hover:text-gold focus-ring disabled:opacity-40"><Plus className="h-5 w-5" aria-hidden="true" /></button>
              </form>
            </section>
          </div>
        </SmallFold>
      </div>

      {enlarged && place.image_url && <Lightbox src={place.image_url} alt={place.name} label={place.name} onClose={() => setEnlarged(false)} />}
    </article>
  )
}
