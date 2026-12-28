import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Check, Pencil, Plus, RotateCcw, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'
import { SkeletonList } from '@/components/ui/Skeleton'
import { FollowButton } from '@/components/journal/FollowButton'
import { FollowPicker } from '@/components/journal/FollowPicker'
import { LinkedNotes } from '@/components/journal/LinkedNotes'
import { QuestHistory } from '@/components/journal/QuestHistory'
import { useJournal } from '@/hooks/useJournal'
import { useLocal } from '@/hooks/useLocal'
import { getCharacterSheet } from '@/lib/api'
import { say } from '@/lib/errors'
import { useTr } from '@/lib/i18n'
import { supabase } from '@/lib/supabase'
import type { Quest } from '@/types/database'

interface Props {
  campaignId: string
  /** Words the player picked in the diary. Opens the form with them. */
  draft?: string | null
  /** A goal opened from elsewhere. */
  focusId?: string | null
}

interface Form { id: string | null; title: string; description: string }

const inputClass = 'w-full rounded-md border border-navy bg-midnight px-3 py-2 text-base text-parchment placeholder-mist focus-ring'

/** Goals the player has set for their character. The DM can only add progress. */
export function GoalsTab({ campaignId, draft, focusId = null }: Props) {
  const tr = useTr()
  const { questTable, state } = useJournal()
  const { rows, loading, refetch } = questTable
  const [form, setForm] = useState<Form | null>(draft != null ? { id: null, title: draft, description: '' } : null)
  const [deleting, setDeleting] = useState<Quest | null>(null)
  const [ideas, setIdeas] = useState<string[]>([])
  const [dismissed, setDismissed] = useLocal<string[]>(`${campaignId}:goal-ideas`, [])
  const [failed, setFailed] = useState(false)
  const goals = rows.filter((q) => q.priority === 'personal')

  // Ideas come straight from what the player wrote on the character sheet.
  useEffect(() => {
    let current = true
    getCharacterSheet(campaignId)
      .then(({ character }) => {
        const { bonds, ideals, flaws } = character?.personality ?? {}
        if (current) setIdeas([bonds, ideals, flaws].filter((text): text is string => !!text))
      })
      .catch(() => { /* no sheet, no ideas */ })
    return () => { current = false }
  }, [campaignId])

  const store = async (request: PromiseLike<{ error: unknown }>): Promise<boolean> => {
    const { error } = await request
    setFailed(!!error)
    if (!error) await refetch()
    return !error
  }

  const save = async (e: FormEvent) => {
    e.preventDefault()
    if (!form?.title.trim()) return
    const fields = { title: form.title.trim(), description: form.description.trim() || null }
    const saved = await store(
      form.id
        ? supabase.from('quests').update(fields).eq('id', form.id)
        : supabase.from('quests').insert({ ...fields, campaign_id: campaignId, status: 'active', priority: 'personal', updates: [] }),
    )
    if (saved) setForm(null)
  }

  const setReached = (goal: Quest, reached: boolean) =>
    void store(supabase.from('quests').update({ status: reached ? 'completed' : 'active', completed_at: reached ? new Date().toISOString() : null }).eq('id', goal.id))

  const remove = async () => {
    if (deleting && (await store(supabase.from('quests').delete().eq('id', deleting.id)))) setDeleting(null)
  }

  const dismiss = (idea: string) => setDismissed((now) => [...now, idea])

  const list = useRef<HTMLUListElement>(null)
  useEffect(() => {
    if (focusId && !loading) list.current?.querySelector(`[data-goal="${CSS.escape(focusId)}"]`)?.scrollIntoView({ block: 'start' })
  }, [focusId, loading])

  if (loading) return <SkeletonList rows={3} />
  const openIdeas = ideas.filter((idea) => !dismissed.includes(idea) && !goals.some((g) => g.description === idea || g.title === idea))

  return (
    <div className="space-y-6">
      <p className="text-base text-stone">
        {tr('Vad vill din karaktär? Du bestämmer vad målet betyder och när det är nått. Spelledaren kan läsa dina mål. Använd en anteckning för det du vill ha för dig själv.', 'What does your character want? You decide what a goal means and when it is reached. The game master can read your goals. Use a note for what you want to keep to yourself.')}
      </p>
      {failed && <p role="alert" className="text-blood-light">{say('saveFailed')}</p>}

      {form ? (
        <form onSubmit={(e) => void save(e)} className="space-y-3">
          <label className="block space-y-1 text-sm text-stone">
            <span>{tr('Mål', 'Goal')}</span>
            <input autoFocus required maxLength={140} className={inputClass} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
          </label>
          <label className="block space-y-1 text-sm text-stone">
            <span>{tr('Varför det betyder något', 'Why it matters')}</span>
            <textarea rows={3} className={`${inputClass} resize-none`} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
          </label>
          <div className="flex gap-2">
            <Button type="submit" size="sm">{tr('Spara', 'Save')}</Button>
            <Button size="sm" variant="ghost" type="button" onClick={() => setForm(null)}>{tr('Avbryt', 'Cancel')}</Button>
          </div>
        </form>
      ) : (
        <Button size="sm" variant="outline" icon={<Plus className="h-4 w-4" aria-hidden="true" />} onClick={() => setForm({ id: null, title: '', description: '' })}>
          {tr('Nytt mål', 'New goal')}
        </Button>
      )}

      {goals.length > 0 && (
        <ul ref={list} className="divide-y divide-gold/15 border-t border-gold/15">
          {goals.map((goal) => {
            const reached = goal.status === 'completed'
            return (
              <li key={goal.id} data-goal={goal.id} className="scroll-mt-4 py-4">
                <p className="font-display text-xl leading-snug text-parchment [overflow-wrap:anywhere]">{goal.title}</p>
                {reached && <p className="flex items-center gap-1 text-sm text-forest-light"><Check className="h-4 w-4" aria-hidden="true" /> {tr('Uppnått', 'Reached')}</p>}
                {goal.description && <p className="mt-1 font-body text-lg leading-normal text-parchment-dark">{goal.description}</p>}
                {!!goal.updates?.length && <p className="mt-2 border-l border-gold/40 pl-4 font-body text-lg leading-snug text-parchment">{goal.updates.at(-1)!.text}</p>}
                {(goal.updates ?? []).length > 1 && <QuestHistory updates={goal.updates} />}
                {reached && state.followed?.id === goal.id && <div className="mt-2"><FollowPicker label={tr('Målet är nått. Välj vad du följer nu', 'The goal is reached. Choose what to follow now')} /></div>}
                <div className="-ml-3 mt-2 flex flex-wrap">
                  <FollowButton quest={goal} />
                  <Button size="sm" variant="ghost" className="h-10" onClick={() => setReached(goal, !reached)} icon={reached ? <RotateCcw className="h-4 w-4" aria-hidden="true" /> : <Check className="h-4 w-4" aria-hidden="true" />}>
                    {reached ? tr('Ta upp igen', 'Reopen') : tr('Uppnått', 'Reached')}
                  </Button>
                  <Button size="sm" variant="ghost" className="h-10" onClick={() => setForm({ id: goal.id, title: goal.title, description: goal.description ?? '' })} icon={<Pencil className="h-4 w-4" aria-hidden="true" />}>
                    {tr('Ändra', 'Edit')}
                  </Button>
                  <Button size="sm" variant="ghost" className="h-10" onClick={() => setDeleting(goal)} icon={<Trash2 className="h-4 w-4" aria-hidden="true" />}>
                    {tr('Ta bort', 'Delete')}
                  </Button>
                </div>
                <LinkedNotes questId={goal.id} />
              </li>
            )
          })}
        </ul>
      )}

      {openIdeas.length > 0 && (
        <section aria-labelledby="goal-ideas" className="space-y-3">
          <h3 id="goal-ideas" className="text-sm font-semibold text-gold">{tr('Från din bakgrund', 'From your background')}</h3>
          {openIdeas.map((idea) => (
            <div key={idea}>
              <p className="font-body text-lg leading-normal text-parchment-dark">{idea}</p>
              <div className="-ml-3 flex">
                <Button size="sm" variant="ghost" className="h-10" onClick={() => setForm(idea.length <= 140 ? { id: null, title: idea, description: '' } : { id: null, title: '', description: idea })}>
                  {tr('Gör till mål', 'Make it a goal')}
                </Button>
                <Button size="sm" variant="ghost" onClick={() => dismiss(idea)}>{tr('Inte nu', 'Not now')}</Button>
              </div>
            </div>
          ))}
        </section>
      )}

      <ConfirmDialog
        open={!!deleting}
        title={tr('Ta bort målet?', 'Delete the goal?')}
        message={tr('Målet och dess framsteg försvinner. Dagboken påverkas inte.', 'The goal and its progress are removed. The diary is not affected.')}
        confirmLabel={tr('Ta bort', 'Delete')}
        danger
        onConfirm={() => void remove()}
        onCancel={() => setDeleting(null)}
      />
    </div>
  )
}
