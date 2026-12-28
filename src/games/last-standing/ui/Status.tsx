import { useTr } from '@/lib/i18n'
import { WOUNDS } from '../data'
import { gunStats, maxHealth } from '../state'
import type { GameView } from '../view'
import { Icon } from './parts'
import { activeWeapon, survivorOf } from './text'

/** Health, weapon, ammunition and conditions: always in sight. */
export function Status({ game, onOpen }: { game: GameView; onOpen: (part: 'health' | 'gear') => void }) {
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
  const ammo = weapon.gun ? `${weapon.loaded}/${gunStats(weapon.gun).capacity} · ${tr('Reserv', 'Reserve')} ${weapon.reserve}`
    : weapon.durability != null ? `${weapon.durability} ${tr('träffar kvar', 'hits left')}` : null
  return (
    <div className="flex w-full shrink-0 flex-wrap items-center gap-x-3 border-b border-navy bg-dark-navy px-2 text-sm text-parchment md:px-3">
      <button onClick={() => onOpen('health')} aria-label={`${tr('Öppna överlevarens läge', "Open the survivor's status")}. ${[`${tr('Hälsa', 'Health')} ${s.health}/${max}`, ...conditions].join(', ')}`} className="flex min-h-10 min-w-0 flex-wrap items-center gap-x-3 rounded-sm px-2 text-left focus-ring">
        <span className={`flex items-center gap-1.5 tabular-nums ${low ? 'text-blood-light' : ''}`}>
          <Icon name={low ? 'warning' : 'health'} className="h-4 w-4" />
          <span>{tr('Hälsa', 'Health')} {s.health}/{max}</span>
        </span>
        {conditions.length > 0 && <span className="flex min-w-0 items-center gap-1.5 text-blood-light"><Icon name="warning" className="h-4 w-4" />{conditions.join(', ')}</span>}
      </button>
      <button onClick={() => onOpen('gear')} aria-label={`${tr('Öppna utrustningen', 'Open the gear')}. ${[tr(...weapon.name), ammo].filter(Boolean).join(' ')}`} className="flex min-h-10 min-w-0 items-center gap-1.5 rounded-sm px-2 text-left focus-ring">
        <Icon name="ammo" className="h-4 w-4 text-stone" />
        <span className="truncate">{tr(...weapon.name)}</span>
        {ammo && <span className="whitespace-nowrap tabular-nums text-stone">{ammo}</span>}
      </button>
    </div>
  )
}
