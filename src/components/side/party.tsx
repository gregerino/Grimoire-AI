// The group in the side panel: the overview, what to say, what has happened,
// and a companion's numbers on their card.
import { useEffect, useState } from 'react'
import { ChevronRight, Globe, HeartPulse, MapPin, MessageSquareText, Undo2 } from 'lucide-react'
import type { Card, MemberView, PartyRules, PublicEvent } from '@/games/party/types'
import type { Bilingual } from '@/games/types'
import { CLASSES } from '@/games/last-standing/data'
import { useJournal } from '@/hooks/useJournal'
import { usePartyTools, type PartyTools } from '@/hooks/useParty'
import { getPartyHistory } from '@/lib/api'
import { conditionLabel } from '@/lib/labels'
import { useTr } from '@/lib/i18n'
import { resolveMerged } from '@/lib/npc-match'
import { byDay, canBeTold, careFor, farewells, instructions, isDown, outcome, PRESENCE, ROLE, zeroText, type Option } from '@/lib/party'
import type { Condition } from '@/types/combat'
import type { Npc } from '@/types/database'
import { Face, SmallFold } from './parts'
import { PortraitButton, PortraitStatus } from './Portrait'
import { mainButton, textLink, wideButton } from './styles'

export function Bar({ label, current, max }: { label: string; current: number; max: number }) {
  const part = max > 0 ? Math.max(0, Math.min(1, current / max)) : 0
  return (
    <span role="meter" aria-label={label} aria-valuenow={current} aria-valuemin={0} aria-valuemax={max} aria-valuetext={`${current} / ${max}`} className="mt-1.5 block h-1.5 w-full max-w-72 overflow-hidden rounded-full bg-navy">
      <span className={`block h-full rounded-full ${part <= 0.25 ? 'bg-blood-light' : 'bg-forest-light'}`} style={{ width: `${part * 100}%` }} />
    </span>
  )
}

function usePeople() {
  const { npcs, places } = useJournal()
  const person = (id: string): Npc | null => { const n = npcs.find((x) => x.id === id); return n ? resolveMerged(n, npcs) : null }
  return { person, placeName: (id: string | null) => places.find((p) => p.id === id)?.name ?? null }
}

/** Said after something has been put in the field. */
export function Suggested({ party }: { party: PartyTools }) {
  const tr = useTr()
  return (
    <div role="status" className="empty:hidden">
      {party.suggested && (
        <div className="flex flex-wrap items-center gap-x-5 border-l-2 border-gold pl-4">
          <p className="w-full text-base text-parchment">{tr('Repliken ligger i spelfältet. Inget händer förrän du skickar den.', 'The line is in your field. Nothing happens until you send it.')}</p>
          <button onClick={party.toField} className={`${textLink} min-h-11`}>{tr('Till spelfältet', 'Go to the field')}</button>
          <button onClick={party.takeBack} className={`${textLink} min-h-11`}><Undo2 className="h-4 w-4" aria-hidden="true" />{tr('Ta tillbaka', 'Take it back')}</button>
        </div>
      )}
    </div>
  )
}
const Options = ({ options, party }: { options: Option[]; party: PartyTools }) => {
  const tr = useTr()
  return <ul className="space-y-3">{options.map((o) => <li key={o.label[1]}><button onClick={() => party.suggest(o.line)} className={wideButton}>{tr(...o.label)}</button></li>)}</ul>
}

