import { Bookmark, Check, ChevronDown } from 'lucide-react'
import { useJournal } from '@/hooks/useJournal'
import { useLocal } from '@/hooks/useLocal'
import { useTr } from '@/lib/i18n'
import { resolveNow } from '@/lib/now'
import { nameLink } from './NoteCard'

/** One quiet line by the text field about what the player follows. Hidden when nothing is followed. */
export function NowStrip({ onOpen }: { onOpen: () => void }) {
  const tr = useTr()
  const { campaign, campaignId, state, nav, ...data } = useJournal()
  const [open, setOpen] = useLocal(`${campaignId}:strip`, false)
  const { followed, clues } = resolveNow({ ...data, placeId: campaign?.current_location_id ?? null, followed: state.followed })
  if (!followed) return null
  const news = followed.quest.updates?.at(-1)?.text

  return (
    <section aria-label={tr('Du följer', 'You follow')} className="shrink-0 border-t border-navy/70 bg-midnight px-4 md:px-10">
      <div className="max-w-[44rem]">
        <button onClick={() => setOpen(!open)} aria-expanded={open} className="flex min-h-9 w-full items-center gap-2 rounded-sm text-left text-sm text-stone hover:text-parchment focus-ring">
          {followed.done ? <Check className="h-4 w-4 shrink-0 text-forest-light" aria-hidden="true" /> : <Bookmark className="h-4 w-4 shrink-0 text-gold" strokeWidth={1.5} aria-hidden="true" />}
          <span className="min-w-0 flex-1 truncate"><span className="sr-only sm:not-sr-only">{tr('Du följer', 'You follow')} </span><span className="text-parchment">{followed.quest.title}</span></span>
          <ChevronDown className={`h-4 w-4 shrink-0 transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
        </button>
        {open && (
          <div className="max-h-40 space-y-1.5 overflow-y-auto pb-2.5 text-base text-parchment-dark">
            {followed.done && <p>{tr('Det du följer är klart. Välj nästa i Just nu.', 'What you follow is done. Choose the next one under Right now.')}</p>}
            {news && <p>{news}</p>}
            {clues.slice(0, 2).map((c) => <p key={c.key}><span className="text-stone">{tr('Ledtråd', 'Clue')}</span> {c.text}</p>)}
            <p className="flex flex-wrap gap-x-4">
              <button onClick={() => nav.openTarget(followed.kind, followed.quest.id)} className={`${nameLink} min-h-9`}>{followed.kind === 'goal' ? tr('Visa mål', 'Show goal') : tr('Visa uppdrag', 'Show quest')}</button>
              <button onClick={onOpen} className={`${nameLink} min-h-9`}>{tr('Just nu', 'Right now')}</button>
            </p>
          </div>
        )}
      </div>
    </section>
  )
}
