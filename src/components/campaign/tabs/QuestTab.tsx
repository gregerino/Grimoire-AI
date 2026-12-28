import { useEffect, useRef, useState, type FormEvent } from 'react'
import { ChevronDown, CheckCircle, Circle, MessageCircle, Plus, Trash2, X, XCircle } from 'lucide-react'
import { FollowButton } from '@/components/journal/FollowButton'
import { LinkedNotes } from '@/components/journal/LinkedNotes'
import { nameLink } from '@/components/journal/NoteCard'
import { QuestHistory } from '@/components/journal/QuestHistory'
import { Button } from '@/components/ui/Button'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'
import { EmptyState } from '@/components/ui/EmptyState'
import { SkeletonList } from '@/components/ui/Skeleton'
import { useJournal } from '@/hooks/useJournal'
import { useLocal } from '@/hooks/useLocal'
import { say } from '@/lib/errors'
import { useTr } from '@/lib/i18n'
import { questStatusLabel } from '@/lib/labels'
import { isDone } from '@/lib/now'
import { resolveMerged } from '@/lib/npc-match'
import { supabase } from '@/lib/supabase'
import type { Quest } from '@/types/database'

const STATUS = {
  active: { icon: Circle, color: 'text-blue-400' },
  rumor: { icon: MessageCircle, color: 'text-amber-400' },
  completed: { icon: CheckCircle, color: 'text-green-400' },
  failed: { icon: XCircle, color: 'text-red-400' },
}
const ORDER = ['active', 'rumor', 'completed', 'failed'] as const
type StatusFilter = Quest['status'] | 'all'

const inputClass = 'w-full rounded-md border border-navy bg-midnight px-3 py-2 text-base text-parchment placeholder-mist focus-ring'
const emptyForm = { title: '', description: '', priority: 'side' as Quest['priority'], status: 'rumor' as Quest['status'] }

