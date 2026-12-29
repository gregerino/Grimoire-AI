import { useMemo, useState, type FormEvent } from 'react'
import { MessageCircle, Plus, Search, X } from 'lucide-react'
import Fuse from 'fuse.js'
import { PersonRow } from '@/components/side/parts'
import { inputClass } from '@/components/side/styles'
import { Button } from '@/components/ui/Button'
import { EmptyState } from '@/components/ui/EmptyState'
import { SkeletonList } from '@/components/ui/Skeleton'
import { useJournal } from '@/hooks/useJournal'
import { say } from '@/lib/errors'
import { useTr } from '@/lib/i18n'
import { dispositionLabel } from '@/lib/labels'
import { memoriesByPerson } from '@/lib/people'
import { supabase } from '@/lib/supabase'
import type { Npc, NpcInteractionLog } from '@/types/database'

const emptyForm = { name: '', description: '', race: '', occupation: '', disposition: 'neutral' as Npc['disposition'] }

/** Everyone the player knows, with search, filter and a way to add someone. */
export function NpcList({ campaignId, logs, onOpen }: { campaignId: string; logs: NpcInteractionLog[]; onOpen: (id: string) => void }) {
  const tr = useTr()
  const { npcTable, places } = useJournal()
  const { rows: all, loading, refetch } = npcTable
  const [showForm, setShowForm] = useState(false)
  const [search, setSearch] = useState('')
  const [disposition, setDisposition] = useState<Npc['disposition'] | 'all'>('all')
  const [form, setForm] = useState(emptyForm)
  const [failed, setFailed] = useState(false)
  const memories = useMemo(() => memoriesByPerson(logs, all), [logs, all])

  // A place where you once met is enough to find someone.
  const people = useMemo(() => all.filter((n) => !n.merged_into).map((npc) => ({
    npc, met: [npc.location_id, ...(memories.get(npc.id) ?? []).map((l) => l.location_id)].flatMap((id) => places.find((p) => p.id === id)?.name ?? []),
  })), [all, memories, places])

  const shown = useMemo(() => {
    const found = search.trim()
      ? new Fuse(people, { keys: ['npc.name', 'npc.race', 'npc.occupation', 'npc.location', 'npc.description', 'met'], threshold: 0.3, ignoreLocation: true }).search(search).map((r) => r.item)
      : people
    return found.map((p) => p.npc).filter((n) => disposition === 'all' || n.disposition === disposition)
  }, [people, search, disposition])

  const add = async (e: FormEvent) => {
    e.preventDefault()
    if (!form.name.trim()) return
    const { error } = await supabase.from('npcs').insert({ ...form, campaign_id: campaignId })
    setFailed(!!error)
    if (error) return
    setForm(emptyForm)
    setShowForm(false)
    await refetch()
  }

  if (loading) return <SkeletonList rows={4} />
  return (
    <div className="space-y-4">
      {failed && <p role="alert" className="text-base text-blood-light">{say('saveFailed')}</p>}
      {people.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-0 flex-1 basis-40">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone" aria-hidden="true" />
            <input type="search" className={`${inputClass} pl-9`} placeholder={tr('Sök person', 'Search people')} aria-label={tr('Sök person', 'Search people')} value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
          <select value={disposition} onChange={(e) => setDisposition(e.target.value as typeof disposition)} aria-label={tr('Visa', 'Show')} className={`${inputClass} !w-auto`}>
            <option value="all">{tr('Alla', 'Everyone')}</option>
            {(['friendly', 'neutral', 'hostile'] as const).map((d) => <option key={d} value={d}>{dispositionLabel(d, tr)}</option>)}
          </select>
          <Button size="sm" variant="outline" className="h-10" onClick={() => setShowForm(!showForm)} aria-expanded={showForm} icon={showForm ? <X className="h-4 w-4" aria-hidden="true" /> : <Plus className="h-4 w-4" aria-hidden="true" />}>
            {showForm ? tr('Avbryt', 'Cancel') : tr('Lägg till', 'Add')}
          </Button>
        </div>
      )}

      {showForm && (
        <form onSubmit={(e) => void add(e)} className="space-y-3">
          <input className={inputClass} placeholder={tr('Namn', 'Name')} aria-label={tr('Namn', 'Name')} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
          <div className="grid grid-cols-2 gap-3">
            <input className={inputClass} placeholder={tr('Folk', 'Race')} aria-label={tr('Folk', 'Race')} value={form.race} onChange={(e) => setForm({ ...form, race: e.target.value })} />
            <input className={inputClass} placeholder={tr('Syssla', 'Occupation')} aria-label={tr('Syssla', 'Occupation')} value={form.occupation} onChange={(e) => setForm({ ...form, occupation: e.target.value })} />
          </div>
          <textarea className={`${inputClass} resize-none`} rows={2} placeholder={tr('Beskrivning', 'Description')} aria-label={tr('Beskrivning', 'Description')} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
          <div className="flex items-center gap-3">
            <select className={`${inputClass} !w-auto`} aria-label={tr('Inställning till dig', 'Attitude to you')} value={form.disposition} onChange={(e) => setForm({ ...form, disposition: e.target.value as Npc['disposition'] })}>
              {(['friendly', 'neutral', 'hostile'] as const).map((d) => <option key={d} value={d}>{dispositionLabel(d, tr)}</option>)}
            </select>
            <Button type="submit">{tr('Spara', 'Save')}</Button>
          </div>
        </form>
      )}

      {people.length === 0 ? !showForm && (
        <EmptyState
          icon={<MessageCircle className="h-10 w-10" strokeWidth={1.25} />}
          title={tr('Du har inte mött någon än', 'You have not met anyone yet')}
          description={tr('Personer du möter hamnar här. Du kan också lägga till någon själv.', 'People you meet appear here. You can also add someone yourself.')}
          cta={tr('Lägg till person', 'Add a person')}
          onAction={() => setShowForm(true)}
        />
      ) : shown.length === 0 ? (
        <p className="py-2 text-base text-stone">{tr('Ingen passar in på sökningen.', 'Nobody matches the search.')}</p>
      ) : (
        <ul className="divide-y divide-navy">
          {shown.map((npc) => <li key={npc.id}><PersonRow npc={npc} text={memories.get(npc.id)?.[0]?.summary ?? npc.description} onOpen={() => onOpen(npc.id)} /></li>)}
        </ul>
      )}
    </div>
  )
}
