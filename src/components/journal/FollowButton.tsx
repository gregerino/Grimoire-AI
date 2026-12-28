import { Bookmark, BookmarkCheck } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { useJournal } from '@/hooks/useJournal'
import { useTr } from '@/lib/i18n'
import type { Quest } from '@/types/database'

/** One quest or goal is followed at a time. Following changes nothing in the story. */
export function FollowButton({ quest }: { quest: Quest }) {
  const tr = useTr()
  const { status, state, follow } = useJournal()
  if (status !== 'ready') return null
  const on = state.followed?.id === quest.id
  return (
    <Button size="sm" variant="ghost" className="h-10" aria-label={`${on ? tr('Sluta följa', 'Stop following') : tr('Följ', 'Follow')}: ${quest.title}`}
      icon={on ? <BookmarkCheck className="h-4 w-4 text-gold" aria-hidden="true" /> : <Bookmark className="h-4 w-4" aria-hidden="true" />}
      onClick={() => void follow(on ? null : { kind: quest.priority === 'personal' ? 'goal' : 'quest', id: quest.id })}>
      {on ? tr('Sluta följa', 'Stop following') : tr('Följ', 'Follow')}
    </Button>
  )
}
