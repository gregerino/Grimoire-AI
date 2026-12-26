import { useEffect, useState } from 'react'
import { Link, useMatch } from 'react-router-dom'
import { Cookie } from 'lucide-react'
import { getConsent, setConsent, OPEN_CONSENT_EVENT } from '@/lib/consent'
import { useTr } from '@/lib/i18n'

export function CookieBanner() {
  const tr = useTr()
  // In the play view the text field is at the bottom and must stay reachable.
  const playing = useMatch('/campaign/:id/play')
  const [open, setOpen] = useState(() => getConsent() === null)
  const [showDetails, setShowDetails] = useState(false)
  const [diagnostics, setDiagnostics] = useState(() => getConsent()?.diagnostics ?? false)

  useEffect(() => {
    const reopen = () => {
      setDiagnostics(getConsent()?.diagnostics ?? false)
      setShowDetails(true)
      setOpen(true)
    }
    window.addEventListener(OPEN_CONSENT_EVENT, reopen)
    return () => window.removeEventListener(OPEN_CONSENT_EVENT, reopen)
  }, [])

  if (!open) return null

  const decide = (value: boolean) => {
    setConsent({ diagnostics: value })
    setOpen(false)
  }

  return (
    <div
      role="dialog"
      aria-live="polite"
      aria-labelledby="cookie-banner-title"
      className={`fixed inset-x-0 z-50 p-4 sm:p-6 ${playing ? 'top-0 max-h-[60dvh] overflow-y-auto' : 'bottom-0'}`}
    >
      <div className="mx-auto max-w-2xl rounded-xl border border-gold/20 bg-dark-navy/95 p-5 shadow-2xl backdrop-blur-sm">
        <div className="flex items-start gap-3">
          <Cookie className="mt-0.5 h-5 w-5 shrink-0 text-gold" aria-hidden="true" />
          <div className="space-y-3">
            <h2 id="cookie-banner-title" className="font-display text-base font-semibold text-parchment">
              {tr('Din integritet', 'Your privacy')}
            </h2>
            <p className="font-ui text-sm text-stone">
              {tr('Grimoire använder lagring i webbläsaren som är nödvändig för att hålla dig inloggad och minnas dina inställningar. Med ditt samtycke skickar vi också anonymiserade felrapporter och prestandadata till Sentry så att vi kan rätta fel. Läs mer i vår', 'Grimoire uses browser storage that is strictly necessary to keep you signed in and remember your settings. With your permission we also send anonymised error reports and performance data to Sentry so we can fix bugs. Read more in our')}{' '}
              <Link to="/privacy" className="text-gold underline hover:text-gold-light">
                {tr('integritetspolicy', 'privacy policy')}
              </Link>
              .
            </p>

            {showDetails && (
              <div className="space-y-2 rounded-lg border border-navy p-3">
                <label className="flex items-start gap-3 opacity-70">
                  <input type="checkbox" checked disabled className="mt-1 accent-gold" />
                  <span className="font-ui text-sm text-stone">
                    <strong className="text-parchment">{tr('Nödvändigt', 'Strictly necessary')}</strong> {tr('– inloggning och inställningar. Alltid på.', '– sign-in session and preferences. Always on.')}
                  </span>
                </label>
                <label className="flex cursor-pointer items-start gap-3">
                  <input
                    type="checkbox"
                    checked={diagnostics}
                    onChange={(e) => setDiagnostics(e.target.checked)}
                    className="mt-1 accent-gold"
                  />
                  <span className="font-ui text-sm text-stone">
                    <strong className="text-parchment">{tr('Diagnostik', 'Diagnostics')}</strong> {tr('– felrapporter, prestandamätning och maskerade sessionsinspelningar (Sentry).', '– error reports, performance traces and masked session replays (Sentry).')}
                  </span>
                </label>
              </div>
            )}

            <div className="flex flex-wrap gap-2 pt-1">
              <button
                onClick={() => decide(false)}
                className="rounded-lg border border-gold/40 px-4 py-2 font-ui text-sm font-semibold text-parchment transition-colors hover:bg-navy focus-ring"
              >
                {tr('Endast nödvändiga', 'Only necessary')}
              </button>
              <button
                onClick={() => decide(true)}
                className="rounded-lg border border-gold/40 px-4 py-2 font-ui text-sm font-semibold text-parchment transition-colors hover:bg-navy focus-ring"
              >
                {tr('Godkänn alla', 'Accept all')}
              </button>
              {showDetails ? (
                <button
                  onClick={() => decide(diagnostics)}
                  className="rounded-lg bg-gold px-4 py-2 font-ui text-sm font-semibold text-dark-navy transition-colors hover:bg-gold-light focus-ring"
                >
                  {tr('Spara val', 'Save choices')}
                </button>
              ) : (
                <button
                  onClick={() => setShowDetails(true)}
                  className="px-2 py-2 font-ui text-sm text-mist underline hover:text-parchment focus-ring"
                >
                  {tr('Anpassa', 'Customise')}
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
