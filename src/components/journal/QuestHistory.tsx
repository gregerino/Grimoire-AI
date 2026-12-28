import { useState } from 'react'
import { useJournal } from '@/hooks/useJournal'
import { useDateFormat, useTr } from '@/lib/i18n'
import { chapterNumber, questHistory } from '@/lib/now'
import type { Quest } from '@/types/database'

/** Everything that has happened, in the order it was played and in its own words. */
export function QuestHistory({ updates }: { updates: Quest['updates'] }) {
  const tr = useTr()
  const dates = useDateFormat()
  const { sessions, nav } = useJournal()
  const [open, setOpen] = useState(false)
  if (updates.length === 0) return null
  return (
    <div>
      <button onClick={() => setOpen(!open)} aria-expanded={open} className="min-h-10 rounded-sm text-base text-gold underline underline-offset-4 focus-ring">
        {open ? tr('Dölj historik', 'Hide history') : `${tr('Visa historik', 'Show history')} (${updates.length})`}
      </button>
      {open && (
        <ol className="mt-1 space-y-3" aria-label={tr('Historik', 'History')}>
          {questHistory(updates, sessions).map(({ session, day, items }, i) => {
            const number = session && chapterNumber(sessions, session.id)
            const when = [number ? `${tr('Kapitel', 'Chapter')} ${number}` : session ? tr('Den här sessionen', 'This session') : dates.short(items[0].timestamp), day != null && `${tr('Dag', 'Day')} ${day}`].filter(Boolean).join(' · ')
            return (
              <li key={i}>
                {number
                  ? <button onClick={() => nav.openSource({ kind: 'chapter', sessionId: session!.id, messageId: null })} className="min-h-8 rounded-sm text-sm text-stone underline underline-offset-4 hover:text-gold focus-ring">{when}</button>
                  : <p className="text-sm text-stone">{when}</p>}
                <ul className="mt-1 space-y-1.5 border-l border-gold/40 pl-4">
                  {items.map((u, j) => <li key={j} className="font-body text-lg leading-snug text-parchment">{u.text}</li>)}
                </ul>
              </li>
            )
          })}
        </ol>
      )}
    </div>
  )
}
