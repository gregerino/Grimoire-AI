import { useState } from 'react'
import { Button } from '@/components/ui/Button'
import { useTr } from '@/lib/i18n'
import type { Bilingual } from '../../types'
import type { PlayProps } from '../../ui'
import { THROWABLE_NAMES, THROWABLES } from '../data'
import { diceLabel, type Action } from '../engine'
import { perk } from '../state'
import { actionLabel, type PublicPending } from '../view'
import { Icon, Page } from './parts'
import { activeWeapon, stuffLines, survivorOf } from './text'

const OWN_DICE = 'grimoire-own-dice'
const signed = (n: number) => (n < 0 ? `−${-n}` : `+${n}`)

/** Everything that waits for the player, just above "What do you do?". */
export function Tray(props: PlayProps) {
  const tr = useTr()
  const { game, act, leave, tell, busy } = props
  const s = survivorOf(game)
  const { pending } = game
  const last = game.log[game.log.length - 1]

  return (
    <div className="max-h-[45dvh] shrink-0 space-y-3 overflow-y-auto border-t border-navy bg-dark-navy px-4 py-3 text-base md:px-10 empty:hidden">
      {last && last.facts.length > 0 && game.untold && <Result entry={last} />}
      {s.dead && <p role="status" className="flex items-center gap-2 text-blood-light"><Icon name="warning" />{tr('Överlevaren är död.', 'The survivor is dead.')} <Page page={86} /></p>}
      {pending?.kind === 'roll' && <RollCard key={`${pending.id}:${pending.rerolls ? 'again' : ''}`} {...props} pending={pending} />}
      {pending?.kind === 'action' && (
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label={tr('Föreslagen handling', 'Suggested action')}>
          <span className="mr-auto text-parchment">{tr(...pending.label)}?</span>
          <Button size="sm" disabled={busy} onClick={() => act(pending.action)}>{tr('Gör det', 'Do it')}</Button>
          <Button size="sm" variant="ghost" disabled={busy} onClick={leave}>{tr('Låt bli', 'Leave it')}</Button>
        </div>
      )}
      {!pending && s.offer && (
        <div className="space-y-2" role="group" aria-label={tr('Erbjudande', 'Offer')}>
          <p className="text-parchment">
            {s.offer.from}: {tr('du får', 'you get')} {stuffLines(s.offer.gives).map((l) => tr(...l)).join(', ') || tr('inget', 'nothing')}
            {stuffLines(s.offer.costs).length > 0 && <>, {tr('du ger', 'you give')} {stuffLines(s.offer.costs).map((l) => tr(...l)).join(', ')}</>}
          </p>
          <div className="flex gap-2">
            <Button size="sm" disabled={busy} onClick={() => act({ type: 'acceptOffer' })}>{tr('Ta emot', 'Accept')}</Button>
            <Button size="sm" variant="ghost" disabled={busy} onClick={() => act({ type: 'declineOffer' })}>{tr('Tacka nej', 'Decline')}</Button>
          </div>
        </div>
      )}
      {!pending && !s.dead && s.encounter && <Fight {...props} />}
      {!pending && !s.dead && !s.encounter && !game.untold && (s.zone || s.bodies.length > 0) && (
        <div className="flex flex-wrap gap-2">
          {s.zone && s.zone.attempts !== 0 && <Act {...props} action={{ type: 'scavenge' }} />}
          {s.bodies.map((b) => <Act key={b.uid} {...props} action={{ type: 'loot', body: b.uid }} />)}
        </div>
      )}
      {game.untold && !pending && (
        <Button size="sm" variant="outline" disabled={busy} onClick={tell}>{tr('Berätta vad som händer', 'Tell what happens')}</Button>
      )}
    </div>
  )
}

function Act({ game, act, busy, action, primary }: PlayProps & { action: Action; primary?: boolean }) {
  const tr = useTr()
  return <Button size="sm" variant={primary ? 'primary' : 'outline'} disabled={busy} onClick={() => act(action)}>{tr(...actionLabel(action, game.survivor))}</Button>
}

