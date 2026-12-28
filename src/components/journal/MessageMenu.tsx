import { useId, useState } from 'react'
import { NotebookPen } from 'lucide-react'
import { useJournal } from '@/hooks/useJournal'
import { useTr } from '@/lib/i18n'
import { paragraphsOf, selectedPassage, type Passage } from '@/lib/passage'
import { PassageActions } from './PassageActions'

/** The same as marking words, for keyboards and touch: choose a paragraph and what to do with it. */
export function MessageMenu({ messageId, latest }: { messageId: string; latest: boolean }) {
  const tr = useTr()
  const { status } = useJournal()
  const id = useId()
  const [open, setOpen] = useState<{ passages: Passage[]; chosen: number } | null>(null)
  if (status !== 'ready') return null

  const toggle = () => {
    if (open) return setOpen(null)
    const root = document.querySelector<HTMLElement>(`[data-quotable][data-message="${messageId}"]`)
    if (!root) return
    const marked = selectedPassage()?.passage
    const passages = [...(marked?.messageId === messageId ? [marked] : []), ...paragraphsOf(root)]
    if (passages.length > 0) setOpen({ passages, chosen: 0 })
  }

  return (
    <div className="font-ui" onKeyDown={(e) => { if (e.key === 'Escape' && open) { e.stopPropagation(); setOpen(null) } }}>
      <button onMouseDown={(e) => e.preventDefault()} onClick={toggle} aria-expanded={!!open} aria-controls={id} className="inline-flex min-h-9 items-center gap-1.5 rounded-md text-sm text-stone hover:text-gold focus-ring">
        <NotebookPen className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />{tr('Spara ur texten', 'Save from the text')}
      </button>
      {open && (
        <div id={id} className="mt-1 rounded-lg border border-navy bg-dark-navy p-2">
          {open.passages.length > 1 && (
            <select aria-label={tr('Vilket stycke?', 'Which paragraph?')} value={open.chosen} onChange={(e) => setOpen({ ...open, chosen: Number(e.target.value) })} className="mb-1 w-full rounded-md border border-navy bg-midnight px-3 py-2 text-base text-parchment focus-ring">
              {open.passages.map((p, i) => <option key={i} value={i}>{p.quote.length > 90 ? `${p.quote.slice(0, 90)}…` : p.quote}</option>)}
            </select>
          )}
          <div className="flex flex-wrap"><PassageActions passage={open.passages[open.chosen]} latest={latest} onDone={() => setOpen(null)} /></div>
        </div>
      )}
    </div>
  )
}
