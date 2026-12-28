import { Input } from '@/components/ui/Input'
import { classLabel, useTr } from '@/lib/i18n'
import type { CharacterFormProps } from '../../ui'
import { DND_CLASSES, type DndCharacter } from '../character'

export function CharacterForm({ value, onChange }: CharacterFormProps<DndCharacter>) {
  const tr = useTr()
  const set = (part: Partial<DndCharacter>) => onChange({ ...value, ...part })
  const field = 'min-h-11 w-full rounded-lg border border-navy bg-midnight px-3 text-base text-parchment focus-ring'
  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-[2fr_2fr_1fr]">
        <Input id="dnd-name" className="!text-base" label={tr('Karaktärens namn', 'Character name')} value={value.name} onChange={(e) => set({ name: e.target.value })} />
        <div className="space-y-1.5">
          <label htmlFor="dnd-class" className="block text-sm text-parchment-dark">{tr('Klass', 'Class')}</label>
          <select id="dnd-class" className={field} value={value.className} onChange={(e) => set({ className: e.target.value })}>
            <option value="">{tr('Inte bestämt', 'Not decided')}</option>
            {DND_CLASSES.map((c) => <option key={c} value={c}>{classLabel(c, tr)}</option>)}
          </select>
        </div>
        <div className="space-y-1.5">
          <label htmlFor="dnd-level" className="block text-sm text-parchment-dark">{tr('Nivå', 'Level')}</label>
          <input id="dnd-level" type="number" min={1} max={20} className={field} value={value.level} onChange={(e) => set({ level: Math.max(1, Math.min(20, Math.round(Number(e.target.value)) || 1)) })} />
        </div>
      </div>
      <div className="border-t border-navy pt-5">
        <Input
          id="dnd-beyond" className="!text-base" label={tr('Eller hämta från D&D Beyond', 'Or import from D&D Beyond')} placeholder="dndbeyond.com/characters/12345"
          value={value.beyondUrl} onChange={(e) => set({ beyondUrl: e.target.value })}
        />
        <p className="mt-1.5 text-sm text-stone">{tr('Karaktären måste vara ”Public” på D&D Beyond.', 'The character must be “Public” on D&D Beyond.')}</p>
      </div>
    </div>
  )
}
