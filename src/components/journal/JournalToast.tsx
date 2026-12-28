import { useEffect } from 'react'
import { X } from 'lucide-react'
import { useJournal } from '@/hooks/useJournal'
import { useTr } from '@/lib/i18n'

const link = 'min-h-10 rounded-sm px-1 text-gold underline underline-offset-4 focus-ring'

/** Says what happened to a note, and lets the player take it back. */
export function JournalToast() {
  const tr = useTr()
  const { toast, setToast, undo, edit } = useJournal()
  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(() => setToast(null), 12_000)
    return () => clearTimeout(timer)
  }, [toast, setToast])

  return (
    <div role="status" className="pointer-events-none fixed inset-x-0 top-36 z-[70] flex justify-center px-4 md:top-16">
      {toast && (
        <div className="pointer-events-auto flex items-center gap-3 rounded-lg border border-gold/40 bg-dark-navy px-4 py-1 text-base text-parchment shadow-card">
          <span>{toast.kind === 'saved' ? tr('Sparad', 'Saved') : toast.kind === 'removed' ? tr('Borttagen', 'Deleted') : tr('Kunde inte spara, försök igen', 'Could not save, try again')}</span>
          {toast.kind !== 'failed' && <button onClick={() => void undo()} className={link}>{tr('Ångra', 'Undo')}</button>}
          {toast.kind === 'saved' && <button onClick={() => edit(toast.entry)} className={link}>{tr('Ändra', 'Edit')}</button>}
          <button onClick={() => setToast(null)} className="-mr-2 rounded-md p-2.5 text-stone hover:text-parchment focus-ring" aria-label={tr('Stäng meddelandet', 'Dismiss message')}><X className="h-4 w-4" aria-hidden="true" /></button>
        </div>
      )}
    </div>
  )
}
