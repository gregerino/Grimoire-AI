import { useMemo, useState, type FormEvent } from 'react'
import { MessageCircle, Plus, Search, X } from 'lucide-react'
import Fuse from 'fuse.js'
import { NpcDetailModal } from '@/components/campaign/NpcDetailModal'
import { NpcReviews } from '@/components/campaign/NpcReviews'
import { Button } from '@/components/ui/Button'
import { EmptyState } from '@/components/ui/EmptyState'
import { SkeletonList } from '@/components/ui/Skeleton'
import { useJournal } from '@/hooks/useJournal'
import { useRealtimeTable } from '@/hooks/useRealtimeTable'
import { say } from '@/lib/errors'
import { useTr } from '@/lib/i18n'
import { resolveMerged } from '@/lib/npc-match'
import { dispositionColor, dispositionLabel } from '@/lib/labels'
import { supabase } from '@/lib/supabase'
import type { Npc, NpcInteractionLog } from '@/types/database'

interface Props {
  campaignId: string
  /** Opens this person straight away, for links from the diary. */
  focusId?: string | null
  onOpenChapter?: (sessionId: string) => void
}

const emptyForm = { name: '', description: '', race: '', occupation: '', disposition: 'neutral' as Npc['disposition'] }
const inputClass = 'min-w-0 rounded-md border border-navy bg-midnight px-3 py-2 text-base text-parchment placeholder-mist focus-ring'

