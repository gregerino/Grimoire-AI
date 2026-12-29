import { Link } from 'react-router-dom'
import { ArrowLeft, Heart, Loader2, LogOut, Music, Pause, Play, Search, Square, Volume2, VolumeX } from 'lucide-react'
import { TimeIcon } from '@/components/ui/Ornament'
import { TIME_NAMES, useTr } from '@/lib/i18n'
import type { Moment } from '@/lib/moment'
import { placeLabel } from '@/lib/moments'
import { useCombatStore } from '@/stores/combatStore'
import { getWorldTime } from '@/stores/timeStore'
import type { Campaign } from '@/types/database'
import { GameMenu } from './GameMenu'

interface Props {
  /** False when the game shows health in a row of its own. */
  showHealth: boolean
  campaign: Campaign | null
  moment: Moment | null
  canEnd: boolean
  ending: boolean
  onEnd: () => void
  onOpenHealth: () => void
  onOpenAudio: () => void
  onSearch: () => void
  speech: { enabled: boolean; speaking: boolean; paused: boolean; toggle: () => void; pause: () => void; resume: () => void; stop: () => void }
}

const iconButton = 'rounded-md p-2 text-stone transition-colors hover:text-parchment focus-ring'

export function SceneHeader({ showHealth, campaign, moment, canEnd, ending, onEnd, onOpenHealth, onOpenAudio, onSearch, speech }: Props) {
  const tr = useTr()
  const fighter = useCombatStore((s) => s.initiativeOrder.find((c) => c.isPlayer))
  const hp = fighter?.hp ?? (campaign?.current_hp != null && campaign.max_hp ? { current: campaign.current_hp, max: campaign.max_hp } : null)
  const time = moment?.time ? getWorldTime(moment.time.day, moment.time.hour) : null

  return (
    <header className="relative z-20 flex shrink-0 items-center gap-1 border-b border-navy/70 bg-midnight px-2 py-1.5 md:min-h-[3.875rem] md:px-4">
      <Link to="/dashboard" className={iconButton} aria-label={tr('Till startsidan', 'To the start page')}>
        <ArrowLeft className="h-5 w-5" strokeWidth={1.5} aria-hidden="true" />
      </Link>

      <div className="min-w-0 flex-1 px-1 md:ml-1 md:flex md:items-center md:gap-8 md:border-l md:border-navy md:pl-5">
        <p className="truncate font-display text-lg leading-tight text-parchment md:text-2xl md:font-semibold md:uppercase md:tracking-wide" title={moment?.place ? placeLabel(moment.place) : campaign?.name}>
          {moment?.place ? placeLabel(moment.place) : campaign?.name}
        </p>
        {time && (
          <p className="flex items-center gap-1.5 text-sm leading-tight text-stone md:shrink-0 md:gap-3 md:text-lg md:text-parchment-dark">
            <TimeIcon time={time.timeOfDay} className="h-3.5 w-3.5 shrink-0 md:h-6 md:w-6 md:text-gold" />
            <span className="truncate">{tr('Dag', 'Day')} {time.day} · {tr(...TIME_NAMES[time.timeOfDay])}</span>
          </p>
        )}
      </div>

      {showHealth && hp && (
        <button
          onClick={onOpenHealth}
          className={`${iconButton} flex items-center gap-1.5 text-sm tabular-nums ${hp.current <= hp.max / 4 ? 'text-blood-light' : ''}`}
          aria-label={tr(`Hälsa ${hp.current} av ${hp.max}`, `Health ${hp.current} of ${hp.max}`)}
        >
          <Heart className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
          {hp.current}/{hp.max}
        </button>
      )}

      <button onClick={onSearch} className={iconButton} aria-label={tr('Sök i kampanjen', 'Search the campaign')} aria-keyshortcuts="Meta+K Control+K">
        <Search className="h-5 w-5" strokeWidth={1.5} aria-hidden="true" />
      </button>

      {speech.speaking && (
        <>
          <button onClick={speech.paused ? speech.resume : speech.pause} className={iconButton} aria-label={speech.paused ? tr('Fortsätt uppläsning', 'Resume reading') : tr('Pausa uppläsning', 'Pause reading')}>
            {speech.paused ? <Play className="h-4 w-4" aria-hidden="true" /> : <Pause className="h-4 w-4" aria-hidden="true" />}
          </button>
          <button onClick={speech.stop} className={iconButton} aria-label={tr('Stoppa uppläsning', 'Stop reading')}>
            <Square className="h-4 w-4" aria-hidden="true" />
          </button>
        </>
      )}
      <button onClick={speech.toggle} aria-pressed={speech.enabled} className={`${iconButton} ${speech.enabled ? 'text-gold' : ''}`} aria-label={tr('Uppläsning', 'Read aloud')}>
        {speech.enabled ? <Volume2 className="h-5 w-5" strokeWidth={1.5} aria-hidden="true" /> : <VolumeX className="h-5 w-5" strokeWidth={1.5} aria-hidden="true" />}
      </button>

      <button onClick={onOpenAudio} className={iconButton} aria-label={tr('Musik och ljud', 'Music and sound')}>
        <Music className="h-5 w-5" strokeWidth={1.5} aria-hidden="true" />
      </button>

      {campaign && <GameMenu campaignId={campaign.id} className={iconButton} />}

      {(canEnd || ending) && (
        <button onClick={onEnd} disabled={ending} className={`${iconButton} flex items-center gap-2 text-sm disabled:opacity-60`} aria-label={tr('Avsluta sessionen och skriv dagbok', 'End the session and write the diary')}>
          {ending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <LogOut className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />}
          <span className="hidden sm:inline">{ending ? tr('Skriver dagbok', 'Writing diary') : tr('Avsluta', 'End session')}</span>
        </button>
      )}
    </header>
  )
}
