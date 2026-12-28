import { useEffect, useRef, useState } from 'react'
import { CharacterImage } from '@/components/character/CharacterImage'
import { Button } from '@/components/ui/Button'
import { useJournal } from '@/hooks/useJournal'
import { useTr } from '@/lib/i18n'
import type { PlayProps } from '../../ui'
import { AMMO, BACKPACK_LINES, BITE_TIME, CLASSES, CRAFT_NAMES, GEAR, GEAR_INFO, GUN, GUNS, MATERIAL_NAMES, MELEE, MELEE_BY_ID, MOLOTOV_STEPS, PERKS, RECIPES, SILENCER, SKILL_NAMES, SKILL_PAGES, SKILLS, THROWABLE_NAMES, THROWABLES, WOUNDS, type CraftId } from '../data'
import { gunStats, maxHealth, packLines, perk, situational, skillValue, toolLevel, type Slot } from '../state'
import { AddItem } from './AddItem'
import { LogPart, Materials, NowPart, OldTexts, ProfileTab, WorldPart } from './Fieldbook'
import { Fight } from './Tray'
import { Icon, Page, Section } from './parts'
import { survivorOf } from './text'

export function Panel({ campaignId, tab, focus, ...props }: PlayProps & { campaignId: string; tab: string; focus?: string | null }) {
  const blocked = props.busy || props.game.pending?.kind === 'roll' || props.game.survivor.dead
  const p = { ...props, busy: blocked }
  switch (tab) {
    case 'survivor': return <StateTab {...p} campaignId={campaignId} focus={focus} />
    case 'profile': return <ProfileTab {...props} />
    case 'workshop': return <WorkshopTab {...p} />
    case 'perks': return <PerksTab {...p} />
    case 'now': return <NowPart {...props} />
    case 'log': return <LogPart {...props} />
    case 'goals': return <OldTexts {...props} />
    case 'world': return <WorldPart {...props} />
    case 'encounter': return <EncounterTab {...p} />
    default: return null
  }
}

const row = 'flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-b border-navy/60 py-2 last:border-b-0'

/** Condition first, then what is carried. `focus` scrolls to one of them. */
function StateTab({ campaignId, focus, ...props }: PlayProps & { campaignId: string; focus?: string | null }) {
  const tr = useTr()
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => { if (focus) box.current?.querySelector(`[data-part="${CSS.escape(focus)}"]`)?.scrollIntoView({ block: 'start' }) }, [focus])
  return (
    <div ref={box}>
      <div data-part="health"><SurvivorTab {...props} campaignId={campaignId} /></div>
      <div data-part="gear" className="scroll-mt-2 border-t border-navy pt-4"><GearTab {...props} /></div>
      <div data-part="supplies" className="scroll-mt-2 border-t border-navy pt-4"><Section title={tr('Material', 'Materials')} icon="parts"><Materials game={props.game} /></Section></div>
    </div>
  )
}

