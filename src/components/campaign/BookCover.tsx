import { Link } from 'react-router-dom'
import { useDateFormat, useTr } from '@/lib/i18n'
import type { CampaignMoment } from '@/pages/DashboardPage'
import { CampaignImage } from './CampaignImage'

export function BookCover({ item: { campaign, moment, unknown } }: { item: CampaignMoment }) {
  const tr = useTr()
  const dates = useDateFormat()
  const played = moment.lastPlayedAt
    ? `${tr('Spelades', 'Played')} ${dates.ago(moment.lastPlayedAt)}`
    : unknown ? null : tr('Inte börjat', 'Not started')

  return (
    <div>
      <Link to={`/campaign/${campaign.id}/play`} className="group block rounded-r-md rounded-l-sm focus-ring" aria-label={`${campaign.name}. ${played ?? ''}`}>
        <span className="relative block aspect-[3/4] overflow-hidden rounded-l-sm rounded-r-md bg-dark-navy shadow-card">
          <CampaignImage campaignId={campaign.id} src={moment.place?.imageUrl ?? null} className="h-full w-full transition-transform duration-500 group-hover:scale-[1.03]" />
          <span className="absolute inset-0 bg-gradient-to-t from-midnight via-midnight/70 via-35% to-transparent" />
          {/* Spine */}
          <span className="absolute inset-y-0 left-0 w-2.5 border-r border-gold/30 bg-midnight/60" />
          <span className="absolute inset-x-0 bottom-0 line-clamp-4 p-4 pl-6 font-display text-xl leading-tight text-parchment [overflow-wrap:anywhere]">{campaign.name}</span>
        </span>
      </Link>
      <p className="mt-2 text-sm text-stone">{played}{campaign.status === 'completed' && ` · ${tr('Avslutad', 'Finished')}`}</p>
      <Link to={`/campaign/${campaign.id}`} className="rounded-sm text-sm text-parchment-dark underline decoration-gold/50 underline-offset-4 hover:text-parchment focus-ring" aria-label={`${tr('Översikt', 'Overview')}: ${campaign.name}`}>
        {tr('Översikt', 'Overview')}
      </Link>
    </div>
  )
}