/** Quests in the world. The player's own goals have a tab of their own. */
export function QuestTab({ focusId = null }: { focusId?: string | null }) {
  const tr = useTr()
  const { campaign, campaignId, sessionId, started, questTable, quests: all } = useJournal()
  const { setRows, refetch, loading } = questTable
  const quests = all.filter((q) => q.priority !== 'personal')
  const [filter, setFilter] = useLocal<StatusFilter>(`${campaignId}:quest-filter`, 'all')
  const [showForm, setShowForm] = useState(false)
  const [form, setForm] = useState(emptyForm)
  const [failed, setFailed] = useState(false)
  const [deleting, setDeleting] = useState<Quest | null>(null)
  // A quest opened from elsewhere is shown whatever the filter says.
  const shownFilter = focusId && quests.some((q) => q.id === focusId && filter !== 'all' && q.status !== filter) ? 'all' : filter

  /** Shows the change at once and takes it back if it could not be saved. */
  const store = async (quest: Quest, patch: Partial<Quest>) => {
    setRows((prev) => prev.map((q) => (q.id === quest.id ? { ...q, ...patch } : q)))
    const { error } = await supabase.from('quests').update(patch).eq('id', quest.id)
    setFailed(!!error)
    if (error) setRows((prev) => prev.map((q) => (q.id === quest.id ? quest : q)))
  }

  const add = async (e: FormEvent) => {
    e.preventDefault()
    if (!form.title.trim()) return
    const { error } = await supabase.from('quests').insert({ ...form, title: form.title.trim(), description: form.description.trim() || null, campaign_id: campaignId, updates: [] })
    setFailed(!!error)
    if (error) return
    setForm(emptyForm)
    setShowForm(false)
    await refetch()
  }

  /** The line is part of the story's own record, so it is written in the story's language. */
  const setStatus = (quest: Quest, status: Quest['status']) => {
    const swedish = campaign?.game_settings?.language === 'sv'
    const text = {
      active: swedish ? 'Uppdraget pågår.' : 'The quest is under way.', completed: swedish ? 'Uppdraget är klart.' : 'The quest is completed.',
      failed: swedish ? 'Uppdraget misslyckades.' : 'The quest failed.', rumor: swedish ? 'Uppdraget är ett rykte.' : 'The quest is a rumor.',
    }[status]
    const now = new Date().toISOString()
    void store(quest, {
      status, completed_at: status === 'completed' || status === 'failed' ? now : null,
      updates: [...(quest.updates ?? []), { timestamp: now, text, ...(sessionId && { session_id: sessionId }), ...(started && campaign && { day: campaign.world_day, hour: campaign.world_hour }) }],
    })
  }

  const remove = async () => {
    if (!deleting) return
    const { error } = await supabase.from('quests').delete().eq('id', deleting.id)
    setFailed(!!error)
    setDeleting(null)
    if (!error) setRows((prev) => prev.filter((q) => q.id !== deleting.id))
  }

  if (loading) return <SkeletonList rows={4} />

  return (
    <div className="space-y-5">
      {failed && <p role="alert" className="text-blood-light">{say('saveFailed')}</p>}
      <div className="flex flex-wrap items-center justify-between gap-2">
        {quests.length > 0 ? (
          <select value={shownFilter} onChange={(e) => setFilter(e.target.value as StatusFilter)} aria-label={tr('Visa', 'Show')} className={`${inputClass} w-auto`}>
            <option value="all">{tr('Alla', 'All')} ({quests.length})</option>
            {ORDER.map((s) => <option key={s} value={s}>{questStatusLabel(s, tr)} ({quests.filter((q) => q.status === s).length})</option>)}
          </select>
        ) : <span />}
        <Button size="sm" variant="outline" className="h-10" onClick={() => setShowForm(!showForm)} aria-expanded={showForm} icon={showForm ? <X className="h-4 w-4" aria-hidden="true" /> : <Plus className="h-4 w-4" aria-hidden="true" />}>
          {showForm ? tr('Avbryt', 'Cancel') : tr('Lägg till', 'Add')}
        </Button>
      </div>

      {showForm && (
        <form onSubmit={(e) => void add(e)} className="space-y-3">
          <input className={inputClass} placeholder={tr('Uppdragets namn', 'Quest title')} aria-label={tr('Uppdragets namn', 'Quest title')} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} required />
          <textarea className={`${inputClass} resize-none`} rows={2} placeholder={tr('Beskrivning', 'Description')} aria-label={tr('Beskrivning', 'Description')} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
          <div className="flex flex-wrap items-center gap-3">
            <select className={`${inputClass} w-auto`} aria-label={tr('Status', 'Status')} value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as Quest['status'] })}>
              <option value="rumor">{tr('Rykte', 'Rumor')}</option>
              <option value="active">{tr('Pågår', 'Active')}</option>
            </select>
            <select className={`${inputClass} w-auto`} aria-label={tr('Sort', 'Type')} value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value as Quest['priority'] })}>
              <option value="main">{tr('Huvuduppdrag', 'Main')}</option>
              <option value="side">{tr('Sidouppdrag', 'Side')}</option>
            </select>
            <Button type="submit">{tr('Spara', 'Save')}</Button>
          </div>
        </form>
      )}

      {quests.length === 0 ? !showForm && (
        <EmptyState
          icon={<MessageCircle className="h-10 w-10" />}
          title={tr('Inga uppdrag än', 'No quests yet')}
          description={tr('Rykten hamnar här när du hör dem. Du kan också lägga till egna uppdrag.', 'Rumors appear here as you hear them. You can also add your own quests.')}
          cta={tr('Lägg till uppdrag', 'Add a quest')}
          onAction={() => setShowForm(true)}
        />
      ) : ORDER.filter((s) => shownFilter === 'all' || s === shownFilter).map((status) => {
        const list = quests.filter((q) => q.status === status)
        if (list.length === 0) return null
        const { icon: Icon, color } = STATUS[status]
        return (
          <section key={status} aria-label={questStatusLabel(status, tr)}>
            <h3 className="flex items-center gap-2 text-base font-semibold text-parchment">
              <Icon className={`h-4 w-4 ${color}`} aria-hidden="true" />{questStatusLabel(status, tr)} <span className="font-normal text-stone">{list.length}</span>
            </h3>
            <ul className="mt-1 divide-y divide-gold/15 border-y border-gold/15">
              {list.map((quest) => (
                <QuestRow key={quest.id} quest={quest} focused={focusId === quest.id} onStatus={(s) => setStatus(quest, s)} onPriority={(priority) => void store(quest, { priority })} onDelete={() => setDeleting(quest)} />
              ))}
            </ul>
          </section>
        )
      })}

      <ConfirmDialog
        open={!!deleting}
        title={tr('Ta bort uppdraget?', 'Delete the quest?')}
        message={tr('Uppdraget och dess historik försvinner. Dina anteckningar finns kvar.', 'The quest and its history are removed. Your notes are kept.')}
        confirmLabel={tr('Ta bort', 'Delete')}
        danger
        onConfirm={() => void remove()}
        onCancel={() => setDeleting(null)}
      />
    </div>
  )
}

