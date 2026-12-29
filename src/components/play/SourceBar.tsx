import { ArrowLeft } from 'lucide-react'
import { useTr } from '@/lib/i18n'
import type { Shown } from '@/lib/passage'

export type SourceResult = Shown | 'gone' | null

/** Says what was found when a source was opened, and leads back. */
export function SourceBar({ result, onBack, onPanel }: { result: SourceResult; onBack: () => void; /** Shows the panel again where it had to make room. */ onPanel?: () => void }) {
  const tr = useTr()
  const text = {
    marked: tr('Källan är markerad.', 'The source is marked.'),
    whole: tr('Här är källan.', 'This is the source.'),
    changed: tr('Texten har ändrats sedan anteckningen skrevs, så citatet kan inte markeras.', 'The text has changed since the note was written, so the quote cannot be marked.'),
    gone: tr('Källan finns inte kvar. Anteckningen är sparad.', 'The source no longer exists. The note is kept.'),
  }
  return (
    <div className="flex shrink-0 flex-wrap items-center gap-x-4 border-b border-gold/40 bg-dark-navy px-4 text-base text-parchment md:px-10">
      <button onClick={onBack} className="inline-flex min-h-11 items-center gap-1.5 rounded-sm text-gold underline underline-offset-4 focus-ring">
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />{tr('Tillbaka till scenen', 'Back to the scene')}
      </button>
      {onPanel && <button onClick={onPanel} className="min-h-11 rounded-sm text-gold underline underline-offset-4 focus-ring">{tr('Tillbaka till panelen', 'Back to the panel')}</button>}
      <span role="status" className="text-sm text-stone">{result && text[result]}</span>
    </div>
  )
}