function Result({ entry }: { entry: PlayProps['game']['log'][number] }) {
  const tr = useTr()
  const o = entry.outcome
  // A throw on the page has already been read out.
  const thrown = !!o?.cast || entry.facts.some((f) => f.throws)
  return (
    <details role={thrown ? undefined : 'status'} className="text-parchment">
      <summary className="cursor-pointer rounded-sm focus-ring">
        {tr(...entry.title)}{o && <>: <strong className="tabular-nums">{o.total}</strong></>}
        {o?.success != null && <span className={o.success ? 'text-forest-light' : 'text-blood-light'}> {o.success ? tr('Lyckat', 'Success') : tr('Misslyckat', 'Failure')}{o.crit && ` (${tr('kritiskt', 'critical')})`}</span>}
      </summary>
      <ul className="mt-1 space-y-1 text-sm text-parchment-dark">
        {entry.facts.map((f, i) => <li key={i}>{tr(...f.text)} {f.calc && <span className="tabular-nums text-stone">{f.calc}</span>} <Page page={f.page} /></li>)}
      </ul>
    </details>
  )
}

function RollCard({ game, roll, leave, busy, pending }: PlayProps & { pending: Extract<PublicPending, { kind: 'roll' }> }) {
  const tr = useTr()
  const s = survivorOf(game)
  const r = pending.roll
  const [own, setOwn] = useState(() => { try { return localStorage.getItem(OWN_DICE) === '1' } catch { return false } })
  const [values, setValues] = useState<string[]>(() => r.dice.map(() => ''))
  const [sent, setSent] = useState(false)
  const [inspiration, setInspiration] = useState(false)
  const naturals = values.map(Number)
  const valid = naturals.every((n, i) => Number.isInteger(n) && n >= 1 && n <= r.dice[i])
  const send = (more: { choice?: 'double' | 'max'; decision?: 'keep' | 'resilience' | 'fury' | 'precision' } = {}) => {
    setSent(true)
    roll({ rollId: pending.id, ...(own && !more.decision && more.choice !== 'max' && { naturals }), ...(inspiration && { inspiration }), ...more })
  }
  const chooseOwn = (on: boolean) => {
    setOwn(on)
    try { localStorage.setItem(OWN_DICE, on ? '1' : '0') } catch { /* asked again next time */ }
  }
  const rerollNames: Record<string, Bilingual> = { resilience: ['Slå om med Resilience', 'Reroll with Resilience'], fury: ['Slå om med Fury', 'Reroll with Fury'], precision: ['Slå om med Precision', 'Reroll with Precision'] }

  return (
    <div role="group" aria-label={tr('Väntande slag', 'Waiting roll')} className="space-y-2.5">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <Icon name="d10" className="h-5 w-5 self-center text-gold" />
        <span className="font-display text-xl text-parchment">{tr(...r.title)}</span>
        <span className="tabular-nums text-parchment">{diceLabel(r.dice)}{r.bonus.map((b) => ` ${signed(b.value)}`).join('')}</span>
        <Page page={r.page} />
      </div>
      {(r.bonus.length > 0 || r.keep !== 'sum') && (
        <p className="text-sm text-stone">
          {[...r.bonus.map((b) => `${tr(...b.label)} ${signed(b.value)}`), ...(r.keep === 'high' ? [tr('fördel: högsta av de två första', 'advantage: highest of the first two')] : r.keep === 'low' ? [tr('nackdel: lägsta av de två första', 'disadvantage: lowest of the first two')] : [])].join(', ')}
        </p>
      )}
      {pending.rerolls ? (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-parchment">{tr('Slaget misslyckas:', 'The roll fails:')} {r.rolled?.join(', ')}</span>
          {pending.rerolls.map((id) => <Button key={id} size="sm" disabled={busy} onClick={() => send({ decision: id })}>{tr(...rerollNames[id])}</Button>)}
          <Button size="sm" variant="ghost" disabled={busy} onClick={() => send({ decision: 'keep' })}>{tr('Behåll', 'Keep it')}</Button>
        </div>
      ) : (
        <>
          {own && (
            <div className="flex flex-wrap gap-2">
              {r.dice.map((sides, i) => (
                <label key={i} className="text-sm text-stone">{tr('T', 'd')}{sides}
                  <input
                    type="number" inputMode="numeric" min={1} max={sides} value={values[i]}
                    onChange={(e) => setValues((all) => all.map((v, at) => (at === i ? e.target.value : v)))}
                    onKeyDown={(e) => { if (e.key === 'Enter' && valid && !r.critChoice && !busy) send() }}
                    className="ml-1.5 h-11 w-16 rounded-md border border-navy bg-midnight px-2 text-base text-parchment focus-ring"
                  />
                </label>
              ))}
            </div>
          )}
          {r.inspire && s.inspiration && (
            <label className="flex items-center gap-2 text-sm text-parchment"><input type="checkbox" checked={inspiration} onChange={(e) => setInspiration(e.target.checked)} className="accent-(--color-gold)" />{tr('Använd inspiration (+3)', 'Use inspiration (+3)')}</label>
          )}
          <div className="flex flex-wrap items-center gap-2">
            {r.critChoice ? (
              <>
                <Button size="sm" disabled={busy || (own && !valid)} onClick={() => send({ choice: 'double' })}>{tr('Slå och dubbla skadan', 'Roll and double the damage')}</Button>
                <Button size="sm" variant="outline" disabled={busy} onClick={() => send({ choice: 'max' })}>{tr('Ta högsta skada', 'Take maximum damage')}</Button>
              </>
            ) : (
              <Button size="sm" disabled={busy || (own && !valid)} onClick={() => send()}>{own ? tr('Använd mina tärningar', 'Use my dice') : tr('Slå', 'Roll')}</Button>
            )}
            <Button size="sm" variant="ghost" onClick={() => chooseOwn(!own)}>{own ? tr('Låt appen slå', 'Let the app roll') : tr('Egna tärningar', 'Own dice')}</Button>
            {pending.optional && <Button size="sm" variant="ghost" disabled={busy} onClick={leave}>{tr('Gör något annat', 'Do something else')}</Button>}
          </div>
        </>
      )}
      {sent && busy && <p role="status" className="dice-wait text-sm text-stone">{tr('Slaget avgörs…', 'Settling the roll…')}</p>}
    </div>
  )
}

