import { useTr } from '@/lib/i18n'
import { WOUNDS } from '../data'
import { maxHealth } from '../state'
import type { GameView } from '../view'
import { Icon } from './parts'
import { activeWeapon, survivorOf } from './text'

/** Health, weapon, ammunition and conditions: always in sight. */
export function Status({ game, onOpen }: { game: GameView; onOpen: () => void }) {
  const tr = useTr()
  const s = survivorOf(game)
  const max = maxHealth(s)
  const weapon = activeWeapon(s)
  const low = s.health <= max / 4
  const conditions = [
    ...s.wounds.map((w) => tr(...WOUNDS[w].name)),
    ...(s.infection && !s.immune ? [tr('Smittad', 'Infected')] : []),
    ...(s.trauma ? [`${tr('Trauma', 'Trauma')} ${s.trauma}`] : []),
    ...(s.zone?.spores && !s.worn.includes('gasMask') ? [tr('Sporer', 'Spores')] : []),
  ]
  return (
    <button
      onClick={onOpen}
      className="flex w-full shrink-0 flex-wrap items-center gap-x-5 gap-y-1 border-b border-navy bg-dark-navy px-4 py-2 text-left text-sm text-parchment focus-ring md:px-5"
      aria-label={tr('Öppna överlevarens läge', "Open the survivor's status")}
    >
      <span className={`flex items-center gap-1.5 tabular-nums ${low ? 'text-blood-light' : ''}`}>
        <Icon name={low ? 'warning' : 'health'} className="h-4 w-4" />
        <span>{tr('Hälsa', 'Health')} {s.health}/{max}</span>
      </span>
      <span className="flex min-w-0 items-center gap-1.5">
        <Icon name="ammo" className="h-4 w-4 text-stone" />
        <span className="truncate">{tr(...weapon.name)}</span>
        {weapon.loaded != null && <span className="whitespace-nowrap tabular-nums text-stone">{weapon.loaded} {tr('laddade', 'loaded')} + {weapon.reserve}</span>}
        {weapon.durability != null && <span className="whitespace-nowrap tabular-nums text-stone">{weapon.durability} {tr('träffar kvar', 'hits left')}</span>}
      </span>
      {conditions.length > 0 && (
        <span className="flex min-w-0 items-center gap-1.5 text-blood-light"><Icon name="warning" className="h-4 w-4" />{conditions.join(', ')}</span>
      )}
    </button>
  )
}