const about = (card: Card | null): Bilingual[] => {
  if (!card) return []
  if (card.rules === 'last-standing-d10') return [...card.wounds, ...(card.infection ? [card.infection] : [])]
  return [...card.conditions.map((c): Bilingual => [conditionLabel(c as Condition, (sv) => sv), conditionLabel(c as Condition, (_sv, en) => en)]), ...(card.concentration ? [[`Koncentrerar sig på ${card.concentration}`, `Concentrating on ${card.concentration}`] as Bilingual] : [])]
}
function Health({ m, name }: { m: MemberView; name: string }) {
  const tr = useTr()
  const { card } = m
  if (!card) return m.presence === 'here' ? <span className="block text-base text-stone">{tr('Spelledaren tar fram värden.', 'The game master is preparing their numbers.')}</span> : null
  const zero = zeroText(m)
  return (
    <>
      {zero && <span className="block text-base font-semibold text-blood-light">{tr(...zero)}</span>}
      {card.health
        ? <><span className="block text-base tabular-nums text-parchment">{card.health.current} / {card.health.max} HP{card.rules === 'dnd-2024' && card.tempHp > 0 && ` + ${card.tempHp} ${tr('tillfälliga', 'temporary')}`}{card.rules === 'dnd-2024' && card.ac != null && ` · AC ${card.ac}`}</span><Bar label={`HP: ${name}`} {...card.health} /></>
        : card.rules === 'dnd-2024' && card.look && !zero && <span className="block text-base text-parchment">{tr(...card.look)}</span>}
    </>
  )
}
/** What is left of this turn, and the place in the order. */
function Costs({ card }: { card: Card | null }) {
  const tr = useTr()
  if (card?.rules !== 'dnd-2024' || !card.turn) return null
  const { action, bonus, reaction, initiative } = card.turn
  const left = [action && tr('handling', 'action'), bonus && tr('bonushandling', 'bonus action'), reaction && tr('reaktion', 'reaction')].filter(Boolean)
  return <p className="text-base text-stone">{initiative != null && `${tr('Initiativ', 'Initiative')} ${initiative} · `}{left.length > 0 ? `${tr('Kvar', 'Left')}: ${left.join(', ')}` : tr('Inget kvar den här turen', 'Nothing left this turn')}</p>
}

export function EventLine({ event, link = true }: { event: PublicEvent; link?: boolean }) {
  const tr = useTr()
  const party = usePartyTools()
  const { person } = usePeople()
  const who = link && event.actorId ? person(event.actorId) : null
  const title = <span className="text-lg leading-snug text-parchment [overflow-wrap:anywhere]">{tr(...event.title)}{outcome(event) && <span className="text-base text-stone"> · {tr(...outcome(event)!)}</span>}</span>
  return (
    <>
      {event.facts.length > 0 ? (
        <details>
          <summary className="min-h-11 cursor-pointer rounded-sm py-2 marker:text-stone focus-ring">{title}</summary>
          <ul className="mb-2 space-y-1 border-l border-navy pl-4 text-base text-stone">
            {event.facts.map((f, i) => <li key={i}>{tr(...f.text)}{f.calc && <span className="tabular-nums"> {f.calc}</span>}{f.page != null && ` ${tr('s.', 'p.')} ${f.page}`}</li>)}
          </ul>
        </details>
      ) : <p className="py-2">{title}</p>}
      {who && party && <button onClick={() => party.show({ kind: 'person', id: who.id, party: true })} className={`${textLink} -mt-1`}>{who.name}</button>}
    </>
  )
}

