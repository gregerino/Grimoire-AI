import { useState, useEffect, useMemo } from 'react'
import {
  Search, X, SlidersHorizontal, Plus, MapPin, Users, ScrollText,
  Pencil, StickyNote, Eye, Image, Loader2, Navigation, Maximize2,
  Castle, Swords, TreePine, Landmark, Waves, Shield, Church, Home,
  Mountain, Building2, Moon, Sun,
} from 'lucide-react'
import { Lightbox } from '@/components/ui/Lightbox'
import Fuse from 'fuse.js'
import { supabase } from '@/lib/supabase'
import { useWorldStore } from '@/stores/worldStore'
import { useTimeStore } from '@/stores/timeStore'
import { useRealtimeTable } from '@/hooks/useRealtimeTable'
import { generateImage } from '@/lib/api'
import { useTr } from '@/lib/i18n'
import { dispositionLabel, questStatusLabel } from '@/lib/labels'
import { LinkedNotes } from '@/components/journal/LinkedNotes'
import { nameLink } from '@/components/journal/NoteCard'
import { useJournal } from '@/hooks/useJournal'
import { resolveMerged } from '@/lib/npc-match'
import { Badge } from '@/components/ui/Badge'
import { EmptyState } from '@/components/ui/EmptyState'
import type { WorldLocation, LocationType, LocationStatus, Npc, Quest } from '@/types/database'

type Label = [sv: string, en: string]

interface Props {
  campaignId: string
  sessionId: string | null
  /** Places found after this time are marked as new. */
  newSince?: string | null
}

const TYPE_CONFIG: Record<LocationType, { icon: typeof Castle; label: Label }> = {
  city: { icon: Castle, label: ['Stad', 'City'] },
  dungeon: { icon: Swords, label: ['Grotta', 'Dungeon'] },
  forest: { icon: TreePine, label: ['Skog', 'Forest'] },
  ruin: { icon: Landmark, label: ['Ruin', 'Ruin'] },
  sea: { icon: Waves, label: ['Hav', 'Sea'] },
  fort: { icon: Shield, label: ['Fästning', 'Fort'] },
  temple: { icon: Church, label: ['Tempel', 'Temple'] },
  village: { icon: Home, label: ['By', 'Village'] },
  region: { icon: Mountain, label: ['Region', 'Region'] },
  wilderness: { icon: TreePine, label: ['Vildmark', 'Wilderness'] },
  building: { icon: Building2, label: ['Byggnad', 'Building'] },
}

const STATUS_CONFIG: Record<LocationStatus, { color: string; dot: string; label: Label; variant: 'default' | 'gold' | 'success' | 'mystic' }> = {
  undiscovered: { color: 'text-gray-500', dot: 'bg-gray-500', label: ['Ej upptäckt', 'Undiscovered'], variant: 'default' },
  known: { color: 'text-amber-400', dot: 'bg-amber-400', label: ['Känd', 'Known'], variant: 'gold' },
  visited: { color: 'text-blue-400', dot: 'bg-blue-400', label: ['Besökt', 'Visited'], variant: 'mystic' },
  completed: { color: 'text-green-400', dot: 'bg-green-400', label: ['Avslutad', 'Completed'], variant: 'success' },
}

const TYPE_FILTERS: (LocationType | 'all')[] = ['all', 'city', 'dungeon', 'forest', 'ruin', 'fort', 'temple', 'village', 'sea']
const STATUS_FILTERS: (LocationStatus | 'all')[] = ['all', 'visited', 'known', 'undiscovered', 'completed']

const chip = (on: boolean) => `min-h-10 rounded-md border px-3 text-sm focus-ring ${on ? 'border-gold text-parchment' : 'border-navy text-stone hover:text-parchment'}`

function isDayTime(hour: number): boolean {
  return hour >= 6 && hour < 20
}

