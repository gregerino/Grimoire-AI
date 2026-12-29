import { useTr } from '@/lib/i18n'
import { AREA_IDS, type AreaId, type Areas } from './areas'

interface Props {
  areas: Areas
  inCombat: boolean
  /** Changes the player has not looked at. */
  unseen: number
  /** Someone in the group is down. */
  needsCare: boolean
  active: AreaId | null
  onSelect: (area: AreaId) => void
}

/** The areas. A row under the header on phones, a rail on wider screens. */
export function AreaNav({ areas, inCombat, unseen, needsCare, active, onSelect }: Props) {
  const tr = useTr()

  return (
    <nav
      aria-label={tr('Spelets områden', 'Game areas')}
      className="grid shrink-0 grid-cols-6 border-b border-navy/70 bg-midnight md:flex md:w-[5.875rem] md:flex-col md:gap-2 md:overflow-y-auto md:border-b-0 md:border-r md:py-4"
    >
      {AREA_IDS.map((id) => {
        const { icon: Icon, label } = areas[id]
        const selected = active === id
        const alert = (id === 'combat' && inCombat) || (id === 'party' && needsCare)
        return (
          <button
            key={id}
            data-area={id}
            onClick={() => onSelect(id)}
            aria-expanded={selected}
            className={`relative flex min-w-0 flex-col items-center gap-1 py-2 transition-colors focus-ring md:gap-1.5 md:py-3 ${
              selected ? 'text-gold' : alert ? 'text-blood-light' : 'text-stone hover:text-parchment'
            }`}
          >
            <Icon className="h-6 w-6 md:h-8 md:w-8" strokeWidth={1.25} aria-hidden="true" />
            <span className="side-nav max-w-full truncate">{tr(...label)}</span>
            {alert && <span className="sr-only">{id === 'party' ? tr('Någon är nere', 'Someone is down') : tr('Strid pågår', 'Fight in progress')}</span>}
            {alert && <span className="absolute right-[calc(50%-1.1rem)] top-1.5 h-2 w-2 rounded-full bg-blood-light" aria-hidden="true" />}
            {id === 'diary' && unseen > 0 && (
              <span className="absolute left-[calc(50%+0.35rem)] top-1 min-w-5 rounded-full bg-gold px-1 text-center text-xs font-semibold leading-5 text-dark-navy">
                {unseen > 99 ? '99+' : unseen}<span className="sr-only"> {tr('nyheter sedan sist', 'changes since last time')}</span>
              </span>
            )}
            {selected && <span className="absolute inset-x-3 bottom-0 h-0.5 bg-gold md:inset-x-auto md:inset-y-0 md:left-0 md:h-auto md:w-1.5" aria-hidden="true" />}
          </button>
        )
      })}
    </nav>
  )
}