function SurvivorTab({ campaignId, game, act, busy }: PlayProps & { campaignId: string }) {
  const tr = useTr()
  const s = survivorOf(game)
  const role = CLASSES.find((c) => c.id === s.classId)
  return (
    <div>
      <section className="pb-4">
        <CharacterImage key={campaignId} campaignId={campaignId} name={s.journal.name ?? null}>
          <h3 className="flex items-center gap-2 font-display text-lg text-parchment"><Icon name="survivor" className="h-5 w-5 text-stone" />{s.journal.name}</h3>
          <p className="text-stone">{role && tr(...role.label)}</p>
        </CharacterImage>
        <dl className="mt-3 grid grid-cols-2 gap-x-6 gap-y-1">
          {([[tr('Hälsa', 'Health'), `${s.health}/${maxHealth(s)}`], [tr('Delar', 'Parts'), s.parts], [tr('Piller', 'Pills'), s.pills], [tr('Verktygsnivå', 'Tool level'), toolLevel(s)], [tr('Dag', 'Day'), s.day], [tr('Inspiration', 'Inspiration'), s.inspiration ? tr('Ja', 'Yes') : tr('Nej', 'No')]] as const).map(([k, v]) => (
            <div key={k} className="flex justify-between border-b border-navy/60 py-1"><dt className="text-stone">{k}</dt><dd className="tabular-nums text-parchment">{v}</dd></div>
          ))}
        </dl>
      </section>
      <Section title={tr('Skador och vård', 'Wounds and care')} icon="medical">
        {s.wounds.length === 0 && !s.infection && !s.trauma && <p className="text-stone">{tr('Inga skador.', 'No wounds.')}</p>}
        {s.wounds.map((w) => {
          const wound = WOUNDS[w]
          return (
            <div key={w} className={row}>
              <span className="text-parchment">{tr(...wound.name)} <Page page={84} /></span>
              <span className="flex gap-2">
                {wound.cure.medicine && s.medicine > 0 && <Button size="sm" variant="outline" disabled={busy} onClick={() => act({ type: 'useMedicine', wound: w })}>{tr('Medicin', 'Medicine')}</Button>}
                {(wound.cure.skill || w === 'penetrating') && <Button size="sm" variant="outline" disabled={busy} onClick={() => act({ type: 'treat', wound: w })}>{tr('Behandla', 'Treat')}</Button>}
              </span>
            </div>
          )
        })}
        {s.infection && <p className="py-2 text-blood-light">{tr('Biten:', 'Bitten:')} {tr(...s.infection.place)}. {s.immune ? tr('Du är immun.', 'You are immune.') : `${tr('Tid kvar från bettet:', 'Time from the bite:')} ${tr(...BITE_TIME[s.infection.tier])}`}</p>}
        {s.trauma > 0 && <p className="py-2 text-parchment">{tr('Trauma', 'Trauma')} {s.trauma}/3</p>}
        <div className={row}>
          <span className="text-parchment">{tr('Förbandslådor', 'First aid kits')}: {s.kits}</span>
          <Button size="sm" variant="outline" disabled={busy || s.kits < 1} onClick={() => act({ type: 'useKit' })}>{tr('Använd', 'Use')}</Button>
        </div>
        <div className={row}><span className="text-parchment">{tr('Medicin i packningen', 'Medicine in the pack')}: {s.medicine}</span></div>
      </Section>
      <Section title={tr('Färdigheter', 'Skills')} icon="d10">
        {SKILLS.map((k) => {
          const v = skillValue(s, k)
          const { parts } = situational(s, k)
          return (
            <div key={k} className={row}>
              <span className="text-parchment">{tr(...SKILL_NAMES[k])} <Page page={SKILL_PAGES[k]} />{parts.length > 0 && <span className="block text-sm text-stone">{parts.map((b) => `${tr(...b.label)} ${b.value > 0 ? '+' : ''}${b.value}`).join(', ')}</span>}</span>
              <span className="tabular-nums text-parchment">{tr('T', 'd')}{v.die} +{v.modifier}</span>
            </div>
          )
        })}
      </Section>
    </div>
  )
}

const SLOT_NAMES: Record<Slot, readonly [string, string]> = { long: ['Långt vapen', 'Long gun'], short: ['Kort vapen', 'Short gun'], longHolster: ['Långt hölster', 'Long holster'], shortHolster: ['Kort hölster', 'Short holster'], melee: ['Närstrid', 'Melee'], pack: ['Ryggsäck', 'Backpack'] }

