import { NpcList } from '@/components/campaign/NpcList'
import { NpcReviews } from '@/components/campaign/NpcReviews'
import { PlaceList } from '@/components/world/PlaceList'
import { ReputationPanel } from '@/components/world/ReputationPanel'
import { useJournal } from '@/hooks/useJournal'
import { useSections } from '@/hooks/useSections'
import { useTr } from '@/lib/i18n'
import { resolveMerged } from '@/lib/npc-match'
import { peopleAt } from '@/lib/people'
import type { NpcInteractionLog, WorldLocation } from '@/types/database'
import type { Part } from './JournalHome'
import { Fold, PersonRow, PlaceRow } from './parts'

export interface Recent { kind: 'person' | 'place'; id: string }

interface Props {
  section?: string
  part: Part
  /** Also those the player has not discovered. Only shown when asked for by the filter. */
  allPlaces: WorldLocation[]
  logs: NpcInteractionLog[]
  recent: Recent[]
  newSince: string | null
  onPlacesChanged: () => void
}

const RECENT = 4

/** The world: where the player is and with whom, then everything else they know. */
export function WorldHome({ section, part, allPlaces, logs, recent, newSince, onPlacesChanged }: Props) {
  const tr = useTr()
  const { campaignId, campaign, npcs, places, npcTable, nav, loading } = useJournal()
  const { box, of } = useSections('world', section)
  const place = places.find((p) => p.id === campaign?.current_location_id) ?? null
  const people = place ? peopleAt(place, npcs).filter((n) => n.is_alive !== false) : []
  const openPerson = (id: string) => nav.openTarget('npc', id)
  const openPlace = (id: string) => nav.openTarget('location', id)
  const before = recent.flatMap((r) => {
    if (r.kind === 'place') { const p = places.find((x) => x.id === r.id); return p && p.id !== place?.id ? [{ id: p.id, row: <PlaceRow place={p} onOpen={() => openPlace(p.id)} /> }] : [] }
    const found = npcs.find((x) => x.id === r.id)
    const n = found && resolveMerged(found, npcs)
    return n && !people.some((x) => x.id === n.id) ? [{ id: n.id, row: <PersonRow npc={n} onOpen={() => openPerson(n.id)} /> }] : []
  }).slice(0, RECENT)
  const groups = part('world')

  return (
    <div ref={box} className="space-y-8">
      <section aria-label={tr('Här nu', 'Here now')}>
        <h3 className="side-heading">{tr('Här nu', 'Here now')}</h3>
        {place ? (
          <ul className="mt-1 divide-y divide-navy">
            <li><PlaceRow place={place} here onOpen={() => openPlace(place.id)} /></li>
            {people.map((n) => <li key={n.id}><PersonRow npc={n} onOpen={() => openPerson(n.id)} /></li>)}
          </ul>
        ) : !loading && <p className="mt-1 text-lg text-stone">{tr('Berättelsen har ingen bestämd plats just nu.', 'The story has no set place right now.')}</p>}
        {place && people.length === 0 && <p className="mt-1 text-base text-stone">{tr('Du vet inte om att någon annan är här.', 'You know of nobody else here.')}</p>}
      </section>

      <NpcReviews campaignId={campaignId} npcs={npcTable.rows} onChanged={() => void npcTable.refetch()} />

      {before.length > 0 && (
        <section aria-label={tr('Senast öppnade', 'Recently opened')}>
          <h3 className="side-heading">{tr('Senast öppnade', 'Recently opened')}</h3>
          <ul className="mt-1 divide-y divide-navy">{before.map(({ id, row }) => <li key={id}>{row}</li>)}</ul>
        </section>
      )}

      <div>
        <div data-section="people"><Fold title={tr('Personer', 'People')} count={npcs.filter((n) => !n.merged_into).length} {...of('people')}><NpcList campaignId={campaignId} logs={logs} onOpen={openPerson} /></Fold></div>
        <div data-section="places"><Fold title={tr('Platser', 'Places')} count={places.length} {...of('places')}><PlaceList campaignId={campaignId} places={allPlaces} hereId={place?.id ?? null} newSince={newSince} onOpen={openPlace} onChanged={onPlacesChanged} /></Fold></div>
        <div data-section="groups" className="border-b border-navy"><Fold title={tr('Grupper', 'Factions')} {...of('groups')}>{groups ?? <ReputationPanel campaignId={campaignId} />}</Fold></div>
      </div>
    </div>
  )
}
