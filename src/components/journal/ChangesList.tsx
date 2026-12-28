import { useState } from 'react'
import { ChevronRight } from 'lucide-react'
import { useJournal } from '@/hooks/useJournal'
import { useTr } from '@/lib/i18n'
import { changeText, type Change, type Source } from '@/lib/journal'

const FIRST = 3

/** Rows made from saved data, never from the story's words. Each leads to what changed. */
export function ChangeRows({ changes, source }: { changes: Change[]; source?: Source }) {
  const tr = useTr()
  const { nav } = useJournal()
  const [all, setAll] = useState(false)
  const shown = all ? changes : changes.slice(0, FIRST)
  return (
    <div>
      <ul>
        {shown.map((c) => (
          <li key={c.key}>
            <button
              onClick={() => (c.target.type === 'event' && source ? nav.openSource(source) : nav.openTarget(c.target.type, c.target.id))}
              className="group flex min-h-10 w-full items-center gap-2 rounded-sm py-1 text-left text-base tabular-nums text-parchment-dark hover:text-gold focus-ring"
            >
              <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{changeText(c, tr)}</span>
              <ChevronRight className="h-4 w-4 shrink-0 text-stone group-hover:text-gold" strokeWidth={1.5} aria-hidden="true" />
            </button>
          </li>
        ))}
      </ul>
      {changes.length > FIRST && (
        <button onClick={() => setAll(!all)} aria-expanded={all} className="min-h-10 rounded-sm text-sm text-gold underline underline-offset-4 focus-ring">
          {all ? tr('Visa färre', 'Show fewer') : `${tr('Visa alla', 'Show all')} (${changes.length})`}
        </button>
      )}
    </div>
  )
}

/** Under the reply that caused them. */
export function ChangesList({ changes }: { changes: Change[] }) {
  const tr = useTr()
  return (
    <details open className="mt-3 max-w-md border-l-2 border-gold/40 pl-3 font-ui">
      <summary className="cursor-pointer rounded-sm py-1 text-sm text-stone hover:text-parchment focus-ring">{tr('Det här ändrades', 'What changed')} ({changes.length})</summary>
      <ChangeRows changes={changes} />
    </details>
  )
}
