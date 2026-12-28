import { useState, type ReactNode } from 'react'
import { ChangeRows } from '@/components/journal/ChangesList'
import { nameLink } from '@/components/journal/NoteCard'
import { Row } from '@/components/journal/NowView'
import { Button } from '@/components/ui/Button'
import { useJournal } from '@/hooks/useJournal'
import { useLocal } from '@/hooks/useLocal'
import { useTr } from '@/lib/i18n'
import { textOf } from '@/lib/now'
import type { PlayProps } from '../../ui'
import { JOURNAL_LABELS } from '../character'
import { AMMO, GUN, MATERIAL_NAMES, MATERIALS, WOUNDS } from '../data'
import { followedRecipe } from '../recipe'
import { maxHealth, type JournalField } from '../state'
import { Section } from './parts'
import { activeWeapon, survivorOf } from './text'

const LONG: JournalField[] = ['motivation', 'traits', 'backstory', 'travelLog', 'relationships', 'objectives', 'notes', 'neutralFactions', 'enemyFactions', 'allyFactions', 'kills']
const PROFILE: JournalField[] = ['name', 'age', 'region', 'gender', 'hair', 'eyes', 'height', 'build', 'skin', 'motivation', 'traits', 'backstory']

/** Fields of the survivor's journal. What is written is kept until it has been saved. */
function Fields({ game, act, busy, fields, note }: PlayProps & { fields: JournalField[]; note?: string }) {
  const tr = useTr()
  const { campaignId } = useJournal()
  const saved = game.survivor.journal
  const [draft, setDraft] = useLocal<Partial<Record<JournalField, string>>>(`${campaignId}:fields:${fields[0]}`, {})
  const changed = Object.entries(draft).filter(([k, v]) => v !== (saved[k as JournalField] ?? ''))
  const field = 'w-full rounded-md border border-navy bg-midnight px-3 py-2 text-base text-parchment focus-ring'
  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); act({ type: 'journal', fields: Object.fromEntries(changed) as Record<string, string> }) }}>
      {note && <p className="text-base text-stone">{note}</p>}
      {fields.map((k) => (
        <label key={k} className="block space-y-1 text-sm text-stone">
          {tr(...JOURNAL_LABELS[k])}
          {LONG.includes(k)
            ? <textarea rows={3} maxLength={4000} className={field} value={draft[k] ?? saved[k] ?? ''} onChange={(e) => setDraft({ ...draft, [k]: e.target.value })} />
            : <input maxLength={200} className={field} value={draft[k] ?? saved[k] ?? ''} onChange={(e) => setDraft({ ...draft, [k]: e.target.value })} />}
        </label>
      ))}
      <div className="sticky bottom-0 bg-dark-navy py-2"><Button type="submit" disabled={busy || changed.length === 0}>{tr('Spara journalen', 'Save the journal')}</Button></div>
    </form>
  )
}

export function ProfileTab(props: PlayProps) {
  const tr = useTr()
  return <Fields {...props} fields={PROFILE} note={tr('Spelledaren läser profilen, men inte längd och hud.', 'The game master reads the profile, but not height and skin.')} />
}

/** Threats, needs and supplies, from the saved survivor. Added to Right now. */
export function NowPart({ game }: PlayProps) {
  const tr = useTr()
  const { nav, state } = useJournal()
  const s = survivorOf(game)
  const max = maxHealth(s)
  const weapon = activeWeapon(s)
  const recipe = followedRecipe(state.recipe, s)
  const health = () => nav.openTarget('health', null)
  const threats = [
    ...(game.survivor.encounter?.enemies.filter((e) => e.condition !== 'down').map((e) => e.name) ?? []),
    ...(s.zone?.spores ? [tr('Sporer i luften', 'Spores in the air')] : []),
    ...(s.zone?.dark ? [tr('Mörker', 'Darkness')] : []),
  ]
  const needs: [text: string, open: () => void][] = [
    ...(s.health <= max / 2 ? [[`${tr('Hälsa', 'Health')} ${s.health}/${max}`, health] as [string, () => void]] : []),
    ...s.wounds.map((w): [string, () => void] => [tr(...WOUNDS[w].name), health]),
    ...(s.infection && !s.immune ? [[`${tr('Biten', 'Bitten')}: ${tr(...s.infection.place)}`, health] as [string, () => void]] : []),
    ...(s.zone?.spores && !s.worn.includes('gasMask') ? [[tr('Ingen gasmask på', 'No gas mask on'), () => nav.openTarget('gear', null)] as [string, () => void]] : []),
    ...(weapon.loaded != null && weapon.loaded + (weapon.reserve ?? 0) === 0 ? [[`${tr('Ingen ammunition till', 'No ammunition for')} ${tr(...weapon.name)}`, () => nav.openTarget('gear', null)] as [string, () => void]] : []),
  ]
  const supplies = [
    ...s.guns.map((g) => `${GUN.get(g.id)!.name} ${g.loaded} ${tr('laddade', 'loaded')}`),
    ...AMMO.filter((a) => s.ammo[a] > 0).map((a) => `${s.ammo[a]} × ${a}`),
    ...(s.kits ? [`${tr('Förbandslådor', 'First aid kits')} ${s.kits}`] : []),
    ...(s.medicine ? [`${tr('Medicin i packningen', 'Medicine in the pack')} ${s.medicine}`] : []),
  ]
  return (
    <dl className="space-y-4">
      {threats.length > 0 && <Row title={tr('Kända hot', 'Known threats')}>{threats.join(', ')}</Row>}
      {needs.length > 0 && <Row title={tr('Behöver ses till', 'Needs attention')}><ul>{needs.map(([text, open], i) => <li key={i}><button onClick={open} className={`${nameLink} min-h-8`}>{text}</button></li>)}</ul></Row>}
      {recipe && (
        <Row title={`${tr('Recept', 'Recipe')}: ${tr(...recipe.name)}`}>
          {recipe.missing.length === 0
            ? tr('Du har allt som behövs.', 'You have everything it takes.')
            : <>{tr('Saknas', 'Missing')}: {recipe.missing.map((m) => `${m.need - m.have} ${tr(...m.name).toLowerCase()}`).join(', ')}</>}
        </Row>
      )}
      <Row title={tr('Viktiga resurser', 'Key resources')}>
        <button onClick={() => nav.openTarget('gear', null)} className={nameLink}>{supplies.join(', ') || tr('Inga vapen, ingen ammunition och inget att vårda dig med.', 'No weapons, no ammunition and nothing to treat yourself with.')}</button>
      </Row>
    </dl>
  )
}

