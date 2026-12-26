import { useEffect, useState, type FormEvent } from 'react'
import { Check, Pencil, Plus, RotateCcw, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'
import { SkeletonList } from '@/components/ui/Skeleton'
import { useRealtimeTable } from '@/hooks/useRealtimeTable'
import { getCharacterSheet } from '@/lib/api'
import { say } from '@/lib/errors'
import { useDateFormat, useTr } from '@/lib/i18n'
import { supabase } from '@/lib/supabase'
import type { Quest } from '@/types/database'

interface Props {
  campaignId: string
  /** Words the player picked in the diary. Opens the form with them. */
  draft?: string | null
}

interface Form { id: string | null; title: string; description: string }

const inputClass = 'w-full rounded-md border border-navy bg-midnight px-3 py-2 text-base text-parchment placeholder-mist focus-ring'

const dismissedKey = (campaignId: string) => `grimoire-goal-ideas:${campaignId}`
const readDismissed = (campaignId: string): string[] => {
  try {
    return JSON.parse(localStorage.getItem(dismissedKey(campaignId)) ?? '[]')
  } catch {
    return []
  }
}

/** Goals the player has set for their character. The DM can only add progress. */
export function GoalsTab({ campaignId, draft }: Props) {
  const tr = useTr()
  const dates = useDateFormat()
  const { rows, loading, refetch } = useRealtimeTable<Quest>({ table: 'quests', campaignId })
  const [form, setForm] = useState<Form | null>(draft != null ? { id: null, title: draft, description: '' } : null)
  const [deleting, setDeleting] = useState<Quest | null>(null)
  const [ideas, setIdeas] = useState<string[]>([])
  const [dismissed, setDismissed] = useState(() => readDismissed(campaignId))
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

  const dismiss = (idea: string) => {
    const next = [...dismissed, idea]
    setDismissed(next)
    try {
      localStorage.setItem(dismissedKey(campaignId), JSON.stringify(next))
    } catch { /* it comes back next time */ }
  }

  if (loading) return <SkeletonList rows={3} />
  const openIdeas = ideas.filter((idea) => !dismissed.includes(idea) && !goals.some((g) => g.description === idea || g.title === idea))

  return (
    <div className="space-y-6">
      <p className="text-base text-stone">
        {tr('Vad vill din karaktär? Du bestämmer vad målet betyder och när det är nått.', 'What does your character want? You decide what a goal means and when it is reached.')}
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
        <ul className="divide-y divide-gold/15 border-t border-gold/15">
          {goals.map((goal) => {
            const reached = goal.status === 'completed'
            return (
              <li key={goal.id} className="py-4">
                <p className="font-display text-xl leading-snug text-parchment [overflow-wrap:anywhere]">{goal.title}</p>
                {reached && <p className="flex items-center gap-1 text-sm text-forest-light"><Check className="h-4 w-4" aria-hidden="true" /> {tr('Uppnått', 'Reached')}</p>}
                {goal.description && <p className="mt-1 font-body text-lg leading-normal text-parchment-dark">{goal.description}</p>}
                {(goal.updates ?? []).length > 0 && (
                  <ul className="mt-3 space-y-2 border-l border-gold/40 pl-4" aria-label={tr('Framsteg', 'Progress')}>
                    {goal.updates.map((update, i) => (
                      <li key={i} className="font-body text-lg leading-snug text-parchment">
                        {update.text} <span className="font-ui text-sm text-stone">{dates.short(update.timestamp)}</span>
                      </li>
                    ))}
                  </ul>
                )}
                <div className="-ml-3 mt-2 flex flex-wrap">
                  <Button size="sm" variant="ghost" onClick={() => setReached(goal, !reached)} icon={reached ? <RotateCcw className="h-4 w-4" aria-hidden="true" /> : <Check className="h-4 w-4" aria-hidden="true" />}>
                    {reached ? tr('Ta upp igen', 'Reopen') : tr('Uppnått', 'Reached')}
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => setForm({ id: goal.id, title: goal.title, description: goal.description ?? '' })} icon={<Pencil className="h-4 w-4" aria-hidden="true" />}>
                    {tr('Ändra', 'Edit')}
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => setDeleting(goal)} icon={<Trash2 className="h-4 w-4" aria-hidden="true" />}>
                    {tr('Ta bort', 'Delete')}
                  </Button>
                </div>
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
                <Button size="sm" variant="ghost" onClick={() => setForm(idea.length <= 140 ? { id: null, title: idea, description: '' } : { id: null, title: '', description: idea })}>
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
