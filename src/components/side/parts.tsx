import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { ArrowLeft, ChevronDown, ChevronRight, MapPin, MoreHorizontal, User, type LucideIcon } from 'lucide-react'
import { placeStatus, placeType } from '@/components/world/place-labels'
import { useTr } from '@/lib/i18n'
import { dispositionLabel } from '@/lib/labels'
import type { Npc, WorldLocation } from '@/types/database'


interface FoldProps {
  title: string
  count?: number
  icon?: LucideIcon
  /** Said beside the title while it is closed. */
  hint?: ReactNode
  open: boolean
  onToggle: () => void
  /** Headings of the main lists are larger than those on a card. */
  small?: boolean
  children: ReactNode
}

/** A part that opens. What is inside is only made when it is shown. */
export function Fold({ title, count, icon: Icon, hint, open, onToggle, small, children }: FoldProps) {
  const id = useId()
  const Chevron = open ? ChevronDown : ChevronRight
  const box = useRef<HTMLElement>(null)
  const toggle = () => {
    onToggle()
    // What was just opened at the bottom of the panel would otherwise be out of sight.
    if (!open) requestAnimationFrame(() => box.current?.scrollIntoView({ block: 'nearest' }))
  }
  return (
    <section ref={box} aria-label={title} className="scroll-mt-2 border-t border-navy">
      <h3>
        <button onClick={toggle} aria-expanded={open} aria-controls={open ? id : undefined} className="flex min-h-14 w-full items-center gap-3 rounded-sm text-left text-parchment hover:text-gold focus-ring">
          {Icon && <Icon className="h-5 w-5 shrink-0 text-parchment-dark" strokeWidth={1.5} aria-hidden="true" />}
          <span className={small ? 'text-lg' : 'side-heading'}>{title}</span>
          {!!count && <span className="text-base text-stone">{count}</span>}
          <span className="min-w-0 flex-1 truncate text-right text-base text-stone">{!open && hint}</span>
          <Chevron className="h-5 w-5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
        </button>
      </h3>
      {open && <div id={id} className="pb-5 pt-1">{children}</div>}
    </section>
  )
}

/** A fold that remembers nothing. */
export function SmallFold({ start = false, ...props }: Omit<FoldProps, 'open' | 'onToggle' | 'small'> & { start?: boolean }) {
  const [open, setOpen] = useState(start)
  return <Fold {...props} small open={open} onToggle={() => setOpen(!open)} />
}

export function BackLink({ label, onClick }: { label: string; onClick: () => void }) {
  const tr = useTr()
  return (
    <button onClick={onClick} data-back className="-ml-1 mb-2 inline-flex min-h-11 max-w-full items-center gap-2 rounded-sm px-1 text-lg text-gold hover:text-gold-light focus-ring">
      <ArrowLeft className="h-5 w-5 shrink-0" strokeWidth={1.5} aria-hidden="true" /><span className="sr-only">{tr('Tillbaka till', 'Back to')} </span><span className="truncate">{label}</span>
    </button>
  )
}

/** The picture of a person, or a plain outline: nobody gets a face that the story has not given them. */
export function Face({ npc, className }: { npc: Npc; className: string }) {
  const [broken, setBroken] = useState<string | null>(null)
  return npc.portrait_url && broken !== npc.portrait_url
    ? <img src={npc.portrait_url} alt="" loading="lazy" onError={() => setBroken(npc.portrait_url)} className={`${className} shrink-0 rounded-md border border-navy object-cover`} />
    : <span aria-hidden="true" className={`${className} flex shrink-0 items-center justify-center rounded-md border border-dashed border-stone/70 bg-midnight text-stone`}><User className="h-2/5 w-2/5" strokeWidth={1.25} /></span>
}

export function PlaceFace({ place, className }: { place: WorldLocation; className: string }) {
  const [broken, setBroken] = useState<string | null>(null)
  const { icon: Icon } = placeType(place.type)
  return place.image_url && broken !== place.image_url
    ? <img src={place.image_url} alt="" loading="lazy" onError={() => setBroken(place.image_url)} className={`${className} shrink-0 rounded-md border border-navy object-cover`} />
    : <span aria-hidden="true" className={`${className} flex shrink-0 items-center justify-center rounded-md border border-navy bg-midnight text-gold`}><Icon className="h-6 w-6" strokeWidth={1.25} /></span>
}

const row = 'group flex min-h-16 w-full items-center gap-4 rounded-sm py-2.5 text-left focus-ring'

export function PersonRow({ npc, line, text, onOpen }: { npc: Npc; line?: string; text?: string | null; onOpen: () => void }) {
  const tr = useTr()
  const about = line ?? [dispositionLabel(npc.disposition, tr), !npc.is_alive && tr('Död', 'Dead'), npc.occupation ?? npc.race, npc.location].filter(Boolean).join(' · ')
  return (
    <button onClick={onOpen} className={row}>
      <Face npc={npc} className="h-14 w-14" />
      <span className="min-w-0 flex-1">
        <span className="block text-lg font-semibold leading-tight text-parchment [overflow-wrap:anywhere] group-hover:text-gold">{npc.name}</span>
        {about && <span className="block text-base leading-snug text-stone [overflow-wrap:anywhere]">{about}</span>}
        {text && <span className="mt-0.5 line-clamp-2 text-base leading-snug text-parchment-dark">{text}</span>}
      </span>
      <ChevronRight className="h-5 w-5 shrink-0 text-parchment-dark" strokeWidth={1.75} aria-hidden="true" />
    </button>
  )
}