function MemberRow({ m, npc, party }: { m: MemberView; npc: Npc; party: PartyTools }) {
  const tr = useTr()
  const { person, placeName } = usePeople()
  const place = placeName(m.placeId)
  const care = party.view && careFor(m, npc.name, party.view, party.kits, (id) => person(id)?.name ?? '?')
  return (
    <li className="py-4" aria-label={npc.name}>
      <button onClick={() => party.show({ kind: 'person', id: npc.id, party: true })} className="group flex w-full items-center gap-4 rounded-sm text-left focus-ring">
        <Face npc={npc} className="h-20 w-20" />
        <span className="min-w-0 flex-1">
          <span className="side-name block group-hover:text-gold">{npc.name}</span>
          <span className="block text-base text-stone [overflow-wrap:anywhere]">{[m.role && tr(...ROLE[m.role]), place].filter(Boolean).join(' · ')}</span>
          <Health m={m} name={npc.name} />
        </span>
        <ChevronRight className="h-6 w-6 shrink-0" strokeWidth={1.5} aria-hidden="true" />
      </button>
      {about(m.card).length > 0 && <p className="mt-2 text-base text-blood-light">{about(m.card).map((x) => tr(...x)).join(', ')}</p>}
      {m.task && <p className="mt-2 text-base text-parchment-dark [overflow-wrap:anywhere]">{tr('Just nu', 'Right now')}: {m.task}</p>}
      <Costs card={m.card} />
      {m.until && <p className="text-base text-stone [overflow-wrap:anywhere]">{tr('Tills', 'Until')}: {m.until}</p>}
      <div className="flex flex-wrap items-center justify-between gap-x-5">
        {!npc.portrait_url && <PortraitButton npc={npc} />}
        {care && <button onClick={() => party.suggest(care)} className={`${textLink} min-h-11 font-semibold`}><HeartPulse className="h-5 w-5" strokeWidth={1.5} aria-hidden="true" />{tr('Ge vård', 'Give treatment')}</button>}
        {canBeTold(m) && <button onClick={() => party.show({ kind: 'instruct', id: npc.id })} aria-label={`${tr('Ge instruktion', 'Give instruction')}: ${npc.name}`} className={`${textLink} ml-auto min-h-11`}><MessageSquareText className="h-5 w-5" strokeWidth={1.5} aria-hidden="true" />{tr('Ge instruktion', 'Give instruction')}</button>}
      </div>
      <PortraitStatus npc={npc} />
    </li>
  )
}

const RULES: Record<PartyRules, Bilingual> = { 'dnd-2024': ['D&D 2024', 'D&D 2024'], 'last-standing-d10': ['Last Standing D10', 'Last Standing D10'] }

