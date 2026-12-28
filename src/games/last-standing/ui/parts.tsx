import type { ReactNode } from 'react'
import { useTr } from '@/lib/i18n'

export type IconName = 'ammo' | 'bag' | 'camp' | 'compass' | 'd10' | 'eye' | 'health' | 'journal' | 'lamp' | 'map' | 'medical' | 'parts' | 'pills' | 'radio' | 'survivor' | 'warning'

/** Decorative: always beside a text. */
export function Icon({ name, className = 'h-5 w-5' }: { name: IconName; className?: string }) {
  return <span aria-hidden="true" className={`game-icon shrink-0 ${className}`} style={{ '--icon': `url(/games/last-standing/icons/${name}.svg)` } as React.CSSProperties} />
}

export function Page({ page }: { page: number | null | undefined }) {
  const tr = useTr()
  return page ? <span className="whitespace-nowrap text-sm text-stone">{tr('s.', 'p.')} {page}</span> : null
}

export function Section({ title, icon, children }: { title: string; icon?: IconName; children: ReactNode }) {
  return (
    <section className="border-t border-navy py-4 first:border-t-0 first:pt-0">
      <h3 className="mb-2 flex items-center gap-2 font-display text-lg text-parchment">{icon && <Icon name={icon} className="h-5 w-5 text-stone" />}{title}</h3>
      {children}
    </section>
  )
}
