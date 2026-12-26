import { useEffect } from 'react'
import { X } from 'lucide-react'
import { useTr } from '@/lib/i18n'
import { ItemIcon, rarityLabel } from '@/lib/labels'

interface LootItem {
  name: string
  category: string
  rarity?: string
  description?: string
}

interface Props {
  items: LootItem[]
  currency?: { gp?: number; sp?: number; cp?: number }
  onClose: () => void
  onPlaySfx?: () => void
}

/** Shows what was found beside the story. Never takes focus or keystrokes. */
export function LootReveal({ items, currency, onClose, onPlaySfx }: Props) {
  const tr = useTr()

  useEffect(() => { onPlaySfx?.() }, [onPlaySfx])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const coins = (['gp', 'sp', 'cp'] as const).filter((c) => (currency?.[c] ?? 0) > 0).map((c) => `${currency![c]} ${c.toUpperCase()}`)

  return (
    <section role="status" aria-label={tr('Du hittade', 'You found')} className="max-h-[30%] shrink-0 overflow-y-auto border-t border-gold/40 bg-dark-navy px-4 py-3 md:px-10">
      <div className="flex items-start justify-between gap-3">
        <h2 className="font-display text-lg text-gold">{tr('Du hittade', 'You found')}</h2>
        <button onClick={onClose} className="rounded p-1 text-stone hover:text-parchment focus-ring" aria-label={tr('Stäng', 'Close')}>
          <X className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>
      <ul className="max-w-[44rem] divide-y divide-gold/15">
        {items.map((item, i) => (
          <li key={i} className="flex gap-3 py-2">
            <ItemIcon category={item.category} />
            <div className="min-w-0">
              <p className="text-base text-parchment [overflow-wrap:anywhere]">{item.name}</p>
              {item.rarity && item.rarity !== 'common' && <p className="text-sm text-gold">{rarityLabel(item.rarity, tr)}</p>}
              {item.description && <p className="font-body text-base leading-snug text-parchment-dark">{item.description}</p>}
            </div>
          </li>
        ))}
        {coins.length > 0 && <li className="py-2 text-base text-parchment">{coins.join(', ')}</li>}
      </ul>
    </section>
  )
}
