import { useEffect, useState } from 'react'
import { TimeIcon } from '@/components/ui/Ornament'
import { TIME_NAMES, useTr } from '@/lib/i18n'
import { supabase } from '@/lib/supabase'
import { useCombatStore } from '@/stores/combatStore'
import { useTimeStore } from '@/stores/timeStore'
import type { Campaign } from '@/types/database'

export function GameStatePanel({ campaign }: { campaign: Campaign }) {
  const tr = useTr()
  const [live, setLive] = useState(campaign)
  const { worldTime, fetchTime } = useTimeStore()
  const { inCombat, round } = useCombatStore()

  useEffect(() => { void fetchTime(campaign.id) }, [campaign.id, fetchTime])

  useEffect(() => {
    let current = true
    void supabase.from('campaigns').select('chaos_factor, current_hp, max_hp').eq('id', campaign.id).single().then(({ data }) => {
      if (current && data) setLive((prev) => ({ ...prev, ...data }))
    })
    const channel = supabase
      .channel(`campaign:${campaign.id}`)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'campaigns', filter: `id=eq.${campaign.id}` }, (payload) => {
        setLive((prev) => ({ ...prev, ...payload.new }))
      })
      .subscribe()
    return () => { current = false; void channel.unsubscribe() }
  }, [campaign.id])

  const { current_hp: hp, max_hp: maxHp } = live
  const chaos = live.chaos_factor ?? 5
  const chaosLabel =
    chaos <= 2 ? tr('lugnt', 'calm') : chaos <= 4 ? tr('stabilt', 'stable') : chaos <= 6 ? tr('oroligt', 'volatile') : chaos <= 8 ? tr('vilt', 'wild') : tr('oberäkneligt', 'unhinged')
  const row = 'flex items-baseline justify-between gap-4 py-2'

  return (
    <dl className="divide-y divide-gold/15 border-y border-gold/15 text-base">
      <div className="py-2">
        <div className="flex items-baseline justify-between gap-4">
          <dt className="text-stone">{tr('Hälsa', 'Hit points')}</dt>
          <dd className="text-parchment">{hp != null && maxHp ? `${hp} / ${maxHp}` : tr('Inte satt än', 'Not set yet')}</dd>
        </div>
        {hp != null && !!maxHp && (
          <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-navy" aria-hidden="true">
            <div className={`h-full ${hp / maxHp > 0.25 ? 'bg-forest-light' : 'bg-blood-light'}`} style={{ width: `${Math.max(0, Math.min(100, (hp / maxHp) * 100))}%` }} />
          </div>
        )}
      </div>
      {inCombat && (
        <div className={row}><dt className="text-stone">{tr('Strid pågår', 'In combat')}</dt><dd className="text-blood-light">{tr('Runda', 'Round')} {round}</dd></div>
      )}
      <div className={row}>
        <dt className="text-stone">{tr('Tid', 'Time')}</dt>
        <dd className="flex items-center gap-2 text-parchment"><TimeIcon time={worldTime.timeOfDay} /> {tr('Dag', 'Day')} {worldTime.day}, {tr(...TIME_NAMES[worldTime.timeOfDay]).toLowerCase()}</dd>
      </div>
      <div className={row}><dt className="text-stone">{tr('Kaosfaktor', 'Chaos factor')}</dt><dd className="text-parchment">{chaos} / 9, {chaosLabel}</dd></div>
      <div className={row}><dt className="text-stone">{tr('Värld', 'Setting')}</dt><dd className="text-right text-parchment">{campaign.setting || tr('Okänd', 'Unknown')}</dd></div>
    </dl>
  )
}
