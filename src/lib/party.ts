import type { Card, MemberView, PartyView, PublicEvent } from '@/games/party/types'
import type { Bilingual } from '@/games/types'

/** Adds something to say after what the player has already written. */
export const addLine = (draft: string, line: string): string => (draft.trim() ? `${draft.replace(/\s+$/, '')}\n${line}` : line)
/** Takes the last one back, if the player has not rewritten it. */
export function takeBack(draft: string, line: string): string {
  const at = draft.lastIndexOf(line)
  if (at < 0) return draft
  return (draft.slice(0, at).replace(/\n$/, '') + draft.slice(at + line.length)).replace(/^\n/, '')
}

export const isDown = (card: Card | null) => !!card && (card.rules === 'dnd-2024' ? !!card.zero || card.health?.current === 0 : card.down)
/** Someone who is here and can hear and do something. */
export const canBeTold = (m: MemberView) => m.presence === 'here' && !isDown(m.card)

/** How it stands at 0 HP, in clear words. The four ways are very different. */
export function zeroText(m: MemberView): Bilingual | null {
  if (m.presence === 'dead') return ['Död', 'Dead']
  if (!m.card || !isDown(m.card)) return null
  if (m.card.rules === 'last-standing-d10') return ['Nere, behöver vård', 'Down, needs treatment']
  const { zero } = m.card
  if (zero?.state === 'dying') return [`Döende. Dödsräddningar: ${zero.successes} av 3 lyckade, ${zero.failures} av 3 misslyckade`, `Dying. Death saves: ${zero.successes} of 3 succeeded, ${zero.failures} of 3 failed`]
  if (zero?.state === 'knocked-out') return ['Medvetslös, men inte döende', 'Knocked out, but not dying']
  return ['Stabil, men medvetslös', 'Stable, but unconscious']
}
export const ROLE: Record<NonNullable<MemberView['role']>, Bilingual> = { companion: ['Följeslagare', 'Companion'], ally: ['Tillfällig allierad', 'Temporary ally'], escort: ['Under eskort', 'Under escort'] }
export const PRESENCE: Record<MemberView['presence'], Bilingual> = { here: ['Här nu', 'Here now'], waiting: ['Väntar', 'Waiting'], separated: ['Skild från gruppen', 'Separated from the group'], left: ['Har lämnat gruppen', 'Has left the group'], dead: ['Död', 'Dead'] }

export interface Option { label: Bilingual; line: Bilingual }
/** Words to begin from. What the person does about it is for the story to say. */
export function instructions(name: string, at: { fight: boolean; hurt: boolean; place: string | null; others: string[] }): Option[] {
  return [
    { label: ['Håll utkik', 'Keep watch'], line: [`${name}, håll utkik.`, `${name}, keep watch.`] },
    { label: ['Stanna i skydd', 'Stay in cover'], line: [`${name}, stanna i skydd.`, `${name}, stay in cover.`] },
    { label: ['Följ mig tyst', 'Follow me quietly'], line: [`${name}, följ mig tyst.`, `${name}, follow me quietly.`] },
    ...(at.hurt ? [{ label: ['Be om vård', 'Ask for treatment'] as Bilingual, line: [`${name}, hjälp mig med såret.`, `${name}, help me with this wound.`] as Bilingual }] : []),
    ...at.others.map((other): Option => ({ label: [`Hjälp ${other}`, `Help ${other}`], line: [`${name}, hjälp ${other}.`, `${name}, help ${other}.`] })),
    ...(at.fight ? [{ label: ['Hjälp mig i striden', 'Help me in the fight'] as Bilingual, line: [`${name}, hjälp mig att komma åt fienden.`, `${name}, help me get at the enemy.`] as Bilingual }]
      : [{ label: ['Undersök platsen', 'Look around'] as Bilingual, line: at.place ? [`${name}, undersök ${at.place}.`, `${name}, look around ${at.place}.`] as Bilingual : [`${name}, undersök platsen.`, `${name}, look around.`] as Bilingual }]),
  ]
}

export const askToJoin = (name: string): Bilingual => [`${name}, vill du slå följe med mig?`, `${name}, will you travel with me?`]
/** Changes in who travels with the player are asked for in the story too. */
export function farewells(m: MemberView, name: string): Option[] {
  if (m.presence === 'here') return [
    { label: ['Be personen vänta här', 'Ask them to wait here'], line: [`${name}, vänta här tills jag kommer tillbaka.`, `${name}, wait here until I come back.`] },
    { label: ['Lämna över något', 'Hand something over'], line: [`Jag ger ${name} `, `I give ${name} `] },
    { label: ['Skiljas åt', 'Part ways'], line: [`${name}, här skiljs våra vägar.`, `${name}, this is where we part ways.`] },
  ]
  if (m.presence === 'waiting' || m.presence === 'separated') return [{ label: ['Återförenas', 'Meet again'], line: [`Jag går till ${name} så att vi kan fortsätta tillsammans.`, `I go to ${name} so that we can go on together.`] }]
  return []
}

/** The care that is possible now for someone who is down. Null when nobody can give any. */
export function careFor(m: MemberView, name: string, view: PartyView, kits: number, nameOf: (id: string) => string): Bilingual | null {
  const card = m.card
  if (m.presence !== 'here' || !card || !isDown(card)) return null
  if (card.rules === 'dnd-2024') return card.zero?.state === 'dying' ? [`Jag försöker stabilisera ${name}.`, `I try to stabilize ${name}.`] : null
  if (kits > 0) return [`Jag använder ett första hjälpen-kit på ${name}.`, `I use a first aid kit on ${name}.`]
  const helper = view.members.find((o) => o.npcId !== m.npcId && canBeTold(o) && o.card?.rules === 'last-standing-d10' && o.card.items.some((i) => i.key === 'kits' && i.count > 0))
  return helper ? [`${nameOf(helper.npcId)}, hjälp ${name} med ditt första hjälpen-kit.`, `${nameOf(helper.npcId)}, help ${name} with your first aid kit.`] : null
}

/** How it went. An attack on someone in the group is told from the attacker's side, like its title. */
export function outcome(e: Pick<PublicEvent, 'kind' | 'success'>): Bilingual | null {
  if (e.success == null) return null
  if (e.kind === 'attacked' || e.kind === 'dodge') return e.success ? ['missar', 'misses'] : ['träffar', 'hits']
  return e.success ? ['lyckas', 'succeeds'] : ['misslyckas', 'fails']
}

/** Newest first, in the days they happened. */
export function byDay(events: PublicEvent[]): { day: number; events: PublicEvent[] }[] {
  const days: { day: number; events: PublicEvent[] }[] = []
  for (const e of events) {
    if (days.at(-1)?.day === e.day) days.at(-1)!.events.push(e)
    else days.push({ day: e.day, events: [e] })
  }
  return days
}
