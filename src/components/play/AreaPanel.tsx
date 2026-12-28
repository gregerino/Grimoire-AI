import { useEffect, useRef, type KeyboardEvent, type ReactNode } from 'react'
import { X } from 'lucide-react'
import { useMediaQuery } from '@/hooks/useMediaQuery'
import { useTr } from '@/lib/i18n'
import { areaTabs, type Areas, type OpenPanel } from './areas'

interface Props {
  areas: Areas
  panel: OpenPanel
  onChange: (panel: OpenPanel) => void
  onClose: () => void
  children: ReactNode
}

/** Beside the story when there is room, a full page on phones. */
export function AreaPanel({ areas, panel, onChange, onClose, children }: Props) {
  const tr = useTr()
  const wide = useMediaQuery('(min-width: 48rem)')
  const ref = useRef<HTMLElement>(null)
  const tabs = areaTabs(areas, panel.area)

  // On phones the panel covers the page, so focus moves into it.
  useEffect(() => {
    if (!wide) ref.current?.focus()
  }, [wide])

  const onTabKey = (e: KeyboardEvent, index: number) => {
    const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0
    if (!step) return
    e.preventDefault()
    const next = (index + step + tabs.length) % tabs.length
    onChange({ area: panel.area, tab: tabs[next][0] })
    ref.current?.querySelectorAll<HTMLElement>('[role="tab"]')[next]?.focus()
  }

  return (
    <aside
      ref={ref}
      tabIndex={-1}
      role={wide ? undefined : 'dialog'}
      aria-modal={wide ? undefined : true}
      aria-label={tr(...areas[panel.area].label)}
      onKeyDown={(e) => {
        // Dialogs opened from the panel handle Escape themselves.
        if (e.key === 'Escape' && ref.current?.contains(e.target as Node)) onClose()
      }}
      className="fixed inset-0 z-40 flex min-w-0 flex-col bg-dark-navy outline-none md:static md:z-10 md:w-[22rem] md:shrink-0 md:border-l md:border-navy/70 lg:w-[25rem]"
    >
      <div className="flex items-center justify-between px-5 pb-1 pt-4">
        <h2 className="font-display text-xl text-parchment">{tr(...areas[panel.area].label)}</h2>
        <button onClick={onClose} className="-mr-2 rounded-md p-2 text-stone hover:text-parchment focus-ring" aria-label={tr('Stäng', 'Close')}>
          <X className="h-5 w-5" strokeWidth={1.5} aria-hidden="true" />
        </button>
      </div>
      {tabs.length > 1 && (
        <div role="tablist" className="flex flex-wrap gap-x-4 border-b border-navy px-5">
          {tabs.map(([id, label], i) => (
            <button
              key={id}
              role="tab"
              id={`tab-${id}`}
              aria-selected={panel.tab === id}
              aria-controls="area-panel"
              tabIndex={panel.tab === id ? 0 : -1}
              onKeyDown={(e) => onTabKey(e, i)}
              onClick={() => onChange({ area: panel.area, tab: id })}
              className={`-mb-px border-b-2 py-2 text-sm transition-colors focus-ring ${
                panel.tab === id ? 'border-gold text-parchment' : 'border-transparent text-stone hover:text-parchment'
              }`}
            >
              {tr(...label)}
            </button>
          ))}
        </div>
      )}
      <div
        id="area-panel"
        role={tabs.length > 1 ? 'tabpanel' : undefined}
        aria-labelledby={tabs.length > 1 ? `tab-${panel.tab}` : undefined}
        className="flex-1 overflow-y-auto overscroll-contain p-5"
      >
        {children}
      </div>
    </aside>
  )
}
