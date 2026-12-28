import { useJournal } from '@/hooks/useJournal'
import { useTr } from '@/lib/i18n'
import { followable } from '@/lib/now'

/** Lets the player choose what to follow. Shown only when there is something to choose. */
export function FollowPicker({ label }: { label: string }) {
  const tr = useTr()
  const { status, quests, state, follow } = useJournal()
  const open = followable(quests).filter((q) => q.id !== state.followed?.id)
  if (status !== 'ready' || open.length === 0) return null
  const goals = open.filter((q) => q.priority === 'personal')
  const world = open.filter((q) => q.priority !== 'personal')
  return (
    <select
      aria-label={label}
      value=""
      onChange={(e) => { const q = open.find((x) => x.id === e.target.value); if (q) void follow({ kind: q.priority === 'personal' ? 'goal' : 'quest', id: q.id }) }}
      className="min-h-10 w-full rounded-md border border-navy bg-midnight px-3 text-base text-parchment focus-ring"
    >
      <option value="">{label}</option>
      {world.length > 0 && <optgroup label={tr('Uppdrag', 'Quests')}>{world.map((q) => <option key={q.id} value={q.id}>{q.title}</option>)}</optgroup>}
      {goals.length > 0 && <optgroup label={tr('Egna mål', 'Own goals')}>{goals.map((q) => <option key={q.id} value={q.id}>{q.title}</option>)}</optgroup>}
    </select>
  )
}
