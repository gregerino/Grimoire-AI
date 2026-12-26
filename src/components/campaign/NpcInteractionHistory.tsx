import { useDateFormat, useTr } from '@/lib/i18n'
import type { NpcInteractionLog } from '@/types/database'

interface Props {
  /** Newest first. */
  memories: NpcInteractionLog[]
  onOpenChapter?: (sessionId: string) => void
}

/** What has happened between the player and one person. */
export function NpcInteractionHistory({ memories, onOpenChapter }: Props) {
  const tr = useTr()
  const dates = useDateFormat()
  const mood = {
    positive: tr('Det gick bra', 'It went well'),
    negative: tr('Det gick illa', 'It went badly'),
    neutral: null,
  }

  if (memories.length === 0) return <p className="text-base text-stone">{tr('Ni har inget gemensamt minne än.', 'You share no memories yet.')}</p>

  return (
    <ul className="divide-y divide-gold/15">
      {memories.map((memory) => (
        <li key={memory.id} className="py-2.5">
          <p className="font-body text-lg leading-snug text-parchment">{memory.summary}</p>
          <p className="mt-0.5 flex flex-wrap gap-x-3 text-sm text-stone">
            <span>{dates.short(memory.created_at)}</span>
            {memory.sentiment && mood[memory.sentiment] && (
              <span className={memory.sentiment === 'positive' ? 'text-forest-light' : 'text-blood-light'}>{mood[memory.sentiment]}</span>
            )}
            {memory.session_id && onOpenChapter && (
              <button onClick={() => onOpenChapter(memory.session_id!)} className="rounded-sm text-gold underline underline-offset-4 focus-ring">
                {tr('Läs kapitlet', 'Read the chapter')}
              </button>
            )}
          </p>
        </li>
      ))}
    </ul>
  )
}
