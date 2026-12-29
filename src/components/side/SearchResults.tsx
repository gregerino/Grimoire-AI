import type { CampaignSearch } from '@/hooks/useCampaignSearch'
import { useJournal } from '@/hooks/useJournal'
import { useTr } from '@/lib/i18n'
import { FREE_PAGE, SEARCH_GROUPS, type SearchGroup, type SearchHit } from '@/lib/journal'
import { dayLabel, KINDS } from '@/lib/journal-labels'
import { chapterNumber } from '@/lib/now'

const GROUPS: Record<SearchGroup, [sv: string, en: string]> = {
  people: ['Personer', 'People'], places: ['Platser', 'Places'], quests: ['Uppdrag', 'Quests'], goals: ['Mål', 'Goals'],
  clues: ['Ledtrådar', 'Clues'], notes: ['Anteckningar', 'Notes'], chapters: ['Kapitel', 'Chapters'], talk: ['Samtal', 'Conversations'],
}
interface Props { id: string; search: CampaignSearch; active: number; onActive: (i: number) => void; onOpen: (hit: SearchHit) => void }

export function SearchResults({ id, search: { ready, hits, retry }, active, onActive, onOpen }: Props) {
  const tr = useTr()
  const { sessions } = useJournal()
  const label = (hit: SearchHit) => hit.id === FREE_PAGE ? tr('Fri sida', 'Free page')
    : hit.title || (hit.kind ? tr(...KINDS[hit.kind].label) : hit.role === 'user' ? tr('Du sa', 'You said') : hit.group === 'chapters' ? tr('Kapitel', 'Chapter') : tr('Ur berättelsen', 'From the story'))
  const where = (hit: SearchHit) => {
    const n = hit.session_id && chapterNumber(sessions, hit.session_id)
    return [
      n ? `${tr('kapitel', 'chapter')} ${n}` : hit.session_id && tr('den här sessionen', 'this session'),
      hit.day != null && dayLabel(hit.day, null, tr), ...(hit.linked ?? []),
    ].filter(Boolean).join(' · ')
  }
  return (
    <>
      <div role="listbox" id={`${id}-list`} aria-label={tr('Träffar', 'Results')}>
        {SEARCH_GROUPS.filter((g) => hits.some((h) => h.group === g)).map((g) => (
          <div key={g} role="group" aria-labelledby={`${id}-${g}`} className="border-b border-navy pb-3 last:border-b-0">
            <p id={`${id}-${g}`} className="side-heading pb-1 pt-4">{tr(...GROUPS[g])}</p>
            {hits.map((hit, i) => hit.group === g && (
              <div
                key={hit.id} id={`${id}-${i}`} role="option" aria-selected={i === active} onClick={() => onOpen(hit)} onMouseMove={() => onActive(i)}
                className={`-mx-2 min-h-11 cursor-pointer scroll-my-4 rounded-md px-2 py-2 [overflow-wrap:anywhere] ${i === active ? 'bg-gold/15' : ''}`}
              >
                <p className="text-lg leading-snug text-parchment">
                  {label(hit)}
                  {hit.alias && <span className="text-base text-stone"> · {tr('även känd som', 'also known as')} {hit.alias}</span>}
                  {where(hit) && <span className="text-base text-stone"> · {where(hit)}</span>}
                </p>
                {hit.excerpt && <p className="line-clamp-2 text-base leading-snug text-parchment-dark">{hit.excerpt}</p>}
              </div>
            ))}
          </div>
        ))}
      </div>
      <p role="status" className={hits.length > 0 ? 'sr-only' : 'py-4 text-lg text-stone'}>
        {!ready ? tr('Skriv minst två tecken.', 'Type at least two characters.')
          : ready.failed ? tr('Sökningen fungerade inte.', 'The search did not work.')
          : hits.length === 0 ? tr('Inget du känner till passar in.', 'Nothing you know of matches.')
          : `${hits.length} ${tr('träffar', 'results')}`}
      </p>
      {ready?.failed && <button onClick={retry} className="min-h-11 rounded-sm text-lg text-gold underline underline-offset-4 focus-ring">{tr('Försök igen', 'Try again')}</button>}
    </>
  )
}
