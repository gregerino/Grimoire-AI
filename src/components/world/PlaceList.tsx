import { useMemo, useState, type FormEvent } from 'react'
import { MapPin, Plus, Search, SlidersHorizontal, X } from 'lucide-react'
import Fuse from 'fuse.js'
import { PlaceRow } from '@/components/side/parts'
import { inputClass } from '@/components/side/styles'
import { Button } from '@/components/ui/Button'
import { EmptyState } from '@/components/ui/EmptyState'
import { say } from '@/lib/errors'
import { useTr } from '@/lib/i18n'
import { supabase } from '@/lib/supabase'
import { useWorldStore } from '@/stores/worldStore'
import type { LocationStatus, LocationType, WorldLocation } from '@/types/database'
import { PLACE_STATUS, PLACE_TYPES } from './place-labels'

interface Props {
  campaignId: string
  places: WorldLocation[]
  hereId: string | null
  /** Places found after this time are marked as new. */
  newSince?: string | null
  onOpen: (id: string) => void
  onChanged: () => void
}

const TYPE_FILTERS: (LocationType | 'all')[] = ['all', ...(Object.keys(PLACE_TYPES) as LocationType[])]
const STATUS_FILTERS: (LocationStatus | 'all')[] = ['all', 'visited', 'known', 'undiscovered', 'completed']
const chip = (on: boolean) => `min-h-10 rounded-md border px-3 text-base focus-ring ${on ? 'border-gold text-parchment' : 'border-navy text-stone hover:text-parchment'}`
const emptyForm = { name: '', type: 'city' as LocationType, description: '' }
const been = (l: WorldLocation) => Number(l.status === 'visited' || l.status === 'completed')

/** Every place the player knows, with search, filters and a way to add one. */
export function PlaceList({ campaignId, places, hereId, newSince, onOpen, onChanged }: Props) {
  const tr = useTr()
  const { search, setSearch, filterType, setFilterType, filterStatus, setFilterStatus } = useWorldStore()
  const active = Number(filterType !== 'all') + Number(filterStatus !== 'all')
  const [filtering, setFiltering] = useState(active > 0)
  const [showForm, setShowForm] = useState(false)
  const [form, setForm] = useState(emptyForm)
  const [failed, setFailed] = useState(false)

  const shown = useMemo(() => {
    const found = search.trim() ? new Fuse(places, { keys: ['name', 'description', 'terrain'], threshold: 0.3 }).search(search).map((r) => r.item) : places
    return found
      .filter((l) => filterType === 'all' || l.type === filterType)
      // Undiscovered places are only listed when the player asks for them.
      .filter((l) => (filterStatus === 'all' ? l.status !== 'undiscovered' && l.discovered : l.status === filterStatus))
      // Here first, then the places visited most recently, before those only heard of.
      .sort((a, b) => Number(b.id === hereId) - Number(a.id === hereId) || been(b) - been(a) || (b.updated_at ?? '').localeCompare(a.updated_at ?? ''))
  }, [places, search, filterType, filterStatus, hereId])

  const add = async (e: FormEvent) => {
    e.preventDefault()
    if (!form.name.trim()) return
    const { error } = await supabase.from('world_locations').insert({ campaign_id: campaignId, name: form.name.trim(), type: form.type, description: form.description || null, status: 'known', discovered: true })
    setFailed(!!error)
    if (error) return
    setForm(emptyForm)
    setShowForm(false)
    onChanged()
  }

  return (
    <div className="space-y-4">
      {failed && <p role="alert" className="text-base text-blood-light">{say('saveFailed')}</p>}
      {places.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-0 flex-1 basis-40">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone" aria-hidden="true" />
            <input type="search" className={`${inputClass} pl-9`} placeholder={tr('Sök plats', 'Search places')} aria-label={tr('Sök plats', 'Search places')} value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
          <button onClick={() => setFiltering(!filtering)} aria-expanded={filtering} className={`inline-flex items-center gap-2 ${chip(active > 0)}`}>
            <SlidersHorizontal className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />{tr('Filtrera', 'Filter')}{active > 0 && ` (${active})`}
          </button>
          <Button size="sm" variant="outline" className="h-10" onClick={() => setShowForm(!showForm)} aria-expanded={showForm} icon={showForm ? <X className="h-4 w-4" aria-hidden="true" /> : <Plus className="h-4 w-4" aria-hidden="true" />}>
            {showForm ? tr('Avbryt', 'Cancel') : tr('Lägg till', 'Add')}
          </Button>
        </div>
      )}
      {filtering && places.length > 0 && (
        <div className="space-y-3">
          <div role="group" aria-label={tr('Sort', 'Type')} className="flex flex-wrap gap-1.5">
            {TYPE_FILTERS.map((x) => <button key={x} aria-pressed={filterType === x} onClick={() => setFilterType(x)} className={chip(filterType === x)}>{x === 'all' ? tr('Alla', 'All') : tr(...PLACE_TYPES[x].label)}</button>)}
          </div>
          <div role="group" aria-label={tr('Status', 'Status')} className="flex flex-wrap gap-1.5">
            {STATUS_FILTERS.map((x) => <button key={x} aria-pressed={filterStatus === x} onClick={() => setFilterStatus(x)} className={chip(filterStatus === x)}>{x === 'all' ? tr('Alla kända', 'All known') : tr(...PLACE_STATUS[x].label)}</button>)}
          </div>
        </div>
      )}
      {showForm && (
        <form onSubmit={(e) => void add(e)} className="space-y-3">
          <input className={inputClass} placeholder={tr('Platsnamn', 'Name of the place')} aria-label={tr('Platsnamn', 'Name of the place')} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
          <textarea className={`${inputClass} resize-none`} rows={2} placeholder={tr('Beskrivning', 'Description')} aria-label={tr('Beskrivning', 'Description')} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
          <div className="flex items-center gap-3">
            <select className={`${inputClass} !w-auto`} aria-label={tr('Sort', 'Type')} value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value as LocationType })}>
              {Object.entries(PLACE_TYPES).map(([value, { label }]) => <option key={value} value={value}>{tr(...label)}</option>)}
            </select>
            <Button type="submit">{tr('Spara', 'Save')}</Button>
          </div>
        </form>
      )}
      {places.length === 0 ? !showForm && (
        <EmptyState
          icon={<MapPin className="h-10 w-10" strokeWidth={1.25} />}
          title={tr('Inga platser än', 'No places yet')}
          description={tr('Platser du besöker eller hör talas om hamnar här. Du kan också lägga till egna.', 'Places you visit or hear about appear here. You can also add your own.')}
          cta={tr('Lägg till plats', 'Add a place')}
          onAction={() => setShowForm(true)}
        />
      ) : shown.length === 0 ? (
        <p className="py-2 text-base text-stone">{tr('Ingen plats passar in på sökningen.', 'No place matches the search.')}</p>
      ) : (
        <ul className="divide-y divide-navy">
          {shown.map((p) => <li key={p.id}><PlaceRow place={p} here={p.id === hereId} isNew={!!newSince && p.created_at >= newSince} onOpen={() => onOpen(p.id)} /></li>)}
        </ul>
      )}
    </div>
  )
}