export function GroupHome() {
  const tr = useTr()
  const party = usePartyTools()!
  const { campaign, places, nav, npcs } = useJournal()
  const { person, placeName } = usePeople()
  const [failed, setFailed] = useState(false)
  const { view, status } = party
  const place = places.find((p) => p.id === campaign?.current_location_id)

  if (status === 'missing') return <p role="alert" className="text-lg text-parchment">{tr('Databasen saknar migration 022. Berättelsen fungerar som vanligt, men gruppen kan inte sparas än.', 'The database lacks migration 022. The story works as usual, but the group cannot be saved yet.')}</p>
  if (!view) return status === 'failed'
    ? <div role="alert"><p className="mb-3 text-lg text-parchment">{tr('Gruppen kunde inte hämtas. Inget har ändrats.', 'The group could not be loaded. Nothing has changed.')}</p><button onClick={() => void party.load()} className={wideButton}>{tr('Försök igen', 'Try again')}</button></div>
    : <p role="status" className="text-lg text-stone">{tr('Hämtar gruppen', 'Loading the group')}</p>

  const rows = view.members.flatMap((m) => { const npc = person(m.npcId); return npc ? [{ m, npc }] : [] })
  const present = rows.filter(({ m }) => m.presence === 'here')
  // Whoever is down comes before everything else.
  const down = present.filter(({ m }) => isDown(m.card))
  const here = present.filter(({ m }) => !isDown(m.card))
  const away = rows.filter(({ m }) => m.presence === 'waiting' || m.presence === 'separated')
  const before = rows.filter(({ m }) => (m.presence === 'left' || m.presence === 'dead') && m.role)
  const open = rows.filter(({ m }) => m.agreements.some((a) => a.status === 'proposed'))
  const card = (id: string) => party.show({ kind: 'person', id, party: true })
  const small = ({ m, npc }: (typeof rows)[number]) => (
    <li key={npc.id}>
      <button onClick={() => card(npc.id)} className="group flex min-h-16 w-full items-center gap-4 rounded-sm py-2.5 text-left focus-ring">
        <Face npc={npc} className="h-14 w-14" />
        <span className="min-w-0 flex-1"><span className="block text-lg font-semibold text-parchment [overflow-wrap:anywhere] group-hover:text-gold">{npc.name}</span><span className="block text-base text-stone [overflow-wrap:anywhere]">{[tr(...PRESENCE[m.presence]), placeName(m.placeId) && `${tr('senast vid', 'last at')} ${placeName(m.placeId)}`].filter(Boolean).join(' · ')}</span></span>
        <ChevronRight className="h-5 w-5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
      </button>
    </li>
  )
  const { player } = view

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <h2 className="side-title">{tr(...party.names.group)}</h2>
        {place && <button onClick={() => nav.openTarget('location', place.id)} className="inline-flex min-h-11 min-w-0 items-center gap-2 rounded-sm text-base text-forest-light hover:underline focus-ring"><span className="h-2 w-2 shrink-0 rounded-full bg-forest-light" aria-hidden="true" /><span className="[overflow-wrap:anywhere]">{place.name}</span></button>}
      </div>
      <Suggested party={party} />
      {!view.rules && (
        <section className="border-t border-navy pt-4" aria-label={tr('Välj regelstöd', 'Choose rules')}>
          <p className="text-lg text-parchment">{tr('Kampanjen använder en utgåva som följeslagarnas regler inte känner igen. Gruppen kan läsas, men inget slås förrän du har valt. Kampanjens egen utgåva ändras inte.', 'This campaign uses an edition the companion rules do not know. The group can be read, but nothing is rolled until you have chosen. The campaign keeps its own edition.')}</p>
          {view.choices.map((r) => <button key={r} onClick={() => { setFailed(false); party.choose(r).catch(() => setFailed(true)) }} className={`${wideButton} mt-3`}>{tr('Använd', 'Use')} {tr(...RULES[r])}</button>)}
          {failed && <p role="alert" className="mt-2 text-base text-blood-light">{tr('Valet kunde inte sparas. Försök igen.', 'The choice could not be saved. Try again.')}</p>}
        </section>
      )}
      {down.length > 0 && (
        <section className="border-t border-navy" aria-label={tr('Behöver hjälp', 'Needs help')}>
          <ul className="divide-y divide-navy">{down.map(({ m, npc }) => <MemberRow key={npc.id} m={m} npc={npc} party={party} />)}</ul>
        </section>
      )}
      <section className="border-t border-navy pt-4" aria-label={tr(...party.names.own)}>
        <h3 className="side-heading">{tr(...party.names.own)}</h3>
        {player.name && <p className="text-lg text-parchment [overflow-wrap:anywhere]">{player.name}</p>}
        {player.health && <><p className={`text-base tabular-nums ${player.health.current === 0 ? 'font-semibold text-blood-light' : 'text-parchment-dark'}`}>{player.health.current} / {player.health.max} HP{player.ac != null && ` · AC ${player.ac}`}{view.initiative?.player !== undefined && ` · ${tr('Initiativ', 'Initiative')} ${view.initiative.player}`}</p><Bar label={tr('Din HP', 'Your HP')} {...player.health} /></>}
      </section>
      {(here.length > 0 || down.length === 0) && (
        <section className="border-t border-navy" aria-label={tr('Med dig', 'With you')}>
          {here.length > 0
            ? <ul className="divide-y divide-navy">{here.map(({ m, npc }) => <MemberRow key={npc.id} m={m} npc={npc} party={party} />)}</ul>
            : <p className="pt-4 text-lg text-parchment">{tr('Du reser ensam', 'You travel alone')}</p>}
        </section>
      )}
      {open.filter(({ m }) => m.presence !== 'here').length > 0 && (
        <section className="border-t border-navy pt-4" aria-label={tr('Väntar på svar', 'Waiting for an answer')}>
          <h3 className="side-heading">{tr('Väntar på svar', 'Waiting for an answer')}</h3>
          <ul>{open.filter(({ m }) => m.presence !== 'here').map(({ m, npc }) => <li key={npc.id}><button onClick={() => card(npc.id)} className={`${textLink} min-h-11 text-left`}>{npc.name}: {m.agreements.find((a) => a.status === 'proposed')!.text}</button></li>)}</ul>
        </section>
      )}
      {away.length > 0 && <section className="border-t border-navy pt-4" aria-label={tr('Inte här', 'Not here')}><h3 className="side-heading">{tr('Inte här', 'Not here')}</h3><ul className="divide-y divide-navy">{away.map(small)}</ul></section>}
      <div className="border-t border-navy pt-4"><button onClick={() => nav.openTarget('npc', null)} className={wideButton}><Globe className="h-5 w-5" strokeWidth={1.5} aria-hidden="true" />{npcs.length > 0 ? tr('Personer i Världen', 'People in the World') : tr('Till Världen', 'To the World')}</button></div>
      <section className="border-t border-navy pt-4" aria-label={tr('Senaste händelse', 'Latest event')}>
        <h3 className="side-heading">{tr('Senaste händelse', 'Latest event')}</h3>
        {view.events[0] ? <><EventLine event={view.events[0]} link={false} /><button onClick={() => party.show({ kind: 'history', id: null })} className={`${textLink} min-h-11`}>{tr('Gruppens historik', 'The group’s history')}</button></> : <p className="mt-1 text-base text-stone">{tr('Inget har hänt i gruppen än.', 'Nothing has happened in the group yet.')}</p>}
      </section>
      {before.length > 0 && <div className="border-b border-navy"><SmallFold title={tr('Tidigare i gruppen', 'Earlier in the group')} count={before.length}><ul className="divide-y divide-navy">{before.map(small)}</ul></SmallFold></div>}
    </div>
  )
}