export function LocationList({ campaignId, sessionId, newSince }: Props) {
  const tr = useTr()
  const { locations, setLocations, currentLocationId, selectedLocationId, setSelectedLocationId, search, setSearch, filterType, setFilterType, filterStatus, setFilterStatus } = useWorldStore()
  const worldTime = useTimeStore((s) => s.worldTime)
  const { rows } = useRealtimeTable<WorldLocation>({ table: 'world_locations', campaignId })
  const { rows: npcs } = useRealtimeTable<Npc>({ table: 'npcs', campaignId })
  const { rows: quests } = useRealtimeTable<Quest>({ table: 'quests', campaignId })
  const [showFilters, setShowFilters] = useState(false)
  const activeFilters = Number(filterType !== 'all') + Number(filterStatus !== 'all')
  const [showForm, setShowForm] = useState(false)
  const [form, setForm] = useState({ name: '', type: 'city' as LocationType, description: '' })
  const [generatingImage, setGeneratingImage] = useState<string | null>(null)

  useEffect(() => {
    setLocations(rows)
  }, [rows, setLocations])

  const fuse = useMemo(
    () => new Fuse(locations, { keys: ['name', 'description', 'terrain'], threshold: 0.3 }),
    [locations],
  )

  const filtered = useMemo(() => {
    let result = search.trim() ? fuse.search(search).map((r) => r.item) : locations
    if (filterType !== 'all') {
      result = result.filter((l) => l.type === filterType)
    }
    // Undiscovered places are only listed when the player asks for them.
    result = result.filter((l) => (filterStatus === 'all' ? l.status !== 'undiscovered' : l.status === filterStatus))
    return [...result].sort((a, b) => {
      if (a.id === currentLocationId) return -1
      if (b.id === currentLocationId) return 1
      // Then the places visited most recently, before those only heard of.
      const been = (l: WorldLocation) => Number(l.status === 'visited' || l.status === 'completed')
      return been(b) - been(a) || b.updated_at.localeCompare(a.updated_at)
    })
  }, [locations, search, filterType, filterStatus, fuse, currentLocationId])

  const selectedLocation = selectedLocationId ? locations.find((l) => l.id === selectedLocationId) : null

  function getNpcsAtLocation(loc: WorldLocation): Npc[] {
    return npcs.filter((n) => !n.merged_into && (n.location_id === loc.id || loc.npcs.some((id) => id === n.id || npcs.some((m) => m.id === id && resolveMerged(m, npcs).id === n.id))))
  }

  function getQuestsAtLocation(loc: WorldLocation): Quest[] {
    return quests.filter((q) => q.target_location_id === loc.id || loc.active_quests.includes(q.id))
  }

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!form.name.trim()) return
    await supabase.from('world_locations').insert({
      campaign_id: campaignId,
      name: form.name,
      type: form.type,
      description: form.description || null,
      status: 'known',
      discovered: true,
    })
    setForm({ name: '', type: 'city', description: '' })
    setShowForm(false)
  }

  const handleUpdateStatus = async (loc: WorldLocation, status: LocationStatus) => {
    await supabase.from('world_locations').update({
      status,
      discovered: status !== 'undiscovered',
      visit_count: status === 'visited' ? Math.max(loc.visit_count, 1) : loc.visit_count,
    }).eq('id', loc.id)
  }

  const handleSaveField = async (loc: WorldLocation, field: string, value: string) => {
    await supabase.from('world_locations').update({ [field]: value }).eq('id', loc.id)
  }

  const handleAddNote = async (loc: WorldLocation, note: string) => {
    const notes = [...(loc.notes || []), note]
    await supabase.from('world_locations').update({ notes }).eq('id', loc.id)
  }

  const handleRemoveNote = async (loc: WorldLocation, idx: number) => {
    const notes = (loc.notes || []).filter((_, i) => i !== idx)
    await supabase.from('world_locations').update({ notes }).eq('id', loc.id)
  }

  async function handleGenerateImage(location: WorldLocation) {
    setGeneratingImage(location.id)
    try {
      const result = await generateImage(campaignId, 'location', {
        name: location.name,
        description: location.description || '',
      }, sessionId)
      if (result.url) {
        useWorldStore.getState().updateLocation(location.id, { image_url: result.url })
      }
    } catch (err) {
      console.error('Failed to generate location image:', err)
    } finally {
      setGeneratingImage(null)
    }
  }

  const handleTravel = async (loc: WorldLocation) => {
    const { error } = await supabase.from('campaigns').update({ current_location_id: loc.id }).eq('id', campaignId)
    if (error) return
    useWorldStore.getState().setCurrentLocationId(loc.id)
    await handleUpdateStatus(loc, 'visited')
  }

  const inputClass = 'w-full rounded-lg border border-navy bg-midnight px-3 py-2 text-sm text-parchment placeholder-gray-600 outline-none focus:border-gold/40 transition-colors'

  if (selectedLocation) {
    return (
      <LocationDetail
        location={selectedLocation}
        isCurrent={selectedLocation.id === currentLocationId}
        isDay={isDayTime(worldTime.hour)}
        npcs={getNpcsAtLocation(selectedLocation)}
        quests={getQuestsAtLocation(selectedLocation)}
        generatingImage={generatingImage === selectedLocation.id}
        onBack={() => setSelectedLocationId(null)}
        onUpdateStatus={handleUpdateStatus}
        onSaveField={handleSaveField}
        onAddNote={handleAddNote}
        onRemoveNote={handleRemoveNote}
        onGenerateImage={() => handleGenerateImage(selectedLocation)}
        onTravel={() => handleTravel(selectedLocation)}
      />
    )
  }

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-medium text-gray-500">{tr('Kända platser', 'Known places')}: {locations.filter((l) => l.status !== 'undiscovered').length}</h3>
          <button
            onClick={() => setShowForm(!showForm)}
            className="inline-flex items-center gap-1 rounded-lg bg-gold/10 px-3 py-1.5 text-xs font-medium text-gold hover:bg-gold/20 transition-colors"
          >
            {showForm ? <X className="h-3 w-3" /> : <Plus className="h-3 w-3" />}
            {showForm ? tr('Avbryt', 'Cancel') : tr('Lägg till', 'Add')}
          </button>
        </div>

        {/* Search */}
        {locations.length > 0 && (
          <div className="relative">
            <Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-gray-600" aria-hidden="true" />
            <input
              type="text"
              className={inputClass + ' pl-9'}
              placeholder={tr('Sök plats', 'Search places')}
              aria-label={tr('Sök plats', 'Search places')}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            {search && (
              <button
                onClick={() => setSearch('')}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-600 hover:text-gray-400 focus-ring"
                aria-label={tr('Rensa sökning', 'Clear search')}
              >
                <X className="h-3 w-3" aria-hidden="true" />
              </button>
            )}
          </div>
        )}

        {locations.length > 0 && (
          <button onClick={() => setShowFilters(!showFilters)} aria-expanded={showFilters} className={`inline-flex min-h-10 items-center gap-2 self-start rounded-md border px-3 text-sm focus-ring ${activeFilters ? 'border-gold text-parchment' : 'border-navy text-stone hover:text-parchment'}`}>
            <SlidersHorizontal className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />{tr('Filtrera', 'Filter')}{activeFilters > 0 && ` (${activeFilters})`}
          </button>
        )}
        {showFilters && locations.length > 0 && (
          <div className="space-y-3">
            <div role="group" aria-label={tr('Sort', 'Type')} className="flex flex-wrap gap-1.5">
              {TYPE_FILTERS.map((x) => (
                <button key={x} aria-pressed={filterType === x} onClick={() => setFilterType(x)} className={chip(filterType === x)}>{x === 'all' ? tr('Alla', 'All') : tr(...TYPE_CONFIG[x].label)}</button>
              ))}
            </div>
            <div role="group" aria-label={tr('Status', 'Status')} className="flex flex-wrap gap-1.5">
              {STATUS_FILTERS.map((x) => (
                <button key={x} aria-pressed={filterStatus === x} onClick={() => setFilterStatus(x)} className={chip(filterStatus === x)}>{x === 'all' ? tr('Alla kända', 'All known') : tr(...STATUS_CONFIG[x].label)}</button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Add form */}
      {showForm && (
        <form onSubmit={handleAdd} className="space-y-3 rounded-xl border border-navy bg-dark-navy p-4">
          <input className={inputClass} placeholder={tr('Platsnamn', 'Name of the place')} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
          <select className={inputClass + ' w-auto'} value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value as LocationType })}>
            {Object.entries(TYPE_CONFIG).map(([value, { label }]) => (
              <option key={value} value={value}>{tr(...label)}</option>
            ))}
          </select>
          <textarea className={inputClass + ' resize-none'} rows={2} placeholder={tr('Beskrivning', 'Description')} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
          <button type="submit" className="rounded-lg bg-gold px-4 py-2 text-sm font-medium text-dark-navy hover:bg-gold-light transition-colors">{tr('Lägg till', 'Add')}</button>
        </form>
      )}

      {/* Location cards */}
      {locations.length === 0 ? (
        <EmptyState
          icon={<MapPin className="h-10 w-10" />}
          title={tr('Inga platser än', 'No places yet')}
          description={tr('Platser du besöker eller hör talas om hamnar här. Du kan också lägga till egna.', 'Places you visit or hear about appear here. You can also add your own.')}
          cta={tr('Lägg till plats', 'Add a place')}
          onAction={() => setShowForm(true)}
        />
      ) : filtered.length === 0 ? (
        <p className="py-4 text-center text-sm text-gray-600">{tr('Ingen plats passar in på sökningen.', 'No place matches the search.')}</p>
      ) : (
        <div className="space-y-2">
          {filtered.map((loc) => (
            <LocationCard
              key={loc.id}
              location={loc}
              isCurrent={loc.id === currentLocationId}
              isNew={!!newSince && loc.created_at >= newSince}
              isDay={isDayTime(worldTime.hour)}
              npcCount={getNpcsAtLocation(loc).length}
              questCount={getQuestsAtLocation(loc).length}
              onClick={() => setSelectedLocationId(loc.id)}
            />
          ))}
        </div>
      )}
    </div>
  )
}