function GearTab({ game, act, busy }: PlayProps) {
  const tr = useTr()
  const s = survivorOf(game)
  const slots = (size: 'long' | 'short' | 'melee', now: Slot): Slot[] => (size === 'melee' ? ['melee', 'pack'] as Slot[] : [size, `${size}Holster`, 'pack'] as Slot[]).filter((x) => x !== now && (!x.endsWith('Holster') || s.gear.includes(x as 'longHolster')))
  const weapon = (uid: string, name: string, details: string, slot: Slot, size: 'long' | 'short' | 'melee', loaded?: boolean) => (
    <div key={uid} className="border-b border-navy/60 py-2.5 last:border-b-0">
      <p className="text-parchment">{name}{s.active === uid && <span className="text-gold"> · {tr('i handen', 'in hand')}</span>}</p>
      <p className="text-sm text-stone">{tr(...SLOT_NAMES[slot])}. {details}</p>
      <div className="mt-1.5 flex flex-wrap gap-2">
        {slot !== 'pack' && s.active !== uid && <Button size="sm" variant="outline" disabled={busy} onClick={() => act({ type: 'draw', weapon: uid })}>{tr('Ta fram', 'Draw')}</Button>}
        {loaded === false && <Button size="sm" variant="outline" disabled={busy} onClick={() => act({ type: 'reload', weapon: uid })}>{tr('Ladda om', 'Reload')}</Button>}
        {slots(size, slot).map((to) => <Button key={to} size="sm" variant="ghost" disabled={busy} onClick={() => act({ type: 'equip', weapon: uid, slot: to })}>{tr('Till', 'To')} {tr(...SLOT_NAMES[to]).toLowerCase()}</Button>)}
        <Drop item={uid} name={name} act={act} busy={busy} />
      </div>
    </div>
  )
  return (
    <div>
      <AddItem game={game} act={act} busy={busy} />
      <Section title={tr('Vapen', 'Weapons')} icon="ammo">
        {s.guns.map((g) => {
          const base = GUN.get(g.id)!
          const st = gunStats(g)
          return weapon(g.uid, base.name, `${st.damage}, ${g.loaded}/${st.capacity} ${tr('laddade', 'loaded')} + ${s.ammo[base.ammo]} × ${base.ammo}${g.silencer ? `, ${tr('ljuddämpare', 'silencer')} ${g.silencer}` : ''}. ${tr('s.', 'p.')} ${base.page}`, g.slot, base.size, g.loaded >= st.capacity)
        })}
        {s.melee.map((m) => {
          const base = MELEE_BY_ID.get(m.id)!
          return weapon(m.uid, base.name + (m.bladed ? ` + ${tr('blad', 'blades')}` : ''), `${base.damage}${m.durability != null ? `, ${m.durability} ${tr('träffar kvar', 'hits left')}` : ''}. ${tr('s.', 'p.')} ${base.page}`, m.slot, 'melee')
        })}
        {s.brassKnuckles && <p className="py-2 text-parchment">{tr('Knogjärn', 'Brass knuckles')}</p>}
        {s.active !== 'unarmed' && <Button size="sm" variant="ghost" disabled={busy} onClick={() => act({ type: 'draw', weapon: 'unarmed' })}>{tr('Frigör händerna', 'Free your hands')}</Button>}
      </Section>
      <Section title={tr('Ammunition', 'Ammunition')}>
        <dl className="grid grid-cols-2 gap-x-6">
          {AMMO.filter((a) => s.ammo[a] > 0 || s.guns.some((g) => GUN.get(g.id)!.ammo === a)).map((a) => <div key={a} className="flex justify-between py-1"><dt className="text-stone">{a}</dt><dd className="tabular-nums text-parchment">{s.ammo[a]}</dd></div>)}
          {s.specialArrows.fire > 0 && <div className="flex justify-between py-1"><dt className="text-stone">{tr(...CRAFT_NAMES.fireArrow)}</dt><dd>{s.specialArrows.fire}</dd></div>}
          {s.specialArrows.explosive > 0 && <div className="flex justify-between py-1"><dt className="text-stone">{tr(...CRAFT_NAMES.explosiveArrow)}</dt><dd>{s.specialArrows.explosive}</dd></div>}
        </dl>
      </Section>
      <Section title={tr('Att kasta', 'To throw')}>
        <p className="text-parchment">{[...THROWABLES.filter((t) => s.throwables[t] > 0).map((t) => `${tr(...THROWABLE_NAMES[t])} × ${s.throwables[t]}`), ...(s.bottleBrick ? [s.bottleBrick === 'bottle' ? tr('Flaska', 'Bottle') : tr('Tegelsten', 'Brick')] : []), ...(s.shivs ? [`Shiv × ${s.shivs}`] : [])].join(', ') || tr('Inget', 'Nothing')}</p>
        {!s.bottleBrick && (
          <div className="mt-2 flex flex-wrap gap-2">
            <Button size="sm" variant="ghost" disabled={busy} onClick={() => act({ type: 'findThrowable', want: 'bottle' })}>{tr('Leta flaska', 'Look for a bottle')}</Button>
            <Button size="sm" variant="ghost" disabled={busy} onClick={() => act({ type: 'findThrowable', want: 'brick' })}>{tr('Leta tegelsten', 'Look for a brick')}</Button>
          </div>
        )}
      </Section>
      <Section title={`${tr('Ryggsäck', 'Backpack')} ${packLines(s)}/${BACKPACK_LINES}`} icon="bag">
        {s.gear.map((g) => (
          <div key={g} className={row}>
            <span className="text-parchment">{tr(...GEAR_INFO[g].name)}{s.worn.includes(g) && <span className="text-stone"> · {tr('på', 'worn')}</span>}</span>
            <span className="flex gap-2">
              {['flashlight', 'gasMask', 'bodyArmor', 'helmet'].includes(g) && <Button size="sm" variant="outline" disabled={busy} onClick={() => act({ type: 'wear', gear: g, on: !s.worn.includes(g) })}>{s.worn.includes(g) ? tr('Ta av', 'Take off') : tr('Ta på', 'Put on')}</Button>}
              {g === 'guitar' && <Button size="sm" variant="outline" disabled={busy} onClick={() => act({ type: 'playGuitar' })}>{tr('Spela', 'Play')}</Button>}
              <Drop item={g} name={tr(...GEAR_INFO[g].name)} act={act} busy={busy} />
            </span>
          </div>
        ))}
        {s.pack.map((item, i) => <div key={`${item}${i}`} className={row}><span className="text-parchment">{item}</span><Drop item={item} name={item} act={act} busy={busy} /></div>)}
        {s.gear.length + s.pack.length === 0 && <p className="text-stone">{tr('Tom.', 'Empty.')}</p>}
      </Section>
    </div>
  )
}

