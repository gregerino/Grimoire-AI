import { Link, Outlet, useMatch } from 'react-router-dom'
import { BookOpen, LogOut, Settings, Shield } from 'lucide-react'
import logo from '@/assets/logo.png'
import { Avatar } from '@/components/ui/Avatar'
import { LanguageSelect } from '@/components/ui/LanguageSelect'
import { useTr } from '@/lib/i18n'
import { useLeaveTheme } from '@/lib/theme'
import { useAuthStore } from '@/stores/authStore'

const iconLink = 'flex items-center gap-1.5 rounded-md p-2 text-sm text-stone transition-colors hover:text-parchment focus-ring'

export function AppLayout() {
  const tr = useTr()
  const { user, signOut } = useAuthStore()
  useLeaveTheme()
  // The play view has its own header and fills the screen.
  const playing = useMatch('/campaign/:id/play')
  if (playing) return <div className="bg-midnight"><Outlet /></div>

  const name = user?.user_metadata?.full_name || user?.email || ''
  return (
    <div className="flex min-h-screen flex-col bg-midnight">
      <header className="border-b border-navy/70">
        <nav className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-2 px-3 sm:px-5" aria-label={tr('Huvudmeny', 'Main menu')}>
          <Link to="/dashboard" className="flex items-center gap-2 rounded-md text-gold hover:text-gold-light focus-ring">
            <img src={logo} alt="" className="h-8 w-8" />
            <span className="font-wordmark text-lg font-bold tracking-wide">Grimoire</span>
          </Link>
          <div className="flex min-w-0 items-center gap-1">
            <Link to="/rulebooks" className={iconLink} aria-label={tr('Regelböcker', 'Rulebooks')}>
              <BookOpen className="h-5 w-5" strokeWidth={1.5} aria-hidden="true" />
              <span className="hidden md:inline">{tr('Regelböcker', 'Rulebooks')}</span>
            </Link>
            <Link to="/settings/ai" className={iconLink} aria-label={tr('Inställningar', 'Settings')}>
              <Settings className="h-5 w-5" strokeWidth={1.5} aria-hidden="true" />
            </Link>
            <Link to="/privacy" className={`${iconLink} hidden sm:block`} aria-label={tr('Integritet och cookies', 'Privacy and cookies')}>
              <Shield className="h-5 w-5" strokeWidth={1.5} aria-hidden="true" />
            </Link>
            <LanguageSelect className="mx-1" />
            <span className="hidden sm:block"><Avatar src={user?.user_metadata?.avatar_url} fallback={name} size="sm" /></span>
            <span className="hidden max-w-[12rem] truncate text-sm text-stone lg:inline">{name}</span>
            <button onClick={signOut} className={iconLink} aria-label={tr('Logga ut', 'Sign out')}>
              <LogOut className="h-5 w-5" strokeWidth={1.5} aria-hidden="true" />
            </button>
          </div>
        </nav>
      </header>
      <main className="flex-1"><Outlet /></main>
    </div>
  )
}
