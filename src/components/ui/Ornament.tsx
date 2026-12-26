import { CloudSun, Moon, MoonStar, Sun, Sunrise, Sunset, type LucideIcon } from 'lucide-react'
import type { TimeOfDay } from '@/types/database'

/** A thin line with an open book: the app's divider between chapters. */
export function BookDivider({ className = '' }: { className?: string }) {
  return (
    <div className={`flex items-center gap-3 text-gold ${className}`} aria-hidden="true">
      <span className="h-px flex-1 bg-gold/20" />
      <svg width="18" height="12" viewBox="0 0 18 12" fill="none" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M9 2.6C7.3 1.2 4.6.9 1 1.2v8.6c3.6-.3 6.3 0 8 1.4 1.7-1.4 4.4-1.7 8-1.4V1.2C13.4.9 10.7 1.2 9 2.6Zm0 0v8.6" />
      </svg>
      <span className="h-px flex-1 bg-gold/20" />
    </div>
  )
}

const TIME_ICON: Record<TimeOfDay, LucideIcon> = {
  dawn: Sunrise, morning: Sun, midday: Sun, afternoon: CloudSun, dusk: Sunset, evening: Moon, night: MoonStar, midnight: MoonStar,
}

export function TimeIcon({ time, className = 'h-4 w-4' }: { time: TimeOfDay; className?: string }) {
  const Icon = TIME_ICON[time]
  return <Icon className={className} strokeWidth={1.5} aria-hidden="true" />
}
