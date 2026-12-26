import { useEffect } from 'react'
import { Flag } from 'lucide-react'
import { useReputationStore } from '@/stores/reputationStore'
import { useRealtimeTable } from '@/hooks/useRealtimeTable'
import { getReputationTier, getReputationColor } from '@/lib/reputation'
import type { Faction, FactionReputation } from '@/types/database'
import { useTr } from '@/lib/i18n'
import { reputationLabel } from '@/lib/labels'

interface Props {
  campaignId: string
}

export function ReputationPanel({ campaignId }: Props) {
  const tr = useTr()
  const { factions, reputations, setFactions, setReputations } = useReputationStore()
  const { rows: factionRows, loading: fLoading } = useRealtimeTable<Faction>({ table: 'factions', campaignId })
  const { rows: repRows, loading: rLoading } = useRealtimeTable<FactionReputation>({ table: 'faction_reputation', campaignId })

  useEffect(() => {
    setFactions(factionRows)
  }, [factionRows, setFactions])

  useEffect(() => {
    setReputations(repRows)
  }, [repRows, setReputations])

  if (fLoading || rLoading) {
    return <div className="p-4 text-stone text-sm">{tr('Laddar grupper', 'Loading factions')}</div>
  }

  if (factions.length === 0) {
    return (
      <div className="p-4 text-center text-stone">
        <Flag className="w-8 h-8 mx-auto mb-2 opacity-40" />
        <p className="text-sm">{tr('Du har inte stött på någon grupp än.', 'You have not come across any factions yet.')}</p>
        <p className="text-xs mt-1 opacity-60">{tr('De visas här när du lär känna världen.', 'They appear here as you explore the world.')}</p>
      </div>
    )
  }

  return (
    <div className="p-3 space-y-3">
      <h3 className="text-sm font-semibold text-parchment uppercase tracking-wide flex items-center gap-2">
        <Flag className="w-4 h-4" />
        {tr('Ditt rykte', 'Your reputation')}
      </h3>
      {factions.map((faction) => {
        const rep = reputations.find((r) => r.faction_id === faction.id)
        const score = rep?.score ?? 50
        const tier = getReputationTier(score)
        const color = getReputationColor(tier)
        const label = reputationLabel(tier, tr)

        return (
          <div key={faction.id} className="border-t border-gold/15 pt-3">
            <div className="flex items-center justify-between mb-1">
              <span className="text-sm font-medium text-parchment">{faction.name}</span>
              <span className={`text-xs font-semibold ${color}`}>{label}</span>
            </div>
            {faction.description && (
              <p className="text-xs text-stone mb-2">{faction.description}</p>
            )}
            {faction.alignment && (
              <p className="text-xs text-stone mb-2 italic">{faction.alignment}</p>
            )}
            <div className="relative h-2 bg-navy rounded-full overflow-hidden">
              <div
                className="absolute inset-y-0 left-0 rounded-full transition-all duration-500"
                style={{
                  width: `${score}%`,
                  backgroundColor: score <= 25 ? 'var(--color-blood-light)' : score <= 50 ? 'var(--color-stone)' : 'var(--color-forest-light)',
                }}
              />
            </div>
            <div className="flex justify-between mt-1">
              <span className="text-xs text-stone">0</span>
              <span className="text-xs text-stone">{score}/100</span>
              <span className="text-xs text-stone">100</span>
            </div>
          </div>
        )
      })}
    </div>
  )
}