const FINDS = new Set(['item', 'gear', 'supplies', 'money'])

/** Around the chapters: places, finds and the survivor's own travel log. */
export function LogPart(props: PlayProps) {
  const tr = useTr()
  const { places, campaign, entries, changes, nav, edit } = useJournal()
  const here = campaign?.current_location_id
  const visited = [...places].sort((a, b) => Number(b.id === here) - Number(a.id === here))
  const back = entries.filter((e) => e.kind === 'plan' && (e.location_ids.length > 0 || e.location_id))
  // More of something, not less.
  const finds = changes.flatMap((t) => t.changes.filter((c) => FINDS.has(c.target.type) && (c.from === undefined || c.to! > c.from))).slice(0, 12)
  return (
    <div>
      {visited.length > 0 && (
        <Section title={tr('Platser', 'Places')} icon="map">
          <ul>{visited.map((p) => <li key={p.id}><button onClick={() => nav.openTarget('location', p.id)} className={`${nameLink} min-h-9 [overflow-wrap:anywhere]`}>{p.name}</button>{p.id === here && <span className="text-stone"> · {tr('här nu', 'here now')}</span>}</li>)}</ul>
        </Section>
      )}
      {back.length > 0 && (
        <Section title={tr('Dina planer för platser', 'Your plans for places')} icon="compass">
          <ul>{back.map((e) => <li key={e.id}><button onClick={() => edit(e)} className={`${nameLink} min-h-9`}>{textOf(e)}</button></li>)}</ul>
        </Section>
      )}
      {finds.length > 0 && <Section title={tr('Senaste fynden', 'Latest finds')} icon="bag"><ChangeRows changes={finds} /></Section>}
      <Section title={tr('Egen reselogg', 'Your own travel log')} icon="journal">
        <Fields {...props} fields={['travelLog', 'kills']} />
      </Section>
    </div>
  )
}

/** Texts from before goals and notes were shared by all views. Nothing is moved by itself. */
export function OldTexts(props: PlayProps) {
  const tr = useTr()
  const { nav, compose } = useJournal()
  const [editing, setEditing] = useState(false)
  const { objectives, notes } = props.game.survivor.journal
  const old = (title: string, text: string | undefined, buttons: ReactNode) => text?.trim() && (
    <div className="space-y-1.5">
      <h4 className="text-sm font-semibold text-gold">{title}</h4>
      <p className="whitespace-pre-line font-body text-lg leading-snug text-parchment [overflow-wrap:anywhere]">{text}</p>
      <div className="-ml-3 flex flex-wrap">{buttons}</div>
    </div>
  )
  if (!objectives?.trim() && !notes?.trim()) return null
  const small = { size: 'sm', variant: 'ghost', className: 'h-10' } as const
  return (
    <section className="my-6 space-y-4 border-y border-gold/15 py-4" aria-label={tr('Från överlevarjournalen', "From the survivor's journal")}>
      <div>
        <h3 className="font-display text-lg text-parchment">{tr('Från överlevarjournalen', "From the survivor's journal")}</h3>
        <p className="text-base text-stone">{tr('Äldre texter ligger kvar här. Du väljer själv vad som ska bli mål eller anteckningar.', 'Older texts are kept here. You choose what becomes goals or notes.')}</p>
      </div>
      {editing ? <Fields {...props} fields={['objectives', 'notes']} /> : (
        <>
          {old(tr('Mål i journalen, som spelledaren läser', 'Objectives in the journal, read by the game master'), objectives, <Button {...small} onClick={() => nav.addGoal(objectives!.trim())}>{tr('Gör till mål', 'Make it a goal')}</Button>)}
          {old(tr('Anteckningar i journalen, bara för dig', 'Notes in the journal, only for you'), notes, <Button {...small} onClick={() => compose({ comment: notes!.trim() })}>{tr('Gör till anteckning', 'Make it a note')}</Button>)}
        </>
      )}
      <Button {...small} onClick={() => setEditing(!editing)}>{editing ? tr('Klar', 'Done') : tr('Ändra texterna', 'Edit the texts')}</Button>
    </section>
  )
}

export function WorldPart(props: PlayProps) {
  const tr = useTr()
  return (
    <Section title={tr('Relationer och grupper', 'Relationships and groups')} icon="camp">
      <Fields {...props} fields={['relationships', 'neutralFactions', 'enemyFactions', 'allyFactions']} note={tr('Spelledaren läser det du skriver här.', 'The game master reads what you write here.')} />
    </Section>
  )
}

export function Materials({ game }: Pick<PlayProps, 'game'>) {
  const tr = useTr()
  const { materials } = survivorOf(game)
  return <p className="text-parchment">{MATERIALS.map((m) => `${tr(...MATERIAL_NAMES[m])} ${materials[m]}`).join(', ')}</p>
}
