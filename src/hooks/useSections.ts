import { useLayoutEffect, useRef } from 'react'
import { useJournal } from './useJournal'
import { useLocal } from './useLocal'

/** Sections stay open or closed as the player left them. */
export function useSections(name: string, wanted?: string) {
  const { campaignId } = useJournal()
  const box = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useLocal<string[]>(`${campaignId}:sections:${name}`, [])
  useLayoutEffect(() => {
    if (!wanted) return
    setOpen((all) => (all.includes(wanted) ? all : [...all, wanted]))
    requestAnimationFrame(() => box.current?.querySelector(`[data-section="${CSS.escape(wanted)}"]`)?.scrollIntoView({ block: 'start' }))
  }, [wanted, setOpen])
  return { box, of: (id: string) => ({ open: open.includes(id), onToggle: () => setOpen((all) => (all.includes(id) ? all.filter((x) => x !== id) : [...all, id])) }) }
}
