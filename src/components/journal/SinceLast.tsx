import { useEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/Button'
import { useJournal } from '@/hooks/useJournal'
import { useTr } from '@/lib/i18n'
import type { TurnChanges } from '@/lib/journal'
import { turnSource } from '@/lib/now'
import { ChangeRows } from './ChangesList'

const FIRST = 3
const SEEN_AFTER_MS = 1200

/** What has changed since the player last looked. Read once it has really been on screen. */
export function SinceLast() {
  const tr = useTr()
  const { unseen, markSeen } = useJournal()
  const box = useRef<HTMLElement>(null)
  const [all, setAll] = useState(false)
  /** Stays on the page after it has been marked as read. */
  const [kept, setKept] = useState<TurnChanges[]>([])
  const shown = unseen.length > 0 ? unseen : kept
  const visible = all ? shown : shown.slice(0, FIRST)
  const newest = unseen[0]?.created_at

  const mark = useRef(markSeen)
  useEffect(() => { mark.current = markSeen })
  useEffect(() => {
    // With more than fits, the player says when it is read.
    if (!newest || !box.current || unseen.length > FIRST) return
    let timer: ReturnType<typeof setTimeout>
    const observer = new IntersectionObserver(([entry]) => {
      clearTimeout(timer)
      if (entry.isIntersecting && document.visibilityState === 'visible') timer = setTimeout(() => { setKept(unseen); void mark.current(newest) }, SEEN_AFTER_MS)
    }, { threshold: 0.6 })
    observer.observe(box.current)
    return () => { clearTimeout(timer); observer.disconnect() }
  }, [newest, unseen])

  if (shown.length === 0) return null
  return (
    <section ref={box} aria-label={tr('Sedan sist', 'Since last time')} className="border-l-2 border-gold pl-4">
      <h3 className="font-display text-lg text-parchment">{tr('Sedan sist', 'Since last time')}</h3>
      {visible.map((turn) => <ChangeRows key={turn.message_id} changes={turn.changes} source={turnSource(turn)} />)}
      <div className="flex flex-wrap gap-x-4">
        {shown.length > FIRST && !all && <button onClick={() => setAll(true)} className="min-h-10 rounded-sm text-sm text-gold underline underline-offset-4 focus-ring">{tr('Visa äldre', 'Show older')} ({shown.length - FIRST})</button>}
        {unseen.length > FIRST && <Button size="sm" variant="ghost" className="h-10" onClick={() => { setKept(unseen); void markSeen(newest) }}>{tr('Markera som läst', 'Mark as read')}</Button>}
      </div>
    </section>
  )
}