function LocationCard({
  location,
  isCurrent,
  isNew,
  isDay,
  npcCount,
  questCount,
  onClick,
}: {
  location: WorldLocation
  isCurrent: boolean
  isNew: boolean
  isDay: boolean
  npcCount: number
  questCount: number
  onClick: () => void
}) {
  const tr = useTr()
  const typeConf = TYPE_CONFIG[location.type] || TYPE_CONFIG.building
  const statusConf = STATUS_CONFIG[location.status] || STATUS_CONFIG.undiscovered
  const Icon = typeConf.icon

  return (
    <div
      onClick={onClick}
      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onClick() } }}
      role="button"
      tabIndex={0}
      className={`group cursor-pointer rounded-md border bg-midnight/40 p-3 focus-ring transition-all hover:border-gold/20 hover:shadow-card-hover ${
        isCurrent ? 'border-gold/30' : 'border-navy'
      }`}
    >
      <div className="flex items-start gap-3">
        {/* Type icon */}
        <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-navy bg-midnight ${statusConf.color}`}>
          <Icon className="h-5 w-5" />
        </div>

        {/* Info */}
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className={`h-2 w-2 shrink-0 rounded-full ${statusConf.dot}`} />
            <span className="min-w-0 font-medium text-parchment [overflow-wrap:anywhere]">{location.name}</span>
            {isCurrent && (
              <span className="shrink-0 rounded bg-gold/20 px-1.5 py-0.5 text-xs font-medium text-gold">
                {tr('Här', 'Here')}
              </span>
            )}
            {isNew && <span className="shrink-0 rounded border border-gold/50 px-1.5 text-xs text-gold">{tr('Ny', 'New')}</span>}
          </div>

          <div className="mt-0.5 flex items-center gap-1.5 text-xs text-gray-500">
            <span>{tr(...typeConf.label)}</span>
            {location.description && (
              <>
                <span className="text-gray-700">·</span>
                <span className="truncate">{location.description.slice(0, 40)}{location.description.length > 40 ? '…' : ''}</span>
              </>
            )}
          </div>
        </div>

        {/* Day/night indicator */}
        <span className="shrink-0 text-sm" title={isDay ? tr('Dag', 'Day') : tr('Natt', 'Night')}>
          {isDay ? <Sun className="h-4 w-4 text-stone" strokeWidth={1.5} /> : <Moon className="h-4 w-4 text-stone" strokeWidth={1.5} />}
        </span>
      </div>

      {/* Footer */}
      <div className="mt-2 flex items-center gap-2">
        <Badge variant={statusConf.variant} size="sm" dot>{tr(...statusConf.label)}</Badge>
        {npcCount > 0 && (
          <span className="flex items-center gap-0.5 text-xs text-gray-500">
            <Users className="h-3 w-3" />
            {npcCount}
          </span>
        )}
        {questCount > 0 && (
          <span className="flex items-center gap-0.5 text-xs text-gray-500">
            <ScrollText className="h-3 w-3" />
            {questCount}
          </span>
        )}
      </div>
    </div>
  )
}

function LocationDetail({
  location,
  isCurrent,
  isDay,
  npcs,
  quests,
  generatingImage,
  onBack,
  onUpdateStatus,
  onSaveField,
  onAddNote,
  onRemoveNote,
  onGenerateImage,
  onTravel,
}: {
  location: WorldLocation
  isCurrent: boolean
  isDay: boolean
  npcs: Npc[]
  quests: Quest[]
  generatingImage: boolean
  onBack: () => void
  onUpdateStatus: (loc: WorldLocation, status: LocationStatus) => void
  onSaveField: (loc: WorldLocation, field: string, value: string) => void
  onAddNote: (loc: WorldLocation, note: string) => void
  onRemoveNote: (loc: WorldLocation, idx: number) => void
  onGenerateImage: () => void
  onTravel: () => void
}) {
  const tr = useTr()
  const { nav } = useJournal()
  const typeConf = TYPE_CONFIG[location.type] || TYPE_CONFIG.building
  const statusConf = STATUS_CONFIG[location.status] || STATUS_CONFIG.undiscovered
  const Icon = typeConf.icon
  const [editing, setEditing] = useState(false)
  const [editName, setEditName] = useState(location.name)
  const [editDesc, setEditDesc] = useState(location.description ?? '')
  const [editType, setEditType] = useState(location.type)
  const [noteInput, setNoteInput] = useState('')
  const [lightbox, setLightbox] = useState(false)

  useEffect(() => {
    setEditName(location.name)
    setEditDesc(location.description ?? '')
    setEditType(location.type)
  }, [location])

  const handleSaveEdit = () => {
    if (editName.trim() !== location.name) onSaveField(location, 'name', editName.trim())
    if (editDesc !== (location.description ?? '')) onSaveField(location, 'description', editDesc)
    if (editType !== location.type) onSaveField(location, 'type', editType)
    setEditing(false)
  }

  const handleAddNote = (e: React.FormEvent) => {
    e.preventDefault()
    if (!noteInput.trim()) return
    onAddNote(location, noteInput.trim())
    setNoteInput('')
  }

  const inputClass = 'w-full rounded-lg border border-navy bg-midnight px-3 py-2 text-sm text-parchment placeholder-gray-600 outline-none focus:border-gold/40 transition-colors'

  return (
    <div className="space-y-4">
      {/* Back button */}
      <button
        onClick={onBack}
        className="flex items-center gap-1 text-xs text-gray-500 hover:text-parchment transition-colors"
      >
        {tr('Tillbaka', 'Back')}
      </button>

      {/* Header */}
      <div className="flex items-start gap-3">
        <div className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-navy bg-midnight ${statusConf.color}`}>
          <Icon className="h-6 w-6" />
        </div>
        <div className="min-w-0 flex-1">
          {editing ? (
            <input className={inputClass} value={editName} onChange={(e) => setEditName(e.target.value)} />
          ) : (
            <h2 className="font-display text-lg font-bold text-parchment">{location.name}</h2>
          )}
          <div className="mt-0.5 flex items-center gap-2 text-xs text-gray-500">
            {editing ? (
              <select className={inputClass + ' w-auto text-xs py-1'} value={editType} onChange={(e) => setEditType(e.target.value as LocationType)}>
                {Object.entries(TYPE_CONFIG).map(([val, { label }]) => (
                  <option key={val} value={val}>{tr(...label)}</option>
                ))}
              </select>
            ) : (
              <span>{tr(...typeConf.label)}</span>
            )}
            <span className="text-gray-700">·</span>
            <Badge variant={statusConf.variant} size="sm" dot>{tr(...statusConf.label)}</Badge>
            <span className="text-gray-700">·</span>
            <span>{isDay ? tr('Dag', 'Day') : tr('Natt', 'Night')}</span>
          </div>
        </div>
      </div>

      {/* Image */}
      {location.image_url ? (
        <>
          <div
            className="group relative w-full h-40 cursor-zoom-in overflow-hidden rounded-lg border border-navy"
            onClick={() => setLightbox(true)}
          >
            <img
              src={location.image_url}
              alt={location.name}
              className="h-full w-full object-cover"
            />
            <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity bg-black/20">
              <Maximize2 className="h-6 w-6 text-white drop-shadow" />
            </div>
          </div>
          {lightbox && (
            <Lightbox src={location.image_url} alt={location.name} label={location.name} onClose={() => setLightbox(false)} />
          )}
        </>
      ) : (
        <button
          onClick={onGenerateImage}
          disabled={generatingImage}
          className="flex w-full items-center justify-center gap-2 rounded-md py-3 text-sm text-stone hover:text-parchment focus-ring"
        >
          {generatingImage ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Image className="h-4 w-4" aria-hidden="true" />}
          {generatingImage ? tr('Skapar bild', 'Creating picture') : tr('Skapa bild', 'Create picture')}
        </button>
      )}

      {/* Description */}
      {editing ? (
        <textarea
          className={inputClass + ' resize-none'}
          rows={3}
          value={editDesc}
          onChange={(e) => setEditDesc(e.target.value)}
          placeholder={tr('Beskrivning', 'Description')}
        />
      ) : location.description ? (
        <p className="text-sm text-gray-300 leading-relaxed font-body italic">
          {location.description}
        </p>
      ) : (
        <p className="text-sm text-gray-600 italic">{tr('Ingen beskrivning.', 'No description.')}</p>
      )}

      {/* Status selector */}
      <div>
        <h4 className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-2">Status</h4>
        <div className="flex flex-wrap gap-1.5">
          {(Object.entries(STATUS_CONFIG) as [LocationStatus, typeof STATUS_CONFIG.undiscovered][]).map(([s, conf]) => (
            <button
              key={s}
              onClick={() => onUpdateStatus(location, s)}
              className={`rounded-lg px-2.5 py-1.5 text-xs font-medium uppercase tracking-wider transition-colors border ${
                location.status === s
                  ? `${conf.color} border-current bg-current/10`
                  : 'text-gray-600 border-transparent hover:text-gray-400'
              }`}
            >
              {tr(...conf.label)}
            </button>
          ))}
        </div>
      </div>

      {/* Visit count & danger */}
      <div className="flex items-center gap-3 text-xs text-gray-500">
        <span className="flex items-center gap-1">
          <Eye className="h-3 w-3" />
          {tr('Besök', 'Visits')}: {location.visit_count}
        </span>
        {location.danger_level > 1 && (
          <span className="text-amber-500">
            {tr('Fara', 'Danger')} {location.danger_level}/5
          </span>
        )}
      </div>

      {/* Linked NPCs */}
      {npcs.length > 0 && (
        <div>
          <h4 className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-1.5 flex items-center gap-1">
            <Users className="h-3 w-3" />
            {tr('Personer', 'People')} ({npcs.length})
          </h4>
          <div className="space-y-1">
            {npcs.map((npc) => (
              <div
                key={npc.id}
                className={`flex items-center gap-2 rounded-lg bg-midnight/50 px-2.5 py-1.5 ${!npc.is_alive ? 'opacity-50' : ''}`}
              >
                {npc.portrait_url ? (
                  <img src={npc.portrait_url} alt={npc.name} className="h-6 w-6 rounded object-cover border border-navy" />
                ) : (
                  <div className="flex h-6 w-6 items-center justify-center rounded border border-navy bg-navy text-xs font-display text-gold">
                    {npc.name.charAt(0)}
                  </div>
                )}
                <button onClick={() => nav.openTarget('npc', npc.id)} className={`${nameLink} min-h-9 min-w-0 text-base [overflow-wrap:anywhere]`}>{npc.name}</button>
                {npc.occupation && <span className="text-xs text-gray-500 truncate">{npc.occupation}</span>}
                <span className={`ml-auto text-xs ${
                  npc.disposition === 'friendly' ? 'text-green-400' : npc.disposition === 'hostile' ? 'text-red-400' : 'text-gray-500'
                }`}>
                  {dispositionLabel(npc.disposition, tr)}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Linked Quests */}
      {quests.length > 0 && (
        <div>
          <h4 className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-1.5 flex items-center gap-1">
            <ScrollText className="h-3 w-3" />
            {tr('Uppdrag', 'Quests')} ({quests.length})
          </h4>
          <div className="space-y-1">
            {quests.map((q) => (
              <div key={q.id} className="flex items-center gap-2 rounded-lg bg-midnight/50 px-2.5 py-1.5">
                <span className={`h-2 w-2 rounded-full ${
                  q.status === 'active' ? 'bg-blue-400' : q.status === 'completed' ? 'bg-green-400' : q.status === 'failed' ? 'bg-red-400' : 'bg-amber-400'
                }`} />
                <button onClick={() => nav.openTarget(q.priority === 'personal' ? 'goal' : 'quest', q.id)} className={`${nameLink} min-h-9 min-w-0 text-base [overflow-wrap:anywhere]`}>{q.title}</button>
                <span className="ml-auto text-xs text-gray-500 capitalize">{questStatusLabel(q.status, tr)}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      <LinkedNotes locationId={location.id} />

      {/* Notes */}
      <div>
        <h4 className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-1.5 flex items-center gap-1">
          <StickyNote className="h-3 w-3" />
          {tr('Korta noteringar om platsen', 'Short notes on the place')}
        </h4>
        {(location.notes || []).length > 0 && (
          <div className="space-y-1 mb-2">
            {location.notes.map((note, i) => (
              <div key={i} className="flex items-start gap-2 rounded-lg bg-midnight/50 px-2.5 py-1.5">
                <span className="text-sm text-gray-300 flex-1">{note}</span>
                <button
                  onClick={() => onRemoveNote(location, i)}
                  className="shrink-0 text-gray-600 hover:text-red-400 transition-colors focus-ring"
                  aria-label={tr('Ta bort anteckning', 'Remove note')}
                >
                  <X className="h-3 w-3" aria-hidden="true" />
                </button>
              </div>
            ))}
          </div>
        )}
        <form onSubmit={handleAddNote} className="flex gap-2">
          <input
            className={inputClass + ' flex-1'}
            placeholder={tr('Ny anteckning', 'New note')}
            aria-label={tr('Ny anteckning', 'New note')}
            value={noteInput}
            onChange={(e) => setNoteInput(e.target.value)}
          />
          <button
            type="submit"
            disabled={!noteInput.trim()}
            className="rounded-lg bg-navy px-3 py-2 text-xs text-parchment hover:bg-gold/10 transition-colors disabled:opacity-30 focus-ring"
            aria-label={tr('Lägg till anteckning', 'Add note')}
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </form>
      </div>

      {/* Actions */}
      <div className="flex gap-2 pt-2 border-t border-navy">
        {!isCurrent && (
          <button
            onClick={onTravel}
            className="flex items-center gap-1.5 rounded-lg bg-gold/10 px-3 py-2 text-xs font-medium text-gold hover:bg-gold/20 transition-colors"
          >
            <Navigation className="h-3.5 w-3.5" />
            {tr('Res hit', 'Travel here')}
          </button>
        )}
        <button
          onClick={() => {
            if (editing) handleSaveEdit()
            else setEditing(true)
          }}
          className="flex items-center gap-1.5 rounded-lg bg-navy px-3 py-2 text-xs font-medium text-parchment hover:bg-gold/10 transition-colors"
        >
          <Pencil className="h-3.5 w-3.5" />
          {editing ? tr('Spara', 'Save') : tr('Ändra', 'Edit')}
        </button>
        {editing && (
          <button
            onClick={() => { setEditing(false); setEditName(location.name); setEditDesc(location.description ?? ''); setEditType(location.type) }}
            className="flex items-center gap-1.5 rounded-lg bg-navy px-3 py-2 text-xs font-medium text-gray-500 hover:text-parchment transition-colors"
          >
            {tr('Avbryt', 'Cancel')}
          </button>
        )}
      </div>
    </div>
  )
}
