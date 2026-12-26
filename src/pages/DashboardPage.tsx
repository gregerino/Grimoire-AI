import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { BookOpen, Plus } from 'lucide-react'
import { BookCover } from '@/components/campaign/BookCover'
import { LatestCampaign } from '@/components/campaign/LatestCampaign'
import { OnboardingWizard } from '@/components/onboarding/OnboardingWizard'
import { Button } from '@/components/ui/Button'
import { BookDivider } from '@/components/ui/Ornament'
import { Skeleton } from '@/components/ui/Skeleton'
import { useTr } from '@/lib/i18n'
import { byLastPlayed, resolveMoment, type Moment } from '@/lib/moment'
import { loadMoment } from '@/lib/moments'
import { useCampaignStore } from '@/stores/campaignStore'
import type { Campaign } from '@/types/database'

export interface CampaignMoment {
  campaign: Campaign
  moment: Moment
  /** The history could not be read, so nothing is claimed about it. */
  unknown: boolean
}

const describe = async (campaign: Campaign): Promise<CampaignMoment> => {
  try {
    return { campaign, moment: (await loadMoment(campaign)).moment, unknown: false }
  } catch {
    return { campaign, moment: resolveMoment({ campaign, sessions: [], latestMessages: [] }), unknown: true }
  }
}

export function DashboardPage() {
  const tr = useTr()
  const navigate = useNavigate()
  const { campaigns, error, fetchCampaigns } = useCampaignStore()
  const [items, setItems] = useState<CampaignMoment[] | null>(null)
  const [creating, setCreating] = useState(false)
  const [fetched, setFetched] = useState(false)

  useEffect(() => {
    void fetchCampaigns().then(() => setFetched(true))
  }, [fetchCampaigns])

  useEffect(() => {
    if (!fetched) return
    let current = true
    void Promise.all(campaigns.map(describe)).then((list) => {
      if (current) setItems(list.sort(byLastPlayed))
    })
    return () => { current = false }
  }, [campaigns, fetched])

  const create = (
    <Button variant="outline" onClick={() => setCreating(true)} icon={<Plus className="h-4 w-4" aria-hidden="true" />}>
      {tr('Skapa kampanj', 'Create campaign')}
    </Button>
  )

  return (
    <div className="pb-16">
      {error ? (
        <div role="alert" className="mx-auto max-w-6xl space-y-4 px-5 py-16">
          <h1 className="font-display text-3xl text-parchment">{tr('Dina kampanjer kunde inte hämtas', 'Your campaigns could not be loaded')}</h1>
          <p className="text-stone">{tr('De finns kvar. Kontrollera anslutningen och försök igen.', 'They are still there. Check your connection and try again.')}</p>
          <Button onClick={() => void fetchCampaigns()}>{tr('Försök igen', 'Try again')}</Button>
        </div>
      ) : !items ? (
        <div className="mx-auto max-w-6xl space-y-4 px-5 py-16" role="status" aria-label={tr('Laddar', 'Loading')}>
          <Skeleton className="h-10 w-2/3" />
          <Skeleton className="h-5 w-1/3" />
          <Skeleton className="h-24 w-full max-w-xl" />
        </div>
      ) : items.length === 0 ? (
        <section className="mx-auto max-w-2xl px-5 py-20 text-center md:py-28">
          <BookOpen className="mx-auto h-12 w-12 text-gold" strokeWidth={1} aria-hidden="true" />
          <h1 className="mt-6 font-display text-4xl leading-tight text-parchment">{tr('Din första bok är tom', 'Your first book is empty')}</h1>
          <p className="mx-auto mt-3 max-w-md font-body text-xl text-parchment-dark">
            {tr('Välj en värld och en karaktär, så börjar berättelsen.', 'Choose a world and a character, and the story begins.')}
          </p>
          <Button size="lg" className="mt-8" onClick={() => setCreating(true)}>{tr('Skapa din första kampanj', 'Create your first campaign')}</Button>
        </section>
      ) : (
        <>
          <LatestCampaign item={items[0]} />
          <section className="mx-auto max-w-6xl px-5 pt-10" aria-labelledby="other-campaigns">
            <BookDivider className="mb-8" />
            <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
              <h2 id="other-campaigns" className="font-display text-2xl text-parchment">
                {items.length > 1 ? tr('Fler böcker', 'More books') : tr('Börja en ny bok', 'Start a new book')}
              </h2>
              {create}
            </div>
            {items.length > 1 && (
              <ul className="grid grid-cols-2 gap-x-5 gap-y-8 sm:grid-cols-3 lg:grid-cols-5">
                {items.slice(1).map((item) => <li key={item.campaign.id}><BookCover item={item} /></li>)}
              </ul>
            )}
          </section>
        </>
      )}

      <p className="mx-auto max-w-6xl px-5 pt-12 text-sm text-stone">
        <Link to="/rulebooks" className="rounded-sm underline underline-offset-4 hover:text-parchment focus-ring">{tr('Dina regelböcker', 'Your rulebooks')}</Link>
      </p>

      {creating && (
        <OnboardingWizard
          onComplete={(id) => { setCreating(false); navigate(`/campaign/${id}`) }}
          onClose={() => setCreating(false)}
        />
      )}
    </div>
  )
}
