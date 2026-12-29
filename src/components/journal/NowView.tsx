import { Fragment, type ReactNode } from 'react'
import { Check, NotebookPen } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { useJournal } from '@/hooks/useJournal'
import { useTr } from '@/lib/i18n'
import { changeText, type Source } from '@/lib/journal'
import { CERTAIN, dayLabel } from '@/lib/journal-labels'
import { resolveNow } from '@/lib/now'
import { FollowPicker } from './FollowPicker'
import { nameLink } from './NoteCard'
import { JournalTrouble } from './NotesView'
import { SinceLast } from './SinceLast'

/** Where the player is and what they are doing, from saved things only. */
export function NowView({ children, compact }: { children?: ReactNode; /** Without the note button, where there is a note field beside it. */ compact?: boolean }) {
  const tr = useTr()
  const { status, started, reload, campaign, nav, compose, edit, state, ...data } = useJournal()
  const now = resolveNow({ ...data, placeId: campaign?.current_location_id ?? null, followed: state.followed })
  const { place, people, followed, latest, clues, questions } = now
  // Day 1, 08:00 is what a campaign starts with, so it says nothing.
  const time = started && campaign && !(campaign.world_day === 1 && campaign.world_hour === 8 && data.changes.length === 0) ? dayLabel(campaign.world_day, campaign.world_hour, tr) : null
  const words = (text: string, open: (() => void) | null) => (open ? <button onClick={open} className={`${nameLink} font-body text-lg leading-snug`}>{text}</button> : <span>{text}</span>)
  const from = (source: Source | null) => source && (
    <button onClick={() => nav.openSource(source)} className="block min-h-8 rounded-sm font-ui text-sm text-stone underline underline-offset-4 hover:text-gold focus-ring">
      {source.kind === 'message' ? tr('Visa samtalet', 'Show the conversation') : tr('Visa kapitlet', 'Show the chapter')}
    </button>
  )

  return (
    <div className="space-y-5">
      {(place || time) && (
        <div>
          <p className="font-display text-xl leading-snug text-parchment [overflow-wrap:anywhere]">
            {place && <button onClick={() => nav.openTarget('location', place.id)} className="rounded-sm text-left hover:text-gold focus-ring">{place.name}</button>}
            {place && time && ' · '}{time}
          </p>
          {people.length > 0 && (
            <p className="mt-1 font-body text-lg text-parchment-dark">
              {tr('Du är här med', 'You are here with')}{' '}
              {people.map((n, i) => (
                <Fragment key={n.id}>{i > 0 && (i === people.length - 1 ? ` ${tr('och', 'and')} ` : ', ')}<button onClick={() => nav.openTarget('npc', n.id)} className={nameLink}>{n.name}</button></Fragment>
              ))}.
            </p>
          )}
        </div>
      )}
      {!started && <p className="font-body text-lg text-parchment-dark">{tr('Berättelsen har inte börjat. Du kan redan nu skriva din första anteckning.', 'The story has not begun. You can already write your first note.')}</p>}

      <SinceLast />

      <dl className="space-y-4">
        {status === 'ready' && (followed || data.quests.some((q) => q.status === 'active' || q.status === 'rumor')) && (
          <Row title={tr('Du följer', 'You follow')}>
            {followed && words(followed.quest.title, () => nav.openTarget(followed.kind, followed.quest.id))}
            {followed?.done && (
              <p className="flex items-center gap-1 font-ui text-sm text-forest-light">
                <Check className="h-4 w-4" aria-hidden="true" />{followed.quest.status === 'failed' ? tr('Avslutat utan att lyckas', 'Ended without success') : followed.kind === 'goal' ? tr('Uppnått', 'Reached') : tr('Klart', 'Completed')}
              </p>
            )}
            <div className="mt-2 font-ui"><FollowPicker label={!followed ? tr('Välj vad du följer', 'Choose what to follow') : followed.done ? tr('Välj nästa', 'Choose the next one') : tr('Följ något annat', 'Follow something else')} /></div>
          </Row>
        )}
        {latest && (
          <Row title={tr('Senast', 'Latest')}>
            {words(latest.text ?? changeText(latest.change!, tr), latest.change?.target.type === 'event' && latest.source ? () => nav.openSource(latest.source!) : () => nav.openTarget(latest.target.type, latest.target.id))}
            {from(latest.source)}
          </Row>
        )}
        {clues.length > 0 && (
          <Row title={clues.length > 1 ? tr('Ledtrådar', 'Clues') : tr('Ledtråd', 'Clue')}>
            <ul className="space-y-2">
              {clues.map((c) => {
                const certain = c.entry?.certainty && CERTAIN[c.entry.certainty]
                return (
                  <li key={c.key}>
                    {words(c.text, c.entry ? () => edit(c.entry!) : c.source ? () => nav.openSource(c.source!) : null)}
                    {certain && <span className="flex items-center gap-1 font-ui text-sm text-stone"><certain.icon className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />{tr(...certain.label)}</span>}
                  </li>
                )
              })}
            </ul>
          </Row>
        )}
        {questions.length > 0 && (
          <Row title={questions.length > 1 ? tr('Öppna frågor', 'Open questions') : tr('Öppen fråga', 'Open question')}>
            <ul className="space-y-2">{questions.map((q) => <li key={q.key}>{words(q.text, q.entry ? () => edit(q.entry!) : () => nav.openSource(q.source!))}</li>)}</ul>
          </Row>
        )}
      </dl>
      {children}

      <JournalTrouble status={status} onRetry={() => void reload()} />
      <div className="flex flex-wrap gap-2">
        {status === 'ready' && !compact && <Button variant="outline" className="h-11" icon={<NotebookPen className="h-4 w-4" aria-hidden="true" />} onClick={() => compose()}>{tr('Anteckna', 'Take a note')}</Button>}
        {followed && <Button variant="ghost" className="h-11" onClick={() => nav.openTarget(followed.kind, followed.quest.id)}>{followed.kind === 'goal' ? tr('Visa mål', 'Show goal') : tr('Visa uppdrag', 'Show quest')}</Button>}
      </div>
    </div>
  )
}

export function Row({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div>
      <dt className="text-sm font-semibold text-gold">{title}</dt>
      <dd className="mt-0.5 font-body text-lg leading-snug text-parchment [overflow-wrap:anywhere]">{children}</dd>
    </div>
  )
}
