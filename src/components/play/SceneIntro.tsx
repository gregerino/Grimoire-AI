import { BookOpen } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { BookDivider } from '@/components/ui/Ornament'
import { gameOrNull } from '@/games/registry'
import { characterLine, useTr } from '@/lib/i18n'
import type { Moment } from '@/lib/moment'
import type { Campaign } from '@/types/database'

interface Props {
  campaign: Campaign
  moment: Moment
  disabled: boolean
  /** Sends a first turn. Only ever called by a click. */
  onBegin: () => void
  onReadDiary: (sessionId: string) => void
}

/** What the player meets when no session is in progress. */
export function SceneIntro({ campaign, moment, disabled, onBegin, onReadDiary }: Props) {
  const tr = useTr()
  const isNew = moment.kind === 'new'
  const terms = gameOrNull(campaign)?.terms
  const character = characterLine(campaign, tr)

  return (
    <div className="flex-1 overflow-y-auto px-5 py-8 md:px-10 md:py-12" data-testid={`intro-${moment.kind}`}>
      <div className="prose-narrative space-y-5">
        <h1 className="font-display text-3xl leading-tight text-parchment md:text-4xl">
          {isNew ? campaign.name : moment.place?.name ?? campaign.name}
        </h1>

        {isNew ? (
          <>
            {campaign.description && <p>{campaign.description}</p>}
            <p>
              {character
                ? tr(`${character}. Berättelsen börjar när du vill.`, `${character}. The story begins when you are ready.`)
                : tr('Berätta vem du är, eller börja direkt och låt karaktären ta form.', 'Tell me who you are, or begin now and let your character take shape.')}
            </p>
          </>
        ) : (
          <>
            {moment.recap && <p className="whitespace-pre-line">{moment.recap}</p>}
            {moment.kind === 'returning' && (
              <p>{moment.openQuestion ?? tr('Vad vill du göra nu?', 'What would you like to do now?')}</p>
            )}
          </>
        )}

        <BookDivider className="py-2" />

        <div className="flex flex-wrap items-center gap-3 font-ui">
          <Button onClick={onBegin} disabled={disabled}>
            {isNew ? tr(...(terms?.begin ?? ['Börja', 'Begin'])) : tr('Fortsätt berättelsen', 'Continue the story')}
          </Button>
          {moment.diarySessionId && (
            <Button variant="ghost" onClick={() => onReadDiary(moment.diarySessionId!)} icon={<BookOpen className="h-4 w-4" strokeWidth={1.5} />}>
              {tr(...(terms?.readDiary ?? ['Läs dagboken', 'Read the diary']))}
            </Button>
          )}
        </div>
        <p className="font-ui text-sm text-stone">
          {tr('Eller skriv själv vad du gör här nedanför.', 'Or write what you do in the field below.')}
        </p>
      </div>
    </div>
  )
}
