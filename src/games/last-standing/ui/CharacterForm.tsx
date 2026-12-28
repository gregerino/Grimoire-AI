import { useTr } from '@/lib/i18n'
import type { CharacterFormProps } from '../../ui'
import { JOURNAL_LABELS, TIERS, type LastStandingCharacter } from '../character'
import { BIO, CLASSES, GUNS, MELEE_BY_ID, MORALITY, SKILL_NAMES, SKILLS, type Choice } from '../data'
import { BLADED, BLUNT, creationBonus, type JournalField } from '../state'

const LOOKS: JournalField[] = ['age', 'region', 'gender', 'hair', 'eyes', 'height', 'build', 'skin']
const STORY: JournalField[] = ['motivation', 'traits', 'backstory', 'relationships', 'objectives']
const field = 'min-h-11 w-full rounded-md border border-navy bg-midnight px-3 py-2 text-base text-parchment placeholder-mist focus-ring'

function Options({ name, options, chosen, onPick }: { name: string; options: Choice[]; chosen: string | null | undefined; onPick: (id: string) => void }) {
  const tr = useTr()
  return (
    <div className="grid gap-2 sm:grid-cols-2">
      {options.map((o) => (
        <label key={o.id} className={`flex min-h-11 cursor-pointer items-center gap-3 rounded-md border px-3 py-2 has-focus-visible:ring-2 has-focus-visible:ring-gold ${chosen === o.id ? 'border-gold bg-gold/10' : 'border-navy hover:border-dusk'}`}>
          <input type="radio" name={name} checked={chosen === o.id} onChange={() => onPick(o.id)} className="accent-(--color-gold)" />
          <span className="min-w-0">
            <span className="block text-parchment">{tr(...o.label)}</span>
            <span className="block text-sm text-stone">{o.bonus.map((s) => `+1 ${tr(...SKILL_NAMES[s])}`).join(', ')}</span>
          </span>
        </label>
      ))}
    </div>
  )
}

export function CharacterForm({ value, onChange, rules }: CharacterFormProps<LastStandingCharacter>) {
  const tr = useTr()
  const set = (part: Partial<LastStandingCharacter>) => onChange({ ...value, ...part })
  const write = (key: JournalField, text: string) => set({ journal: { ...value.journal, [key]: text } })
  const bonus = creationBonus({ classId: value.classId, bio: value.bio, morality: rules.includes('morality') ? value.morality ?? null : null })
  const grounded = rules.includes('grounded')

  const weapon = (key: 'melee' | 'long' | 'short', label: string, options: { id: string; name: string }[]) => (
    <label className="block space-y-1.5 text-sm text-parchment-dark">
      {label}
      <select className={field} value={value.weapons?.[key] ?? ''} onChange={(e) => set({ weapons: { ...value.weapons, [key]: e.target.value || undefined } })}>
        <option value="">{tr('Välj', 'Choose')}</option>
        {options.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
      </select>
    </label>
  )
  const melee = (ids: string[]) => ids.map((id) => ({ id, name: MELEE_BY_ID.get(id)!.name }))
  const legend = 'mb-2 font-display text-xl text-parchment'

  return (
    <div className="space-y-9">
      <label className="block space-y-1.5 text-sm text-parchment-dark">
        {tr('Överlevarens namn', "Survivor's name")}
        <input className={field} value={value.journal.name ?? ''} maxLength={200} onChange={(e) => write('name', e.target.value)} />
      </label>

      <fieldset>
        <legend className={legend}>{tr('Startnivå', 'Starting tier')}</legend>
        <div className="grid gap-2">
          {TIERS.map((t) => (
            <label key={t.id} className={`flex cursor-pointer gap-3 rounded-md border px-3 py-3 has-focus-visible:ring-2 has-focus-visible:ring-gold ${value.tier === t.id ? 'border-gold bg-gold/10' : 'border-navy hover:border-dusk'}`}>
              <input type="radio" name="tier" checked={value.tier === t.id} onChange={() => set({ tier: t.id, weapons: {} })} className="accent-(--color-gold)" />
              <span><span className="block text-parchment">{tr(...t.name)}</span><span className="block text-sm text-stone">{tr(...(grounded ? t.grounded : t.gives))}</span></span>
            </label>
          ))}
        </div>
        {!grounded && value.tier !== 'novice' && (
          <div className="mt-4 grid gap-4 sm:grid-cols-3">
            {weapon('melee', tr('Närstridsvapen', 'Melee weapon'), melee(value.tier === 'capable' ? BLUNT : BLADED))}
            {value.tier === 'veteran' && weapon('long', tr('Långt vapen', 'Long gun'), GUNS.filter((g) => g.size === 'long'))}
            {weapon('short', tr('Kort vapen', 'Short gun'), GUNS.filter((g) => g.size === 'short' && (value.tier === 'veteran' || ['pistol', 'revolver'].includes(g.id))))}
          </div>
        )}
      </fieldset>

      <fieldset>
        <legend className={legend}>{tr('Klass', 'Class')}</legend>
        <Options name="class" options={CLASSES} chosen={value.classId} onPick={(classId) => set({ classId })} />
      </fieldset>

      {BIO.map((q) => (
        <fieldset key={q.id}>
          <legend className={legend}>{tr(...q.label)}</legend>
          <Options name={q.id} options={q.options} chosen={value.bio[q.id]} onPick={(id) => set({ bio: { ...value.bio, [q.id]: id } })} />
        </fieldset>
      ))}
      {rules.includes('morality') && (
        <fieldset>
          <legend className={legend}>{tr('Moral', 'Morality')}</legend>
          <Options name="morality" options={MORALITY} chosen={value.morality} onPick={(morality) => set({ morality })} />
        </fieldset>
      )}

      <section aria-label={tr('Färdigheter', 'Skills')}>
        <h3 className={legend}>{tr('Färdigheter', 'Skills')}</h3>
        <dl className="grid grid-cols-2 gap-x-6 gap-y-1 sm:grid-cols-4">
          {SKILLS.map((s) => <div key={s} className="flex justify-between border-b border-navy py-1"><dt className="text-stone">{tr(...SKILL_NAMES[s])}</dt><dd className="tabular-nums text-parchment">+{bonus[s]}</dd></div>)}
        </dl>
      </section>

      <details className="border-t border-navy pt-4">
        <summary className="cursor-pointer rounded-sm font-display text-xl text-parchment focus-ring">{tr('Mer till journalen (valfritt)', 'More for the journal (optional)')}</summary>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          {LOOKS.map((k) => (
            <label key={k} className="block space-y-1.5 text-sm text-parchment-dark">{tr(...JOURNAL_LABELS[k])}<input className={field} value={value.journal[k] ?? ''} onChange={(e) => write(k, e.target.value)} /></label>
          ))}
          {STORY.map((k) => (
            <label key={k} className="block space-y-1.5 text-sm text-parchment-dark sm:col-span-2">{tr(...JOURNAL_LABELS[k])}<textarea rows={3} className={field} value={value.journal[k] ?? ''} onChange={(e) => write(k, e.target.value)} /></label>
          ))}
        </div>
      </details>
    </div>
  )
}