export function Instruct({ id }: { id: string }) {
  const tr = useTr()
  const party = usePartyTools()!
  const { campaign } = useJournal()
  const { person, placeName } = usePeople()
  const npc = person(id)
  const m = party.view?.members.find((x) => x.npcId === npc?.id)
  if (!npc || !m) return <p className="text-lg text-stone">{tr('Personen är inte i gruppen.', 'That person is not in the group.')}</p>
  const { health } = party.view!.player
  const down = party.view!.members.filter((o) => o.npcId !== m.npcId && o.presence === 'here' && isDown(o.card)).flatMap((o) => person(o.npcId)?.name ?? [])
  return (
    <div className="space-y-5">
      <h2 className="side-title">{tr('Ge instruktion', 'Give instruction')}</h2>
      <div className="flex items-center gap-4"><Face npc={npc} className="h-16 w-16" /><p className="side-name min-w-0">{npc.name}</p></div>
      {canBeTold(m) ? (
        <>
          <Options party={party} options={instructions(npc.name, { fight: party.inFight, hurt: !!health && health.current < health.max, place: placeName(campaign?.current_location_id ?? null), others: down })} />
          <p className="text-base text-stone">{tr('Du kan ändra repliken i spelfältet innan du skickar den, eller skriva något helt eget. Personen avgör själv hur den svarar.', 'You can change the line in your field before you send it, or write something of your own. The person decides how to answer.')}</p>
        </>
      ) : <p className="text-lg text-parchment">{m.presence === 'here' ? tr('Personen kan inte göra något just nu.', 'This person cannot do anything right now.') : tr('Personen är inte här och kan inte höra dig.', 'This person is not here and cannot hear you.')}</p>}
      <Suggested party={party} />
    </div>
  )
}

