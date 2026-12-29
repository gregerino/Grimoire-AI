import { useEffect, useRef } from 'react'
import { X } from 'lucide-react'
import { NoteForm } from '@/components/side/NoteForm'
import { editKey, useJournal } from '@/hooks/useJournal'
import { useTr } from '@/lib/i18n'
import type { JournalEntry } from '@/lib/journal'

/** A note over the page, for pages without the side panel. `note` is a saved note, or 'new'. */
export function NoteEditor({ note, onClose }: { note: JournalEntry | 'new' | null; onClose: () => void }) {
  return note ? <Editor key={note === 'new' ? 'new' : note.id} note={note} onClose={onClose} /> : null
}

function Editor({ note, onClose }: { note: JournalEntry | 'new'; onClose: () => void }) {
  const tr = useTr()
  const { quickStart, waiting, keepDraft } = useJournal()
  const opener = useRef(document.activeElement as HTMLElement | null)
  useEffect(() => {
    const back = opener.current
    return () => { if (back?.isConnected) back.focus({ preventScroll: true }) }
  }, [])
  const title = note === 'new' ? tr('Ny anteckning', 'New note') : tr('Ändra anteckning', 'Edit note')
  const close = () => { if (waiting) keepDraft(); onClose() }

  return (
    <section
      role="dialog"
      aria-label={title}
      // Keeps what was written.
      onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); close() } }}
      className="side-panel fixed inset-x-0 bottom-[calc(100dvh-var(--app-height,100dvh))] z-[60] flex max-h-[min(38rem,calc(var(--app-height,100dvh)-1rem))] flex-col rounded-t-xl border border-gold/40 bg-dark-navy shadow-card md:inset-x-auto md:bottom-5 md:right-5 md:w-[28rem] md:rounded-xl"
    >
      <div className="flex items-center justify-between px-4 pt-3">
        <h2 className="side-heading">{title}</h2>
        <button onClick={close} className="-mr-2 rounded-md p-2.5 text-stone hover:text-parchment focus-ring" aria-label={tr('Stäng och behåll utkastet', 'Close and keep the draft')}>
          <X className="h-5 w-5" strokeWidth={1.5} aria-hidden="true" />
        </button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4 pt-2">
        {note === 'new'
          ? <NoteForm draftKey="quick" start={quickStart} focus={1} onSaved={onClose} />
          : <NoteForm draftKey={editKey(note.id)} start={note} entry={note} focus={1} onSaved={onClose} onCancel={onClose} />}
      </div>
    </section>
  )
}