const CONDITION: Record<string, Bilingual> = { unhurt: ['oskadd', 'unhurt'], wounded: ['sårad', 'wounded'], badly: ['svårt skadad', 'badly hurt'], down: ['nere', 'down'] }
const DISTANCE: Record<string, Bilingual> = { engaged: ['inom armlängd', "at arm's length"], near: ['nära', 'near'], far: ['långt bort', 'far'] }

export function Fight(props: PlayProps) {
  const tr = useTr()
  const { game } = props
  const s = survivorOf(game)
  const e = game.survivor.encounter!
  const alive = e.enemies.filter((x) => x.condition !== 'down')
  const [chosen, setChosen] = useState<string | null>(null)
  const target = alive.find((x) => x.uid === chosen) ?? alive[0]
  if (!target) return null
  const weapon = activeWeapon(s)
  const fighting = e.awareness === 'detected'
  const held = alive.some((x) => x.holding)
  const more = e.attack && e.attack.uid === s.active && e.attack.left > 0
  const throwables = THROWABLES.filter((t) => s.throwables[t] > 0)

  if (e.phase === 'react' && e.incoming[0]) {
    const attack = e.incoming[0]
    const names = attack.enemies.map((id) => e.enemies.find((x) => x.uid === id)?.name).join(', ')
    const melee = attack.attack.range === 'melee' && attack.enemies.length === 1
    return (
      <div role="group" aria-label={tr('Du attackeras', 'You are attacked')} className="space-y-2">
        <p className="flex items-center gap-2 text-parchment"><Icon name="warning" className="h-5 w-5 text-blood-light" />{names}: {attack.attack.name}</p>
        <div className="flex flex-wrap gap-2">
          <Act {...props} primary action={{ type: 'react', how: 'dodge' }} />
          {melee && <Act {...props} action={{ type: 'react', how: 'grapple' }} />}
          {melee && !weapon.gun && <Act {...props} action={{ type: 'react', how: 'counter' }} />}
        </div>
      </div>
    )
  }
  if (e.phase === 'shiv') {
    return (
      <div role="group" aria-label={tr('Du grips', 'You are grabbed')} className="flex flex-wrap gap-2">
        <Act {...props} primary action={{ type: 'shiv', use: true }} />
        <Act {...props} action={{ type: 'shiv', use: false }} />
      </div>
    )
  }

  return (
    <div role="group" aria-label={tr('Konfrontation', 'Encounter')} className="space-y-2.5">
      <div className="flex flex-wrap items-center gap-2">
        <span className="ls-label">{fighting ? `${tr('Runda', 'Round')} ${e.round}` : e.awareness === 'alert' ? tr('De är vaksamma', 'They are alert') : tr('De har inte sett dig', 'They have not seen you')}</span>
        {alive.map((x) => (
          <button
            key={x.uid} aria-pressed={x.uid === target.uid} onClick={() => setChosen(x.uid)}
            className={`min-h-9 rounded-md border px-2.5 text-left text-sm focus-ring ${x.uid === target.uid ? 'border-gold text-parchment' : 'border-navy text-stone'}`}
          >
            {x.name}: {tr(...CONDITION[x.condition])}, {tr(...DISTANCE[x.distance])}{x.behind && `, ${tr('du är bakom', 'you are behind')}`}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap gap-2">
        {!fighting && (
          <>
            {target.behind ? <Act {...props} primary action={{ type: 'stealthKill', target: target.uid }} />
              : <Button size="sm" disabled={props.busy} onClick={() => props.act({ type: 'sneak', target: target.uid })}>{tr('Smyg upp bakom', 'Sneak up behind')}</Button>}
            <Button size="sm" variant="outline" disabled={props.busy} onClick={() => props.act({ type: 'sneak' })}>{tr('Smyg förbi', 'Sneak past')}</Button>
            {s.bottleBrick && <Act {...props} action={{ type: 'distract' }} />}
          </>
        )}
        {held && <Button size="sm" disabled={props.busy} onClick={() => props.act({ type: 'escape' })}>{tr('Slit dig loss', 'Break free')}</Button>}
        {!held && (weapon.gun ? weapon.loaded! > 0 : fighting && target.distance === 'engaged') && <Act {...props} primary={fighting} action={{ type: 'attack', target: target.uid }} />}
        {weapon.gun && fighting && !held && weapon.loaded! > 0 && perk(s, 'suppressingFire') > 0 && !more && (
          <Button size="sm" variant="outline" disabled={props.busy} onClick={() => props.act({ type: 'attack', target: target.uid, suppress: true })}>{tr('Tryck ner dem', 'Suppress them')}</Button>
        )}
        {weapon.gun && weapon.reserve! > 0 && <Act {...props} action={{ type: 'reload', weapon: s.active }} />}
        {fighting && !held && !e.moved && target.distance !== 'engaged' && <Act {...props} action={{ type: 'move', to: 'engage', target: target.uid }} />}
        {fighting && !held && !e.moved && e.coverAvailable > 0 && !e.cover && <Act {...props} action={{ type: 'move', to: 'cover' }} />}
        {fighting && !held && !e.moved && alive.some((x) => x.distance === 'engaged') && <Act {...props} action={{ type: 'move', to: 'away' }} />}
        {fighting && <Act {...props} action={{ type: 'hide' }} />}
        {fighting && s.kits > 0 && <Act {...props} action={{ type: 'useKit' }} />}
        {throwables.filter((t) => t !== 'trapMine').map((t) => <Act key={t} {...props} action={{ type: 'throw', item: t, target: target.uid }} />)}
        {fighting && s.bottleBrick && <Act {...props} action={{ type: 'throw', item: s.bottleBrick, target: target.uid }} />}
        {(['trapMine', 'nailBomb'] as const).filter((t) => s.throwables[t] > 0 && (t !== 'trapMine' || e.awareness === 'undetected')).map((t) => <Act key={`p${t}`} {...props} action={{ type: 'place', item: t }} />)}
        {fighting && <Act {...props} action={{ type: 'endTurn' }} />}
      </div>
      {[...s.guns, ...s.melee].filter((w) => w.slot !== 'pack' && w.uid !== s.active).length > 0 && (
        <div className="flex flex-wrap gap-2">
          {[...s.guns, ...s.melee].filter((w) => w.slot !== 'pack' && w.uid !== s.active).map((w) => (
            <Button key={w.uid} size="sm" variant="ghost" disabled={props.busy} onClick={() => props.act({ type: 'draw', weapon: w.uid })}>{tr(...actionLabel({ type: 'draw', weapon: w.uid }, game.survivor))}</Button>
          ))}
        </div>
      )}
      {e.traps.length > 0 && <p className="text-sm text-stone">{tr('Gillrat:', 'Set:')} {e.traps.map((t) => tr(...THROWABLE_NAMES[t])).join(', ')}</p>}
    </div>
  )
}
