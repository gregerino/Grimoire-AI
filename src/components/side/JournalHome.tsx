import type { ReactNode } from 'react'
import { GoalsTab } from '@/components/campaign/tabs/GoalsTab'
import { QuestTab } from '@/components/campaign/tabs/QuestTab'
import { NotesView } from '@/components/journal/NotesView'
import { NowView } from '@/components/journal/NowView'
import { ChapterList } from '@/components/session/ChapterList'
import { useJournal } from '@/hooks/useJournal'
import { useSections } from '@/hooks/useSections'
import { useTr } from '@/lib/i18n'
import { dayLabel } from '@/lib/journal-labels'
import { followable } from '@/lib/now'
import { NoteForm } from './NoteForm'
import { Fold } from './parts'

export type Part = (tab: 'now' | 'log' | 'goals' | 'world') => ReactNode

interface Props {
  /** A section to open and bring into view. */
  section?: string
  /** Counts up when the cursor should be in the quick note. */
  quickFocus: number
  /** What the game itself adds to a section. */
  part: Part
  chaptersLabel: [sv: string, en: string]
  currentChapterId: string | null
  onOpenChapter: (sessionId: string) => void
  onOpenPage: () => void
}

/** The journal: write first, then read what was written, then the rest. */
export function JournalHome({ section, quickFocus, part, chaptersLabel, currentChapterId, onOpenChapter, onOpenPage }: Props) {
  const tr = useTr()
  const { campaignId, campaign, status, quickStart, unseen, places, quests, sessions, started } = useJournal()
  const { box, of } = useSections('journal', section)
  const news = unseen.reduce((n, t) => n + t.changes.length, 0)
  const place = places.find((p) => p.id === campaign?.current_location_id)
  const now = news > 0 ? `${news} ${tr('nyheter', 'changes')}` : [started && campaign && dayLabel(campaign.world_day, null, tr), place?.name].filter(Boolean).join(' · ')

  return (
    <div ref={box} className="space-y-8">
      {(status === 'ready' || status === 'loading') && <NoteForm draftKey="quick" start={quickStart} heading={tr('Snabbanteckning', 'Quick note')} focus={quickFocus} />}
      <NotesView onOpenPage={onOpenPage} />
      <div>
        <div data-section="now"><Fold title={tr('Just nu', 'Right now')} hint={now} {...of('now')}><NowView compact>{part('now')}</NowView></Fold></div>
        <div data-section="quests">
          <Fold title={tr('Uppdrag och mål', 'Quests and goals')} count={followable(quests).length} {...of('quests')}>
            <div className="space-y-8">
              <section aria-label={tr('Uppdrag', 'Quests')}><h4 className="side-sub">{tr('Uppdrag', 'Quests')}</h4><QuestTab /></section>
              <section aria-label={tr('Mål', 'Goals')}><h4 className="side-sub">{tr('Mål', 'Goals')}</h4><GoalsTab campaignId={campaignId} />{part('goals')}</section>
            </div>
          </Fold>
        </div>
        <div data-section="chapters" className="border-b border-navy">
          <Fold title={tr(...chaptersLabel)} count={sessions.filter((s) => s.ended_at).length} {...of('chapters')}>
            <ChapterList sessions={sessions} currentId={currentChapterId} onRead={onOpenChapter} />
            {part('log')}
          </Fold>
        </div>
      </div>
    </div>
  )
}
