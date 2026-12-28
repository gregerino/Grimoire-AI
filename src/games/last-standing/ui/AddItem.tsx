import { useId, useState } from 'react'
import { Button } from '@/components/ui/Button'
import { useTr } from '@/lib/i18n'
import type { PlayProps } from '../../ui'
import { KNOWN, MAX_ITEM_COUNT, MAX_ITEM_NAME } from '../things'

const FIELD = 'h-11 rounded-md border border-navy bg-midnight px-3 text-base text-parchment placeholder-mist focus-ring'

/** The player's own things. Names from the book become the real thing. */
export function AddItem({ game, act, busy }: Pick<PlayProps, 'game' | 'act' | 'busy'>) {
  const tr = useTr()
  const list = useId()
  const [name, setName] = useState('')
  const [count, setCount] = useState('1')
  // The text stays until it has been saved, so a refusal loses nothing.
  const [sentAt, setSentAt] = useState<number | null>(null)
  if (sentAt !== null && game.version !== sentAt) {
    setSentAt(null)
    setName('')
    setCount('1')
  }
  const n = Number(count)
  const valid = name.trim() !== '' && Number.isInteger(n) && n >= 1 && n <= MAX_ITEM_COUNT

  return (
    <form
      className="mb-4 space-y-2" aria-label={tr('Lägg till utrustning', 'Add gear')}
      onSubmit={(e) => { e.preventDefault(); if (!valid || busy) return; setSentAt(game.version); act({ type: 'add', item: name.trim(), count: n }) }}
    >
      <div className="flex flex-wrap items-center gap-2">
        <input
          value={name} onChange={(e) => { setName(e.target.value); setSentAt(null) }} maxLength={MAX_ITEM_NAME} list={list}
          aria-label={tr('Föremål', 'Item')} placeholder={tr('Lägg till ett föremål', 'Add an item')} className={`${FIELD} min-w-0 flex-1 basis-40`}
        />
        <datalist id={list}>{KNOWN.map((k) => <option key={`${k.kind}:${k.id}`} value={tr(...k.name)} />)}</datalist>
        <input type="number" inputMode="numeric" min={1} max={MAX_ITEM_COUNT} value={count} onChange={(e) => { setCount(e.target.value); setSentAt(null) }} aria-label={tr('Antal', 'Count')} className={`${FIELD} w-20`} />
        <Button type="submit" size="sm" variant="outline" disabled={busy || !valid}>{tr('Lägg till', 'Add')}</Button>
      </div>
      <p className="text-sm text-stone">{tr('Skriv vad du vill. Vapen, ammunition och utrustning ur boken får sina regler.', 'Write anything. Weapons, ammunition and gear from the book get their rules.')}</p>
    </form>
  )
}
