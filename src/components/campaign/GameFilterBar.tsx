import { GAMES } from '@/games/registry'
import { useTr } from '@/lib/i18n'
import type { GameFilter } from '@/lib/theme'

/** Chooses what the list shows. Changes nothing in any campaign. */
export function GameFilterBar({ value, onChange }: { value: GameFilter; onChange: (filter: GameFilter) => void }) {
  const tr = useTr()
  const options = [{ id: 'all', name: tr('Alla spel', 'All games'), shortName: tr('Alla spel', 'All games') }, ...GAMES]
  return (
    <div role="group" aria-label={tr('Välj spel', 'Choose game')} className="flex flex-wrap gap-1">
      {options.map(({ id, name, shortName }) => (
        <button
          key={id}
          aria-pressed={value === id}
          aria-label={name}
          onClick={() => onChange(id)}
          className={`min-h-11 rounded-md border px-3 sm:px-3.5 text-sm transition-colors focus-ring ${value === id ? 'border-gold bg-gold/10 text-parchment' : 'border-navy text-stone hover:border-dusk hover:text-parchment'}`}
        >
          <span className="sm:hidden" aria-hidden="true">{shortName}</span><span className="hidden sm:inline" aria-hidden="true">{name}</span>
        </button>
      ))}
    </div>
  )
}