/** Leaving something is for good, so it asks once. */
function Drop({ item, name, act, busy }: { item: string; name: string; act: PlayProps['act']; busy: boolean }) {
  const tr = useTr()
  const [sure, setSure] = useState(false)
  return (
    <Button size="sm" variant="ghost" disabled={busy} aria-label={`${sure ? tr('Lämna för gott', 'Leave for good') : tr('Lämna', 'Leave')}: ${name}`} onBlur={() => setSure(false)} onClick={() => (sure ? act({ type: 'drop', item }) : setSure(true))}>
      {sure ? tr('Lämna för gott?', 'Leave for good?') : tr('Lämna', 'Leave')}
    </Button>
  )
}

function WorkshopTab({ game, act, busy }: PlayProps) {
  const tr = useTr()
  const s = survivorOf(game)
  const { status, state, followRecipe } = useJournal()
  const [kind, setKind] = useState<'gun' | 'melee' | 'gear'>('gear')
  const have = (k: string) => (k === 'arrow' ? s.ammo.arrow : s.materials[k as keyof typeof s.materials])
  const builds = kind === 'gun' ? GUNS.map((g) => ({ id: g.id, name: g.name, craft: g.craft as number | null, page: g.page }))
    : kind === 'melee' ? MELEE.map((m) => ({ id: m.id, name: m.name, craft: m.craft, page: m.page }))
    : GEAR.filter((g) => !s.gear.includes(g)).map((g) => ({ id: g as string, name: tr(...GEAR_INFO[g].name), craft: GEAR_INFO[g].craft, page: GEAR_INFO[g].page }))
  const parts = (n: number) => `${n} ${tr('delar', 'parts')}`
  return (
    <div>
      <p className="mb-4 text-parchment">{parts(s.parts)}, {tr('verktygsnivå', 'tool level')} {toolLevel(s)}</p>
      <Section title={tr('Material', 'Materials')} icon="parts">
        <Materials game={game} />
      </Section>
      <Section title={tr('Tillverka', 'Craft')}>
        {(Object.entries(RECIPES) as [CraftId, Record<string, number>][]).map(([id, recipe]) => (
          <div key={id} className={row}>
            <span><span className="block text-parchment">{tr(...CRAFT_NAMES[id])}</span><span className="text-sm text-stone">{Object.entries(recipe).map(([k, n]) => `${n} ${tr(...(k === 'arrow' ? CRAFT_NAMES.arrow : MATERIAL_NAMES[k as 'rag'])).toLowerCase()}`).join(', ')}</span></span>
            <span className="flex flex-wrap gap-2">
            {status === 'ready' && <Button size="sm" variant="ghost" aria-pressed={state.recipe === id} aria-label={`${state.recipe === id ? tr('Sluta följa receptet', 'Stop following the recipe') : tr('Följ recept', 'Follow recipe')}: ${tr(...CRAFT_NAMES[id])}`} onClick={() => void followRecipe(state.recipe === id ? null : id)}>{state.recipe === id ? tr('Följs', 'Followed') : tr('Följ recept', 'Follow recipe')}</Button>}
            <Button size="sm" variant="outline" disabled={busy || Object.entries(recipe).some(([k, n]) => have(k) < n)} aria-label={`${tr('Tillverka', 'Craft')} ${tr(...CRAFT_NAMES[id])}`} onClick={() => act({ type: 'craft', item: id })}>{tr('Tillverka', 'Craft')}</Button>
            </span>
          </div>
        ))}
        <Page page={108} />
      </Section>
      <Section title={tr('Uppgradera', 'Upgrade')}>
        {s.guns.flatMap((g) => GUN.get(g.id)!.upgrades.map((path) => {
          const step = path.steps[g.upgrades[path.id] ?? 0]
          return (
            <div key={g.uid + path.id} className={row}>
              <span><span className="block text-parchment">{GUN.get(g.id)!.name}: {tr(...path.name).toLowerCase()} {g.upgrades[path.id] ?? 0}/{path.steps.length}</span><span className="text-sm text-stone">{step ? `${parts(step.parts)}, ${tr('verktygsnivå', 'tool level')} ${step.tool}` : tr('Klar', 'Complete')}</span></span>
              {step && <Button size="sm" variant="outline" disabled={busy || s.parts < step.parts || toolLevel(s) < step.tool} aria-label={`${tr('Uppgradera', 'Upgrade')} ${GUN.get(g.id)!.name} ${tr(...path.name)}`} onClick={() => act({ type: 'upgradeGun', weapon: g.uid, path: path.id })}>{tr('Uppgradera', 'Upgrade')}</Button>}
            </div>
          )
        }))}
        {s.guns.filter((g) => g.id === 'pistol').map((g) => <div key={g.uid} className={row}><span className="text-parchment">{tr('Ljuddämpare', 'Silencer')} <span className="text-sm text-stone">{parts(SILENCER.craft)}</span></span><Button size="sm" variant="outline" disabled={busy || s.parts < SILENCER.craft} onClick={() => act({ type: 'build', kind: 'silencer', id: g.uid })}>{tr('Bygg', 'Build')}</Button></div>)}
        {s.melee.filter((m) => MELEE_BY_ID.get(m.id)!.bladeable && !m.bladed).map((m) => <div key={m.uid} className={row}><span className="text-parchment">{MELEE_BY_ID.get(m.id)!.name} + {tr('blad', 'blades')} <Page page={60} /></span><Button size="sm" variant="outline" disabled={busy || s.materials.blade < 1} onClick={() => act({ type: 'build', kind: 'blades', id: m.uid })}>{tr('Fäst', 'Attach')}</Button></div>)}
        {MOLOTOV_STEPS[s.molotov.burn] && <div className={row}><span className="text-parchment">{tr('Molotov: brand', 'Molotov: burn')} <span className="text-sm text-stone">{parts(MOLOTOV_STEPS[s.molotov.burn].parts)}, {tr('verktygsnivå', 'tool level')} {MOLOTOV_STEPS[s.molotov.burn].tool}</span></span><Button size="sm" variant="outline" disabled={busy || s.parts < MOLOTOV_STEPS[s.molotov.burn].parts || toolLevel(s) < MOLOTOV_STEPS[s.molotov.burn].tool} onClick={() => act({ type: 'upgradeMolotov', path: 'burn' })}>{tr('Uppgradera', 'Upgrade')}</Button></div>}
        {!s.molotov.spread && <div className={row}><span className="text-parchment">{tr('Molotov: spridning', 'Molotov: spread')} <span className="text-sm text-stone">{parts(30)}</span></span><Button size="sm" variant="outline" disabled={busy || s.parts < 30} onClick={() => act({ type: 'upgradeMolotov', path: 'spread' })}>{tr('Uppgradera', 'Upgrade')}</Button></div>}
      </Section>
      <Section title={tr('Bygg', 'Build')}>
        <div className="mb-2 flex gap-2" role="group" aria-label={tr('Visa', 'Show')}>
          {([['gear', tr('Utrustning', 'Gear')], ['gun', tr('Skjutvapen', 'Guns')], ['melee', tr('Närstrid', 'Melee')]] as const).map(([id, name]) => <button key={id} aria-pressed={kind === id} onClick={() => setKind(id)} className={`min-h-9 rounded-md border px-3 text-sm focus-ring ${kind === id ? 'border-gold text-parchment' : 'border-navy text-stone'}`}>{name}</button>)}
        </div>
        {builds.filter((b) => b.craft != null).map((b) => (
          <div key={b.id} className={row}>
            <span className="text-parchment">{b.name} <span className="text-sm text-stone">{parts(b.craft!)}</span> <Page page={b.page} /></span>
            <Button size="sm" variant="outline" disabled={busy || s.parts < b.craft!} aria-label={`${tr('Bygg', 'Build')} ${b.name}`} onClick={() => act({ type: 'build', kind, id: b.id })}>{tr('Bygg', 'Build')}</Button>
          </div>
        ))}
        {kind === 'melee' && !s.brassKnuckles && <div className={row}><span className="text-parchment">{tr('Knogjärn', 'Brass knuckles')} <span className="text-sm text-stone">{parts(15)}</span> <Page page={56} /></span><Button size="sm" variant="outline" disabled={busy || s.parts < 15} onClick={() => act({ type: 'build', kind: 'brassKnuckles', id: '' })}>{tr('Bygg', 'Build')}</Button></div>}
      </Section>
    </div>
  )
}