function QuestRow({ quest, focused, onStatus, onPriority, onDelete }: { quest: Quest; focused: boolean; onStatus: (s: Quest['status']) => void; onPriority: (p: Quest['priority']) => void; onDelete: () => void }) {
  const tr = useTr()
  const { npcs, places, nav, state } = useJournal()
  const [open, setOpen] = useState(focused)
  const row = useRef<HTMLLIElement>(null)
  useEffect(() => {
    if (!focused) return
    setOpen(true)
    row.current?.scrollIntoView({ block: 'start' })
  }, [focused])

  const giver = npcs.find((n) => n.id === quest.source_npc_id)
  const person = giver && resolveMerged(giver, npcs)
  const place = places.find((p) => p.id === quest.target_location_id)
  const latest = quest.updates?.at(-1)
  const reward = [quest.reward?.gp != null && `${quest.reward.gp} gp`, ...(quest.reward?.items ?? []), quest.reward?.narrative].filter(Boolean).join(', ')

  return (
    <li ref={row} className="scroll-mt-4 [overflow-wrap:anywhere]">
      <button onClick={() => setOpen(!open)} aria-expanded={open} className="group flex w-full items-start gap-2 rounded-sm py-3 text-left focus-ring">
        <span className="min-w-0 flex-1">
          <span className={`block font-display text-xl leading-snug group-hover:text-gold ${isDone(quest) ? 'text-parchment-dark' : 'text-parchment'}`}>{quest.title}</span>
          <span className="block text-sm text-stone">
            {quest.priority === 'main' ? tr('Huvuduppdrag', 'Main') : tr('Sidouppdrag', 'Side')}{state.followed?.id === quest.id && <span className="text-gold"> · {tr('Du följer', 'You follow')}</span>}
          </span>
          {!open && latest && <span className="mt-0.5 line-clamp-2 font-body text-base leading-snug text-parchment-dark">{latest.text}</span>}
        </span>
        <ChevronDown className={`mt-1.5 h-4 w-4 shrink-0 text-stone transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
      </button>
      {open && (
        <div className="space-y-4 pb-4">
          {quest.description && <p className="font-body text-lg leading-normal text-parchment">{quest.description}</p>}
          {latest && (
            <div>
              <h4 className="text-sm font-semibold text-gold">{tr('Senast', 'Latest')}</h4>
              <p className="font-body text-lg leading-snug text-parchment">{latest.text}</p>
            </div>
          )}
          {(person || place || reward) && (
            <dl className="space-y-1 text-base text-parchment">
              {person && <div className="flex gap-2"><dt className="text-stone">{tr('Från', 'From')}</dt><dd><button onClick={() => nav.openTarget('npc', person.id)} className={nameLink}>{person.name}</button></dd></div>}
              {place && <div className="flex gap-2"><dt className="text-stone">{tr('Plats', 'Place')}</dt><dd><button onClick={() => nav.openTarget('location', place.id)} className={nameLink}>{place.name}</button></dd></div>}
              {reward && <div className="flex gap-2"><dt className="text-stone">{tr('Belöning', 'Reward')}</dt><dd>{reward}</dd></div>}
            </dl>
          )}
          <LinkedNotes questId={quest.id} kinds={['clue']} max={3} add={false} title={tr('Ledtrådar', 'Clues')} />
          <LinkedNotes questId={quest.id} kinds={['plan']} add={false} title={tr('Dina planer', 'Your plans')} />
          <LinkedNotes questId={quest.id} kinds={['note', 'theory', 'quote']} />
          <QuestHistory updates={quest.updates ?? []} />
          <div className="-ml-3 flex flex-wrap items-center">
            <FollowButton quest={quest} />
            {quest.status === 'rumor' && <Button size="sm" variant="ghost" className="h-10" onClick={() => onStatus('active')}>{tr('Anta uppdraget', 'Accept quest')}</Button>}
            {quest.status === 'active' && <Button size="sm" variant="ghost" className="h-10" onClick={() => onStatus('completed')}>{tr('Markera som klart', 'Mark as completed')}</Button>}
            {quest.status === 'active' && <Button size="sm" variant="ghost" className="h-10" onClick={() => onStatus('failed')}>{tr('Misslyckades', 'Failed')}</Button>}
            {isDone(quest) && <Button size="sm" variant="ghost" className="h-10" onClick={() => onStatus('active')}>{tr('Ta upp igen', 'Reopen')}</Button>}
            <Button size="sm" variant="ghost" className="h-10" onClick={() => onPriority(quest.priority === 'main' ? 'side' : 'main')}>{quest.priority === 'main' ? tr('Gör till sidouppdrag', 'Make it a side quest') : tr('Gör till huvuduppdrag', 'Make it the main quest')}</Button>
            <Button size="sm" variant="ghost" className="h-10" onClick={onDelete} icon={<Trash2 className="h-4 w-4" aria-hidden="true" />} aria-label={`${tr('Ta bort uppdrag', 'Delete quest')}: ${quest.title}`}>{tr('Ta bort', 'Delete')}</Button>
          </div>
        </div>
      )}
    </li>
  )
}
