import { useEffect, useState } from 'react'
import { useJournal } from '@/hooks/useJournal'
import { useTr } from '@/lib/i18n'
import { selectedPassage, type Passage } from '@/lib/passage'
import { PassageActions } from './PassageActions'

interface At { passage: Passage; left: number; top?: number; bottom?: number }
const WIDTH = 560

/** Appears beside marked words in the story. Copying works as usual. */
export function SelectionMenu({ latestMessageId }: { latestMessageId: string | null }) {
  const tr = useTr()
  const { status } = useJournal()
  const [at, setAt] = useState<At | null>(null)

  useEffect(() => {
    if (status !== 'ready') return
    let timer: ReturnType<typeof setTimeout>
    const update = () => {
      const found = selectedPassage()
      if (!found) return setAt(null)
      const { rect, passage } = found
      // Phones show their own menu above the words, so this one goes below.
      const below = window.matchMedia('(pointer: coarse)').matches || rect.top < 130
      const width = Math.min(WIDTH, window.innerWidth - 16)
      setAt({
        passage, left: Math.max(8, Math.min(rect.left + rect.width / 2 - width / 2, window.innerWidth - width - 8)),
        ...(below ? { top: Math.max(64, Math.min(rect.bottom + 12, window.innerHeight - 120)) } : { bottom: Math.max(8, window.innerHeight - rect.top + 8) }),
      })
    }
    const later = () => { clearTimeout(timer); timer = setTimeout(update, 120) }
    document.addEventListener('selectionchange', later)
    document.addEventListener('scroll', later, true)
    return () => {
      clearTimeout(timer)
      document.removeEventListener('selectionchange', later)
      document.removeEventListener('scroll', later, true)
    }
  }, [status])

  if (!at) return null
  return (
    <div role="toolbar" aria-label={tr('Markerad text', 'Marked text')} style={{ left: at.left, top: at.top, bottom: at.bottom, maxWidth: Math.min(WIDTH, window.innerWidth - 16) }} className="fixed z-[55] flex flex-wrap rounded-lg border border-gold/40 bg-dark-navy p-1 shadow-card">
      <PassageActions passage={at.passage} latest={at.passage.messageId === latestMessageId} onDone={() => { window.getSelection()?.removeAllRanges(); setAt(null) }} />
    </div>
  )
}
