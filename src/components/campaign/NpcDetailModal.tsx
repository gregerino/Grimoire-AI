import { useState } from 'react'
import { Heart, Loader2, Pencil, Skull, Sparkles, Trash2 } from 'lucide-react'
import { LinkedNotes } from '@/components/journal/LinkedNotes'
import { nameLink } from '@/components/journal/NoteCard'
import { Button } from '@/components/ui/Button'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'
import { Modal } from '@/components/ui/Modal'
import { useJournal } from '@/hooks/useJournal'
import { aiUpdateNpc } from '@/lib/api'
import { say, toFantasyError } from '@/lib/errors'
import { useTr } from '@/lib/i18n'
import { dispositionColor, dispositionLabel } from '@/lib/labels'
import { supabase } from '@/lib/supabase'
import type { Npc, NpcInteractionLog } from '@/types/database'
import { NpcInteractionHistory } from './NpcInteractionHistory'
import { NpcPortrait } from './NpcPortrait'

interface Props {
  npc: Npc
  /** Entries the player has said are the same person. */
  aliases: Npc[]
  memories: NpcInteractionLog[]
  onClose: () => void
  onChanged: () => void
  onOpenChapter?: (sessionId: string) => void
}

const FIELDS = ['description', 'location', 'backstory', 'relationship', 'notes'] as const
type Fields = Record<(typeof FIELDS)[number], string>

const toFields = (npc: Npc) => Object.fromEntries(FIELDS.map((f) => [f, npc[f] ?? ''])) as Fields
const inputClass = 'w-full resize-none rounded-md border border-navy bg-midnight px-3 py-2 text-base text-parchment placeholder-mist focus-ring'