export function NpcTab({ campaignId, focusId = null, onOpenChapter }: Props) {
  const tr = useTr()
  // The same rows as the notes and quests that link to people.
  const { rows: all, loading, refetch } = useJournal().npcTable
  const { rows: logs } = useRealtimeTable<NpcInteractionLog>({ table: 'npc_interaction_logs', campaignId })
  const [showForm, setShowForm] = useState(false)
  const [selectedId, setSelectedId] = useState<string | null>(focusId)
  const [search, setSearch] = useState('')
  const [disposition, setDisposition] = useState<Npc['disposition'] | 'all'>('all')
  const [form, setForm] = useState(emptyForm)
  const [failed, setFailed] = useState(false)

  const npcs = useMemo(() => all.filter((n) => !n.merged_into), [all])

  // Memories stay with the entry they were saved on and are shown together.
  const memories = useMemo(() => {
    const byNpc = new Map<string, NpcInteractionLog[]>()
    for (const log of logs) {
      const owner = all.find((n) => n.id === log.npc_id)
      if (!owner) continue
      const { id } = resolveMerged(owner, all)
      byNpc.set(id, [...(byNpc.get(id) ?? []), log])
    }
    for (const list of byNpc.values()) list.sort((a, b) => b.created_at.localeCompare(a.created_at))
    return byNpc
  }, [logs, all])

  const shown = useMemo(() => {
    const found = search.trim()
      ? new Fuse(npcs, { keys: ['name', 'race', 'occupation', 'location', 'description'], threshold: 0.3 }).search(search).map((r) => r.item)
      : npcs
    return disposition === 'all' ? found : found.filter((n) => n.disposition === disposition)
  }, [npcs, search, disposition])

  const selectedRow = all.find((n) => n.id === selectedId)
  const selected = selectedRow ? resolveMerged(selectedRow, all) : null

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
    <div className="space-y-5">
      <NpcReviews campaignId={campaignId} npcs={all} onChanged={() => void refetch()} />
      {failed && <p role="alert" className="text-sm text-blood-light">{say('saveFailed')}</p>}

      {npcs.length > 0 && (
        <div className="space-y-2">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone" aria-hidden="true" />
            <input type="search" className={`${inputClass} w-full pl-9`} placeholder={tr('Sök person', 'Search people')} aria-label={tr('Sök person', 'Search people')} value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <select value={disposition} onChange={(e) => setDisposition(e.target.value as typeof disposition)} aria-label={tr('Visa', 'Show')} className={`${inputClass} py-1.5 text-sm`}>
              <option value="all">{tr('Alla', 'Everyone')}</option>
              {(['friendly', 'neutral', 'hostile'] as const).map((d) => <option key={d} value={d}>{dispositionLabel(d, tr)}</option>)}
            </select>
            <Button size="sm" variant="outline" onClick={() => setShowForm(!showForm)} aria-expanded={showForm} icon={showForm ? <X className="h-4 w-4" aria-hidden="true" /> : <Plus className="h-4 w-4" aria-hidden="true" />}>
              {showForm ? tr('Avbryt', 'Cancel') : tr('Lägg till', 'Add')}
            </Button>
          </div>
        </div>
      )}

      {showForm && (
        <form onSubmit={(e) => void add(e)} className="space-y-3">
          <input className={`${inputClass} w-full`} placeholder={tr('Namn', 'Name')} aria-label={tr('Namn', 'Name')} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
          <div className="grid grid-cols-2 gap-3">
            <input className={`${inputClass} w-full`} placeholder={tr('Folk', 'Race')} aria-label={tr('Folk', 'Race')} value={form.race} onChange={(e) => setForm({ ...form, race: e.target.value })} />
            <input className={`${inputClass} w-full`} placeholder={tr('Syssla', 'Occupation')} aria-label={tr('Syssla', 'Occupation')} value={form.occupation} onChange={(e) => setForm({ ...form, occupation: e.target.value })} />
          </div>
          <textarea className={`${inputClass} w-full resize-none`} rows={2} placeholder={tr('Beskrivning', 'Description')} aria-label={tr('Beskrivning', 'Description')} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
          <div className="flex items-center gap-3">
            <select className={`${inputClass}`} aria-label={tr('Inställning till dig', 'Attitude to you')} value={form.disposition} onChange={(e) => setForm({ ...form, disposition: e.target.value as Npc['disposition'] })}>
              {(['friendly', 'neutral', 'hostile'] as const).map((d) => <option key={d} value={d}>{dispositionLabel(d, tr)}</option>)}
            </select>
            <Button type="submit">{tr('Spara', 'Save')}</Button>
          </div>
        </form>
      )}

      {npcs.length === 0 ? (
        !showForm && (
          <EmptyState
            icon={<MessageCircle className="h-10 w-10" strokeWidth={1.25} />}
            title={tr('Du har inte mött någon än', 'You have not met anyone yet')}
            description={tr('Personer du möter hamnar här. Du kan också lägga till någon själv.', 'People you meet appear here. You can also add someone yourself.')}
            cta={tr('Lägg till person', 'Add a person')}
            onAction={() => setShowForm(true)}
          />
        )
      ) : shown.length === 0 ? (
        <p className="py-4 text-stone">{tr('Ingen passar in på sökningen.', 'Nobody matches the search.')}</p>
      ) : (
        <ul className="divide-y divide-gold/15 border-t border-gold/15">
          {shown.map((npc) => {
            const latest = memories.get(npc.id)?.[0]
            return (
              <li key={npc.id}>
                <button onClick={() => setSelectedId(npc.id)} className="group flex w-full gap-3 rounded-sm py-3.5 text-left focus-ring">
                  {npc.portrait_url ? (
                    <img src={npc.portrait_url} alt="" className="h-14 w-14 shrink-0 rounded-md object-cover" loading="lazy" />
                  ) : (
                    <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-md bg-navy font-display text-2xl text-gold" aria-hidden="true">{npc.name.charAt(0)}</span>
                  )}
                  <span className="min-w-0 flex-1">
                    <span className="block font-display text-lg leading-tight text-parchment [overflow-wrap:anywhere] group-hover:text-gold">{npc.name}</span>
                    <span className="block text-sm text-stone">
                      <span className={dispositionColor[npc.disposition]}>{dispositionLabel(npc.disposition, tr)}</span>
                      {!npc.is_alive && ` · ${tr('Död', 'Dead')}`}
                      {[npc.occupation ?? npc.race, npc.location].filter(Boolean).map((text) => ` · ${text}`)}
                    </span>
                    {(latest || npc.description) && (
                      <span className="mt-1 line-clamp-2 font-body text-base leading-snug text-parchment-dark">{latest?.summary ?? npc.description}</span>
                    )}
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
      )}

      {selected && (
        <NpcDetailModal
          key={selected.id}
          npc={selected}
          aliases={all.filter((n) => n.id !== selected.id && n.merged_into && resolveMerged(n, all).id === selected.id)}
          memories={memories.get(selected.id) ?? []}
          onClose={() => setSelectedId(null)}
          onChanged={() => void refetch()}
          onOpenChapter={onOpenChapter && ((sessionId) => { setSelectedId(null); onOpenChapter(sessionId) })}
        />
      )}
    </div>
  )
}