export function History({ id }: { id: string | null }) {
  const tr = useTr()
  const { campaignId } = useJournal()
  const party = usePartyTools()!
  const { person } = usePeople()
  const [events, setEvents] = useState<PublicEvent[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [tries, setTries] = useState(0)
  const version = party.view?.version
  useEffect(() => {
    let current = true
    getPartyHistory(campaignId, id).then((r) => { if (current) { setEvents(r.events); setFailed(false) } }, () => { if (current) setFailed(true) })
    return () => { current = false }
  }, [campaignId, id, version, tries])
  const name = id && person(id)?.name
  return (
    <div className="space-y-5">
      <h2 className="side-title">{name ? tr(`${name} i gruppen`, `${name} in the group`) : tr('Gruppens historik', 'The group’s history')}</h2>
      {failed && <div role="alert"><p className="mb-3 text-lg text-parchment">{tr('Historiken kunde inte hämtas.', 'The history could not be loaded.')}</p><button onClick={() => setTries(tries + 1)} className={wideButton}>{tr('Försök igen', 'Try again')}</button></div>}
      {!events && !failed && <p role="status" className="text-lg text-stone">{tr('Hämtar historiken', 'Loading the history')}</p>}
      {events?.length === 0 && <p className="text-lg text-stone">{tr('Inget har hänt i gruppen än.', 'Nothing has happened in the group yet.')}</p>}
      {events && byDay(events).map((d, i) => <section key={i} aria-label={`${tr('Dag', 'Day')} ${d.day}`}><h3 className="side-sub">{tr('Dag', 'Day')} {d.day}</h3><ul className="divide-y divide-navy">{d.events.map((e) => <li key={e.id}><EventLine event={e} link={!id} /></li>)}</ul></section>)}
    </div>
  )
}

const Line = ({ name, value }: { name: string; value: string }) => <div className="flex items-baseline justify-between gap-4 border-b border-navy py-2.5 text-lg"><dt className="text-parchment-dark [overflow-wrap:anywhere]">{name}</dt><dd className="text-right font-semibold tabular-nums text-parchment [overflow-wrap:anywhere]">{value}</dd></div>
const Block = ({ title, children }: { title: string; children: React.ReactNode }) => <div><h4 className="side-sub mt-4">{title}</h4>{children}</div>

function Numbers({ card, tab }: { card: Card; tab: string }) {
  const tr = useTr()
  if (card.rules === 'last-standing-d10') return tab === 'values' ? (
    <dl className="grid grid-cols-1 gap-x-8 @min-[24rem]:grid-cols-2">{card.skills.map((s) => <Line key={s.id} name={tr(...s.name)} value={s.value} />)}</dl>
  ) : (
    <>
      <dl>
        {card.weapons.map((w, i) => <Line key={i} name={`${w.name}${w.inHand ? ` (${tr('i handen', 'in hand')})` : ''}`} value={w.loaded == null ? '' : `${w.loaded} / ${w.capacity} · ${w.reserve} ${w.ammo}`} />)}
        {card.items.map((i) => <Line key={i.key} name={tr(...i.name)} value={String(i.count)} />)}
      </dl>
      {card.weapons.length + card.items.length === 0 && <p className="text-lg text-stone">{tr('Bär inget du känner till.', 'Carries nothing you know of.')}</p>}
    </>
  )
  if (!card.health) return <p className="text-lg text-stone">{tr('Du känner inte till personens värden än.', 'You do not know this person’s numbers yet.')}</p>
  const lines = (all: { name: Bilingual; value: string }[]) => <dl>{all.map((s) => <Line key={s.name[1]} name={tr(...s.name)} value={s.value} />)}</dl>
  return tab === 'values' ? (
    <>
      <dl>
        <Line name="AC" value={String(card.ac)} /><Line name={tr('Fart', 'Speed')} value={`${card.speed} ft`} /><Line name={tr('Initiativ', 'Initiative')} value={`${card.initiative! < 0 ? '−' : '+'}${Math.abs(card.initiative!)}`} />
        <Line name={tr('Vid 0 HP', 'At 0 HP')} value={card.zeroHp === 'saves' ? tr('Dödsräddningar', 'Death saves') : tr('Dör', 'Dies')} />
      </dl>
      <Block title={tr('Egenskaper', 'Abilities')}><dl className="grid grid-cols-2 gap-x-8 @min-[24rem]:grid-cols-3">{card.abilities.map((a) => <Line key={a.id} name={a.id.toUpperCase()} value={`${a.score} (${a.modifier < 0 ? '−' : '+'}${Math.abs(a.modifier)})`} />)}</dl></Block>
      {card.saves.length > 0 && <Block title={tr('Räddningsslag', 'Saving throws')}>{lines(card.saves)}</Block>}
      {card.skills.length > 0 && <Block title={tr('Färdigheter', 'Skills')}>{lines(card.skills)}</Block>}
      {card.defenses.length > 0 && <Block title={tr('Skydd', 'Defenses')}><p className="text-lg">{card.defenses.map((d) => tr(...d)).join(', ')}</p></Block>}
      {[...card.tools, ...card.senses, ...card.languages].length > 0 && <Block title={tr('Övrigt', 'Other')}><p className="text-lg text-parchment">{[...card.tools, ...card.senses, ...card.languages].join(', ')}</p></Block>}
    </>
  ) : (
    <>
      {card.attacks.length > 0 && <Block title={tr('Attacker', 'Attacks')}><dl>{card.attacks.map((a) => <Line key={a.name} name={`${a.name} · ${a.range}`} value={`${a.bonus < 0 ? '−' : '+'}${Math.abs(a.bonus)} · ${a.damage}`} />)}</dl></Block>}
      {card.spells.length > 0 && <Block title={tr('Magi', 'Magic')}><dl>{card.slots.map((s) => <Line key={s.level} name={`Spell slots · ${tr('nivå', 'level')} ${s.level}`} value={`${s.current} / ${s.max}`} />)}<Line name={tr('Koncentration', 'Concentration')} value={card.concentration ?? tr('Ingen', 'None')} />{card.spells.map((s) => <Line key={s.name} name={s.name} value={tr(...s.detail)} />)}</dl></Block>}
      {(card.resources.length > 0 || card.hitDice) && <Block title={tr('Resurser', 'Resources')}><dl>{card.resources.map((r) => <Line key={r.name} name={r.name} value={`${r.current} / ${r.max}`} />)}{card.hitDice && <Line name={`Hit Dice · D${card.hitDice.die}`} value={`${card.hitDice.current} / ${card.hitDice.max}`} />}</dl></Block>}
      <Block title={tr('Bär med sig', 'Carries')}>{card.items.length > 0 ? <dl>{card.items.map((i) => <Line key={i.name} name={i.name} value={String(i.count)} />)}</dl> : <p className="text-lg text-stone">{tr('Inget du känner till.', 'Nothing you know of.')}</p>}</Block>
    </>
  )
}

/** The part of a person's card that is about the group. Nothing for those who have never been in it. */
export function CompanionPart({ npc }: { npc: Npc }) {
  const tr = useTr()
  const party = usePartyTools()
  const { placeName } = usePeople()
  const [tab, setTab] = useState('overview')
  const m = party?.view?.members.find((x) => x.npcId === npc.id)
  if (!party || !m) return null
  const { card } = m
  const promises = m.agreements.filter((a) => a.status !== 'declined')
  const magic = card?.rules === 'dnd-2024' && card.spells.length > 0
  const tabs: [string, string][] = [
    ['overview', tr('Översikt', 'Overview')],
    ...(card ? [['values', card.rules === 'dnd-2024' ? tr('Värden', 'Stats') : tr('Färdigheter', 'Skills')], ['gear', magic ? tr('Magi & utrustning', 'Magic & gear') : tr('Utrustning', 'Gear')]] as [string, string][] : []),
  ]
  const member = m.presence !== 'left' && m.presence !== 'dead' && !!m.role
  return (
    <section aria-label={tr('I gruppen', 'In the group')} className="@container space-y-4 border-t border-navy pt-4">
      {tabs.length > 1 && (
        <div role="tablist" aria-label={tr('Följeslagarens kort', 'The companion’s card')} className="flex flex-wrap gap-x-5 border-b border-navy">
          {tabs.map(([key, label], i) => (
            <button key={key} role="tab" aria-selected={tab === key} tabIndex={tab === key ? 0 : -1} onClick={() => setTab(key)}
              onKeyDown={(e) => {
                const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0
                if (!step) return
                e.preventDefault()
                const next = (i + step + tabs.length) % tabs.length
                setTab(tabs[next][0]);
                (e.currentTarget.parentElement!.children[next] as HTMLElement).focus()
              }}
              className={`-mb-px min-h-11 border-b-2 text-lg focus-ring ${tab === key ? 'border-gold text-gold' : 'border-transparent text-parchment-dark hover:text-parchment'}`}>{label}</button>
          ))}
        </div>
      )}
      <div role={tabs.length > 1 ? 'tabpanel' : undefined} aria-label={tabs.find(([key]) => key === tab)?.[1]}>
        {tab !== 'overview' && card ? <Numbers card={card} tab={tab} /> : (
          <div className="space-y-3">
            {m.role && <p className="text-lg text-parchment">{[tr(...ROLE[m.role]), tr(...PRESENCE[m.presence])].join(' · ')}</p>}
            {member && m.presence !== 'here' && placeName(m.placeId) && <p className="flex items-center gap-2 text-base text-stone"><MapPin className="h-4 w-4" aria-hidden="true" />{tr('Senast känd plats', 'Last known place')}: {placeName(m.placeId)}</p>}
            {m.until && member && <p className="text-base text-stone">{tr('Tills', 'Until')}: {m.until}</p>}
            {card && <div><Health m={m} name={npc.name} /></div>}
            {card?.rules === 'last-standing-d10' && <p className="text-base text-stone">{tr(...CLASSES.find((c) => c.id === card.classId)!.label)}</p>}
            {about(card).length > 0 && <p className="text-base text-blood-light">{about(card).map((x) => tr(...x)).join(', ')}</p>}
            {m.task && <p className="text-lg text-parchment-dark">{tr('Just nu', 'Right now')}: {m.task}</p>}
            <Costs card={card} />
            {promises.length > 0 && <Block title={tr('Överenskommelser', 'Agreements')}><ul className="space-y-2">{promises.map((a) => <li key={a.id} className="text-lg leading-snug text-parchment [overflow-wrap:anywhere]">{a.text}<span className="block text-base text-stone">{tr(...({ proposed: ['Väntar på svar', 'Waiting for an answer'], active: ['Gäller', 'In force'], kept: ['Hållen', 'Kept'], broken: ['Bruten', 'Broken'], declined: ['', ''] } as Record<string, Bilingual>)[a.status])} · {tr('dag', 'day')} {(a.settled ?? a.made).day}</span></li>)}</ul></Block>}
          </div>
        )}
      </div>
      {canBeTold(m) && member && <button onClick={() => party.show({ kind: 'instruct', id: npc.id })} className={mainButton}><MessageSquareText className="h-5 w-5" strokeWidth={1.5} aria-hidden="true" />{tr('Ge instruktion', 'Give instruction')}</button>}
      {member && farewells(m, npc.name).length > 0 && <div className="flex flex-wrap gap-x-6">{farewells(m, npc.name).filter((o) => m.presence !== 'here' || !isDown(card) || o.label[1] !== 'Ask them to wait here').map((o) => <button key={o.label[1]} onClick={() => party.suggest(o.line)} className={`${textLink} min-h-11`}>{tr(...o.label)}</button>)}</div>}
      {m.role && <button onClick={() => party.show({ kind: 'history', id: npc.id })} className={`${textLink} min-h-11`}>{tr('Vad ni varit med om', 'What you have been through')}</button>}
    </section>
  )
}
