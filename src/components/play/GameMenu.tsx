import { useEffect, useRef, useState } from 'react'
import { ArrowLeftRight } from 'lucide-react'
import { Link } from 'react-router-dom'
import { GAMES, gameOrNull } from '@/games/registry'
import { useTr } from '@/lib/i18n'
import { useCampaignStore } from '@/stores/campaignStore'

/** Goes to another campaign. Drafts and waiting rolls stay with this one. */
export function GameMenu({ campaignId, className }: { campaignId: string; className: string }) {
  const tr = useTr()
  const [open, setOpen] = useState(false)
  const { campaigns, fetchCampaigns } = useCampaignStore()
  const box = useRef<HTMLDivElement>(null)
  const button = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!open) return
    if (useCampaignStore.getState().campaigns.length === 0) void fetchCampaigns()
    const outside = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false) }
    document.addEventListener('pointerdown', outside)
    return () => document.removeEventListener('pointerdown', outside)
  }, [open, fetchCampaigns])

  const item = 'block rounded-md px-3 py-2.5 text-base text-parchment hover:bg-gold/10 focus-ring'
  return (
    <div ref={box} className="relative" onKeyDown={(e) => { if (e.key === 'Escape' && open) { setOpen(false); button.current?.focus() } }}>
      <button ref={button} onClick={() => setOpen(!open)} aria-expanded={open} aria-label={tr('Byt spel', 'Switch game')} className={`${className} flex items-center gap-2 text-sm`}>
        <ArrowLeftRight className="h-5 w-5" strokeWidth={1.5} aria-hidden="true" />
        <span className="hidden lg:inline">{tr('Byt spel', 'Switch game')}</span>
      </button>
      {open && (
        <nav aria-label={tr('Byt spel', 'Switch game')} className="absolute right-0 top-full z-50 mt-1 max-h-[70dvh] w-72 max-w-[calc(100vw-1rem)] overflow-y-auto rounded-lg border border-navy bg-dark-navy p-2 shadow-card">
          {GAMES.map((game) => {
            const own = campaigns.filter((c) => c.id !== campaignId && gameOrNull(c)?.id === game.id).slice(0, 4)
            return (
              <div key={game.id} data-theme={game.theme} className="border-b border-navy py-2 last:border-b-0">
                <Link to={`/dashboard?game=${game.id}`} className={`${item} font-display text-lg text-gold`}>{game.name}</Link>
                {own.map((c) => <Link key={c.id} to={`/campaign/${c.id}/play`} className={`${item} truncate`}>{c.name}</Link>)}
              </div>
            )
          })}
          <Link to="/dashboard?game=all" className={item}>{tr('Alla kampanjer', 'All campaigns')}</Link>
        </nav>
      )}
    </div>
  )
}
