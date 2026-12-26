import { useTr } from '@/lib/i18n'
import { useCombatStore } from '@/stores/combatStore'
import { AREA_IDS, AREAS, type AreaId } from './areas'

interface Props {
  active: AreaId | null
  onSelect: (area: AreaId) => void
}

/** Five areas. A row under the header on phones, a rail on wider screens. */
export function AreaNav({ active, onSelect }: Props) {
  const tr = useTr()
  const inCombat = useCombatStore((s) => s.inCombat)

  return (
    <nav
      aria-label={tr('Spelets områden', 'Game areas')}
      className="grid shrink-0 grid-cols-5 border-b border-navy/70 bg-midnight md:flex md:w-[5.5rem] md:flex-col md:gap-1 md:border-b-0 md:border-r md:py-3"
    >
      {AREA_IDS.map((id) => {
        const { icon: Icon, label } = AREAS[id]
        const selected = active === id
        const alert = id === 'combat' && inCombat
        return (
          <button
            key={id}
            data-area={id}
            onClick={() => onSelect(id)}
            aria-expanded={selected}
            className={`relative flex min-w-0 flex-col items-center gap-1 px-1 py-2 text-xs transition-colors focus-ring md:py-2.5 ${
              selected ? 'text-gold' : alert ? 'text-blood-light' : 'text-stone hover:text-parchment'
            }`}
          >
            <Icon className="h-5 w-5" strokeWidth={1.5} aria-hidden="true" />
            <span className="max-w-full truncate">{tr(...label)}</span>
            {alert && <span className="sr-only">{tr('Strid pågår', 'Fight in progress')}</span>}
            {alert && <span className="absolute right-[calc(50%-1.1rem)] top-1.5 h-2 w-2 rounded-full bg-blood-light" aria-hidden="true" />}
            {selected && <span className="absolute inset-x-3 bottom-0 h-0.5 bg-gold md:inset-x-auto md:inset-y-2 md:left-0 md:h-auto md:w-0.5" aria-hidden="true" />}
          </button>
        )
      })}
    </nav>
  )
}