export function NpcDetailModal({ npc, aliases, memories, onClose, onChanged, onOpenChapter }: Props) {
  const tr = useTr()
  const { quests, places, nav } = useJournal()
  const [editing, setEditing] = useState(false)
  const [form, setForm] = useState(() => toFields(npc))
  const [context, setContext] = useState('')
  const [updating, setUpdating] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const labels: Fields = {
    description: tr('Beskrivning', 'Description'),
    location: tr('Plats', 'Place'),
    backstory: tr('Bakgrund', 'Background'),
    relationship: tr('Relation', 'Relationship'),
    notes: tr('Anteckningar', 'Notes'),
  }

  const store = async (request: PromiseLike<{ error: unknown }>): Promise<boolean> => {
    const { error: problem } = await request
    setError(problem ? say('saveFailed') : null)
    if (!problem) onChanged()
    return !problem
  }
  const update = (fields: Partial<Npc>, id = npc.id) => store(supabase.from('npcs').update(fields).eq('id', id))

  const askAi = async () => {
    setUpdating(true)
    setError(null)
    try {
      const { npc: updated } = await aiUpdateNpc(npc.id, context)
      if (updated) setForm(toFields(updated))
      setContext('')
      onChanged()
    } catch (err) {
      setError(toFantasyError(err))
    }
    setUpdating(false)
  }

  const ids = [npc.id, ...aliases.map((a) => a.id)]
  const place = places.find((p) => p.id === npc.location_id)
  const theirs = quests.filter((q) => q.source_npc_id && ids.includes(q.source_npc_id))
  const leave = (open: () => void) => () => { onClose(); open() }

  return (
    <Modal open onClose={onClose} title={npc.name} size="lg">
      <div className="space-y-6">
        <div className="flex gap-4">
          <div className="w-28 shrink-0 sm:w-36">
            <NpcPortrait npcId={npc.id} portraitUrl={npc.portrait_url} name={npc.name} onPortraitGenerated={onChanged} />
          </div>
          <div className="min-w-0 space-y-1 text-base text-stone">
            <p className={dispositionColor[npc.disposition]}>{dispositionLabel(npc.disposition, tr)}{!npc.is_alive && ` · ${tr('Död', 'Dead')}`}</p>
            {(npc.race || npc.occupation) && <p>{[npc.race, npc.occupation].filter(Boolean).join(' · ')}</p>}
            {aliases.map((alias) => (
              <p key={alias.id}>
                {tr('Även känd som', 'Also known as')} {alias.name}.{' '}
                <button onClick={() => void update({ merged_into: null, distinct_from: [...(alias.distinct_from ?? []), npc.id] }, alias.id)} className="rounded-sm text-gold underline underline-offset-4 focus-ring">
                  {tr('Dela upp igen', 'Separate again')}
                </button>
              </p>
            ))}
          </div>
        </div>

        {(place || theirs.length > 0) && (
          <dl className="space-y-1 text-base">
            {place && <div className="flex gap-2"><dt className="text-stone">{tr('Finns på', 'Found at')}</dt><dd><button onClick={leave(() => nav.openTarget('location', place.id))} className={nameLink}>{place.name}</button></dd></div>}
            {theirs.length > 0 && <div className="flex gap-2"><dt className="text-stone">{tr('Uppdrag', 'Quests')}</dt><dd className="flex flex-wrap gap-x-3">{theirs.map((q) => <button key={q.id} onClick={leave(() => nav.openTarget(q.priority === 'personal' ? 'goal' : 'quest', q.id))} className={nameLink}>{q.title}</button>)}</dd></div>}
          </dl>
        )}

        {error && <p role="alert" className="text-blood-light">{error}</p>}

        <section aria-labelledby="npc-memories">
          <h3 id="npc-memories" className="font-display text-xl text-parchment">{tr('Mellan er', 'Between you')}</h3>
          <NpcInteractionHistory memories={memories} onOpenChapter={onOpenChapter} />
        </section>
        <LinkedNotes npcId={npc.id} />

        {editing ? (
          <form
            className="space-y-3"
            onSubmit={(e) => { e.preventDefault(); void update(form).then((saved) => saved && setEditing(false)) }}
          >
            {FIELDS.map((field) => (
              <label key={field} className="block space-y-1 text-sm text-stone">
                <span>{labels[field]}</span>
                <textarea rows={field === 'location' || field === 'relationship' ? 1 : 2} className={inputClass} value={form[field]} onChange={(e) => setForm({ ...form, [field]: e.target.value })} />
              </label>
            ))}
            <div className="flex gap-2">
              <Button size="sm" type="submit">{tr('Spara', 'Save')}</Button>
              <Button size="sm" variant="ghost" type="button" onClick={() => { setForm(toFields(npc)); setEditing(false) }}>{tr('Avbryt', 'Cancel')}</Button>
            </div>
          </form>
        ) : (
          <dl className="space-y-3">
            {FIELDS.filter((field) => npc[field]).map((field) => (
              <div key={field}>
                <dt className="text-sm text-stone">{labels[field]}</dt>
                <dd className="whitespace-pre-line font-body text-lg leading-normal text-parchment">{npc[field]}</dd>
              </div>
            ))}
          </dl>
        )}

        <div className="-ml-3 flex flex-wrap border-t border-navy pt-3">
          {!editing && (
            <Button size="sm" variant="ghost" onClick={() => { setForm(toFields(npc)); setEditing(true) }} icon={<Pencil className="h-4 w-4" aria-hidden="true" />}>{tr('Ändra', 'Edit')}</Button>
          )}
          <Button size="sm" variant="ghost" onClick={() => void update({ is_alive: !npc.is_alive })} icon={npc.is_alive ? <Skull className="h-4 w-4" aria-hidden="true" /> : <Heart className="h-4 w-4" aria-hidden="true" />}>
            {npc.is_alive ? tr('Markera som död', 'Mark as dead') : tr('Markera som levande', 'Mark as alive')}
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setDeleting(true)} icon={<Trash2 className="h-4 w-4" aria-hidden="true" />}>{tr('Ta bort', 'Delete')}</Button>
        </div>

        <details>
          <summary className="cursor-pointer rounded-sm text-base text-gold focus-ring">{tr('Uppdatera med AI', 'Update with AI')}</summary>
          <div className="mt-2 space-y-2">
            <textarea
              className={inputClass}
              rows={2}
              aria-label={tr('Vad har hänt med personen?', 'What has happened with this person?')}
              placeholder={tr('Vad har hänt med personen?', 'What has happened with this person?')}
              value={context}
              onChange={(e) => setContext(e.target.value)}
            />
            <Button size="sm" variant="outline" onClick={() => void askAi()} disabled={updating || !context.trim()} icon={updating ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Sparkles className="h-4 w-4" aria-hidden="true" />}>
              {tr('Uppdatera', 'Update')}
            </Button>
          </div>
        </details>
      </div>

      <ConfirmDialog
        open={deleting}
        title={tr(`Ta bort ${npc.name}?`, `Delete ${npc.name}?`)}
        message={tr('Personen och era gemensamma minnen tas bort. Det går inte att ångra.', 'The person and your shared memories are removed. This cannot be undone.')}
        confirmLabel={tr('Ta bort', 'Delete')}
        danger
        onConfirm={() => void store(supabase.from('npcs').delete().eq('id', npc.id)).then((gone) => (gone ? onClose() : setDeleting(false)))}
        onCancel={() => setDeleting(false)}
      />
    </Modal>
  )
}