function PerksTab({ game, act, busy }: PlayProps) {
  const tr = useTr()
  const s = survivorOf(game)
  const groups = { skills: tr('Färdigheter', 'Skills'), survival: tr('Överlevnad', 'Survival'), combat: tr('Strid', 'Combat') }
  return (
    <div>
      <p className="mb-4 flex items-center gap-2 text-parchment"><Icon name="pills" />{s.pills} {tr('piller', 'pills')}</p>
      {(Object.keys(groups) as (keyof typeof groups)[]).map((g) => (
        <Section key={g} title={groups[g]}>
          {PERKS.filter((p) => p.group === g && !(p.id === 'crow' && game.rules.includes('grounded'))).map((p) => {
            const tier = perk(s, p.id)
            const cost = p.costs[tier]
            return (
              <div key={p.id} className={row}>
                <span className="min-w-0 flex-1 basis-40"><span className="block text-parchment">{p.name} {tier}/{p.costs.length} <Page page={p.page} /></span><span className="block text-sm text-stone">{tr(...p.effect)}</span></span>
                {cost != null ? <Button size="sm" variant="outline" disabled={busy || s.pills < cost} aria-label={`${tr('Lär dig', 'Learn')} ${p.name}, ${cost} ${tr('piller', 'pills')}`} onClick={() => act({ type: 'buyPerk', perk: p.id })}>{cost} {tr('piller', 'pills')}</Button> : <span className="text-sm text-stone">{tr('Klar', 'Complete')}</span>}
              </div>
            )
          })}
        </Section>
      ))}
    </div>
  )
}

function EncounterTab(props: PlayProps) {
  const tr = useTr()
  if (!props.game.survivor.encounter) return <p className="text-stone">{tr('Ingen konfrontation pågår.', 'No encounter in progress.')}</p>
  if (props.game.pending) return <p className="text-stone">{tr('Ett slag väntar under berättelsen.', 'A roll is waiting below the story.')}</p>
  return <Fight {...props} />
}