export function PlaceRow({ place, here, isNew, line, plain, onOpen }: { place: WorldLocation; here?: boolean; isNew?: boolean; line?: string; /** Only the name, in a short list on a card. */ plain?: boolean; onOpen: () => void }) {
  const tr = useTr()
  if (plain) return (
    <button onClick={onOpen} className="group flex min-h-11 w-full items-center gap-3 rounded-sm py-1.5 pl-8 text-left focus-ring">
      <span className="min-w-0 flex-1 text-lg leading-snug text-parchment [overflow-wrap:anywhere] group-hover:text-gold">{place.name}{here && <span className="text-base text-stone"> · {tr('Du är här', 'You are here')}</span>}</span>
      <ChevronRight className="h-5 w-5 shrink-0 text-parchment-dark" strokeWidth={1.75} aria-hidden="true" />
    </button>
  )
  const status = placeStatus(place.status)
  return (
    <button onClick={onOpen} className={row}>
      <PlaceFace place={place} className="h-14 w-20" />
      <span className="min-w-0 flex-1">
        <span className="block text-lg font-semibold leading-tight text-parchment [overflow-wrap:anywhere] group-hover:text-gold">
          {place.name}{isNew && <span className="ml-2 rounded border border-gold/50 px-1.5 align-middle text-sm font-normal text-gold">{tr('Ny', 'New')}</span>}
        </span>
        <span className="flex items-center gap-2 text-base leading-snug text-stone">
          <span className={`h-2 w-2 shrink-0 rounded-full ${here ? 'bg-forest-light' : status.dot}`} aria-hidden="true" />
          <span className="truncate">{here ? tr('Du är här', 'You are here') : [tr(...placeType(place.type).label), tr(...status.label)].join(' · ')}{line && ` · ${line}`}</span>
        </span>
      </span>
      <ChevronRight className="h-5 w-5 shrink-0 text-parchment-dark" strokeWidth={1.75} aria-hidden="true" />
    </button>
  )
}

export function PlaceLink({ name, onOpen }: { name: string; onOpen: () => void }) {
  return (
    <button onClick={onOpen} className="inline-flex min-h-10 min-w-0 items-center gap-2 rounded-sm text-left text-lg text-gold focus-ring">
      <MapPin className="h-5 w-5 shrink-0" strokeWidth={1.5} aria-hidden="true" /><span className="underline underline-offset-4 [overflow-wrap:anywhere]">{name}</span>
    </button>
  )
}

export interface MenuItem { icon: LucideIcon; label: string; onSelect: () => void; danger?: boolean; disabled?: boolean }

/** What is seldom done, behind one button. */
export function MoreMenu({ label, items }: { label: string; items: MenuItem[] }) {
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (!open) return
    box.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus()
    const away = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false) }
    document.addEventListener('pointerdown', away)
    return () => document.removeEventListener('pointerdown', away)
  }, [open])
  return (
    <div
      ref={box} className="relative shrink-0"
      onKeyDown={(e) => {
        if (!open) return
        if (e.key === 'Escape') { e.stopPropagation(); setOpen(false); button.current?.focus() }
        const step = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0
        if (!step) return
        e.preventDefault()
        const all = [...box.current!.querySelectorAll<HTMLElement>('[role="menuitem"]:not(:disabled)')]
        all[(all.indexOf(document.activeElement as HTMLElement) + step + all.length) % all.length]?.focus()
      }}
    >
      <button ref={button} onClick={() => setOpen(!open)} aria-haspopup="menu" aria-expanded={open} aria-label={label} className="-mr-2 flex h-11 w-11 items-center justify-center rounded-md text-parchment hover:text-gold focus-ring">
        <MoreHorizontal className="h-7 w-7" strokeWidth={1.75} aria-hidden="true" />
      </button>
      {open && (
        <div role="menu" aria-label={label} className="absolute right-0 top-full z-20 w-64 max-w-[80vw] rounded-md border border-navy bg-midnight py-1 shadow-card">
          {items.map(({ icon: Icon, label: name, onSelect, danger, disabled }) => (
            <button key={name} role="menuitem" disabled={disabled} onClick={() => { setOpen(false); button.current?.focus(); onSelect() }}
              className={`flex min-h-11 w-full items-center gap-3 px-4 text-left text-base hover:bg-gold/10 focus-ring disabled:opacity-50 ${danger ? 'text-blood-light' : 'text-parchment'}`}>
              <Icon className="h-4 w-4 shrink-0" strokeWidth={1.5} aria-hidden="true" />{name}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
