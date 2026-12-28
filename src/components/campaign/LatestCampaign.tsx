import { Link } from 'react-router-dom'
import { TimeIcon } from '@/components/ui/Ornament'
import { gameOrNull } from '@/games/registry'
import { characterLine, TIME_NAMES, useDateFormat, useTr } from '@/lib/i18n'
import { placeLabel } from '@/lib/moments'
import { themeOf } from '@/lib/theme'
import type { CampaignMoment } from '@/pages/DashboardPage'
import { getWorldTime } from '@/stores/timeStore'
import { CampaignImage } from './CampaignImage'

/** The campaign that was played last, and the shortest way back into it. */
export function LatestCampaign({ item: { campaign, moment, unknown } }: { item: CampaignMoment }) {
  const tr = useTr()
  const dates = useDateFormat()
  const game = gameOrNull(campaign)
  const isNew = moment.kind === 'new' && !unknown
  const character = characterLine(campaign, tr)
  const time = moment.time ? getWorldTime(moment.time.day, moment.time.hour) : null
  const text = (moment.written || !moment.aim ? moment.recap : `${tr('Pågår', 'Under way')}: ${moment.aim}`) ?? (isNew ? campaign.description : null)

  return (
    <section data-theme={themeOf(campaign)} aria-labelledby="latest-campaign" className="relative flex flex-col overflow-hidden bg-midnight md:min-h-[66vh] md:justify-center">
      <CampaignImage
        campaign={campaign}
        sizes="(min-width: 48rem) 62vw, 100vw"
        src={moment.place?.imageUrl ?? null}
        className="h-44 w-full [mask-image:linear-gradient(to_bottom,black_50%,transparent)] md:absolute md:inset-y-0 md:right-0 md:h-full md:w-[62%] md:[mask-image:linear-gradient(to_right,transparent_8%,black_65%)]"
      />
      <div className="relative mx-auto w-full max-w-6xl px-5 py-6 md:py-14">
        <div className="max-w-xl">
          <p className="text-base text-gold">{[game?.name, moment.place && placeLabel(moment.place)].filter(Boolean).join(' · ')}</p>
          <h1 id="latest-campaign" className="mt-1 font-display text-4xl leading-tight text-parchment [overflow-wrap:anywhere] lg:text-5xl">{campaign.name}</h1>
          {character && <p className="mt-2 text-base text-parchment-dark">{character}</p>}
          {(time || moment.lastPlayedAt) && (
            <p className="mt-1 flex flex-wrap items-center gap-x-2 text-base text-stone">
              {time && <><TimeIcon time={time.timeOfDay} /> {tr('Dag', 'Day')} {time.day}, {tr(...TIME_NAMES[time.timeOfDay]).toLowerCase()}</>}
              {time && moment.lastPlayedAt && <span aria-hidden="true">·</span>}
              {moment.lastPlayedAt && <span>{tr('Spelades', 'Played')} {dates.ago(moment.lastPlayedAt)}</span>}
            </p>
          )}
          {text && <p className="mt-5 line-clamp-6 font-body text-xl leading-normal text-parchment">{text}</p>}
          {moment.openQuestion && <p className="mt-3 font-body text-xl leading-normal text-parchment">{moment.openQuestion}</p>}
          {unknown && <p role="alert" className="mt-5 text-parchment-dark">{tr('Historiken kunde inte hämtas just nu.', 'The history could not be loaded right now.')}</p>}

          <div className="mt-7 flex flex-wrap items-center gap-x-6 gap-y-3">
            <Link to={`/campaign/${campaign.id}/play`} className="inline-flex min-h-12 items-center rounded-lg bg-gold px-7 text-lg font-semibold text-dark-navy transition-colors hover:bg-gold-light focus-ring">
              {isNew ? tr(...(game?.terms.begin ?? ['Börja', 'Begin'])) : tr(...(game?.terms.resume ?? ['Fortsätt', 'Continue']))}
            </Link>
            {moment.diarySessionId && (
              <Link to={`/campaign/${campaign.id}/play?chapter=${moment.diarySessionId}`} className="rounded-sm text-lg text-parchment underline decoration-gold underline-offset-4 hover:text-gold focus-ring">
                {tr(...(game?.terms.readDiary ?? ['Läs dagboken', 'Read the diary']))}
              </Link>
            )}
            <Link to={`/campaign/${campaign.id}`} className="rounded-sm text-base text-parchment-dark underline decoration-gold/50 underline-offset-4 hover:text-parchment focus-ring">
              {tr('Kampanjöversikt', 'Campaign overview')}
            </Link>
          </div>
        </div>
      </div>
    </section>
  )
}
