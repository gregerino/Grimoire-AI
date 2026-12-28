import { Link } from 'react-router-dom'
import { gameOrNull } from '@/games/registry'
import { characterLine, useDateFormat, useTr } from '@/lib/i18n'
import { knownSituation } from '@/lib/moment'
import { closingExcerpt } from '@/lib/narrative'
import { themeOf } from '@/lib/theme'
import type { CampaignMoment } from '@/pages/DashboardPage'
import { CampaignImage } from './CampaignImage'

export function BookCover({ item: { campaign, moment, unknown } }: { item: CampaignMoment }) {
  const tr = useTr()
  const dates = useDateFormat()
  const game = gameOrNull(campaign)
  const played = moment.lastPlayedAt
    ? `${tr('Spelades', 'Played')} ${dates.ago(moment.lastPlayedAt)}`
    : unknown ? null : tr('Inte börjat', 'Not started')
  const character = characterLine(campaign, tr)
  const stopped = moment.openQuestion ?? knownSituation(moment) ?? closingExcerpt(moment.recap, 1, 110)
  const cover = (
    <span className={`relative block aspect-[3/4] overflow-hidden bg-dark-navy shadow-card ${game?.id === 'dnd' ? 'rounded-l-sm rounded-r-md' : 'rounded-sm'}`}>
      <CampaignImage campaign={campaign} src={moment.place?.imageUrl ?? null} sizes="(min-width: 64rem) 13rem, 45vw" className="h-full w-full transition-transform duration-500 group-hover:scale-[1.03]" />
      <span className="absolute inset-0 bg-gradient-to-t from-midnight via-midnight/70 via-35% to-transparent" />
      {game?.id === 'dnd' && <span className="absolute inset-y-0 left-0 w-2.5 border-r border-gold/30 bg-midnight/60" />}
      {game && game.id !== 'dnd' && <span className="absolute inset-x-0 bottom-0 h-1 bg-gold" />}
      <span className="absolute inset-x-0 bottom-0 p-4 pl-6">
        <span className="block text-sm text-gold">{game?.shortName ?? tr('Okänt spel', 'Unknown game')}</span>
        <span className="line-clamp-4 font-display text-xl leading-tight text-parchment [overflow-wrap:anywhere]">{campaign.name}</span>
      </span>
    </span>
  )

  return (
    <div data-theme={themeOf(campaign)} className="rounded-md">
      {game ? (
        <Link to={`/campaign/${campaign.id}/play`} className="group block rounded-md focus-ring" aria-label={[campaign.name, game.name, played].filter(Boolean).join('. ')}>{cover}</Link>
      ) : cover}
      {character && <p className="mt-2 text-sm text-parchment-dark">{character}</p>}
      {game
        ? stopped && <p className="mt-0.5 line-clamp-2 text-sm text-stone">{stopped}</p>
        : <p className="mt-0.5 text-sm text-stone">{tr('Kampanjen hör till ett spel som inte finns i den här versionen av Grimoire. Inget har ändrats.', 'This campaign belongs to a game that is not in this version of Grimoire. Nothing has changed.')}</p>}
      <p className="mt-0.5 text-sm text-stone">{played}{campaign.status === 'completed' && ` · ${tr('Avslutad', 'Finished')}`}</p>
      {game && (
        <Link to={`/campaign/${campaign.id}`} className="rounded-sm text-sm text-parchment-dark underline decoration-gold/50 underline-offset-4 hover:text-parchment focus-ring" aria-label={`${tr('Översikt', 'Overview')}: ${campaign.name}`}>
          {tr('Översikt', 'Overview')}
        </Link>
      )}
    </div>
  )
}
