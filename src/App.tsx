import { lazy, Suspense, useEffect } from 'react'
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { Sentry } from '@/lib/sentry'
import { useAuth } from '@/hooks/useAuth'
import { useLanguageStore, useTr } from '@/lib/i18n'
import { ProtectedRoute } from '@/components/auth/ProtectedRoute'
import { AppLayout } from '@/components/layout/AppLayout'
import { LoginPage } from '@/pages/LoginPage'
import { LandingPage } from '@/pages/LandingPage'
import { CookieBanner } from '@/components/layout/CookieBanner'

const DashboardPage = lazy(() => import('@/pages/DashboardPage').then(m => ({ default: m.DashboardPage })))
const CampaignPage = lazy(() => import('@/pages/CampaignPage').then(m => ({ default: m.CampaignPage })))
const PlayPage = lazy(() => import('@/pages/PlayPage').then(m => ({ default: m.PlayPage })))
const RulebooksPage = lazy(() => import('@/pages/RulebooksPage').then(m => ({ default: m.RulebooksPage })))
const AiSettingsPage = lazy(() => import('@/pages/AiSettingsPage').then(m => ({ default: m.AiSettingsPage })))
const PrivacyPage = lazy(() => import('@/pages/PrivacyPage').then(m => ({ default: m.PrivacyPage })))
const ResetPasswordPage = lazy(() => import('@/pages/ResetPasswordPage').then(m => ({ default: m.ResetPasswordPage })))

function PageLoader() {
  const tr = useTr()
  return (
    <div className="flex h-64 items-center justify-center" role="status" aria-label={tr('Laddar', 'Loading')}>
      <div className="h-8 w-8 animate-spin rounded-full border-2 border-gold border-t-transparent" />
    </div>
  )
}

function ErrorFallback() {
  const tr = useTr()
  return (
    <div className="flex items-center justify-center min-h-screen bg-midnight text-parchment">
      <div className="text-center space-y-4 max-w-md px-6">
        <h1 className="text-2xl font-display font-bold text-blood-light">{tr('Något gick fel', 'Something went wrong')}</h1>
        <p className="text-stone font-body">{tr('Ladda om sidan för att fortsätta. Berättelsen är sparad.', 'Reload the page to continue. The story is saved.')}</p>
        <button
          onClick={() => window.location.reload()}
          className="px-4 py-2 bg-gold text-dark-navy font-ui font-semibold rounded-lg hover:bg-gold-light transition-colors active:scale-[0.97]"
        >
          {tr('Ladda om', 'Reload')}
        </button>
      </div>
    </div>
  )
}

export default function App() {
  useAuth()
  const language = useLanguageStore((s) => s.language)
  useEffect(() => { document.documentElement.lang = language }, [language])

  return (
    <Sentry.ErrorBoundary fallback={<ErrorFallback />}>
      <BrowserRouter>
        <Suspense fallback={<PageLoader />}>
          <Routes>
            <Route path="/" element={<LandingPage />} />
            <Route path="/login" element={<LoginPage />} />
            <Route path="/reset-password" element={<ResetPasswordPage />} />
            <Route path="/privacy" element={<PrivacyPage />} />
            <Route
              element={
                <ProtectedRoute>
                  <AppLayout />
                </ProtectedRoute>
              }
            >
              <Route path="/dashboard" element={<DashboardPage />} />
              <Route path="/campaign/:id" element={<CampaignPage />} />
              <Route path="/campaign/:id/play" element={<PlayPage />} />
              <Route path="/rulebooks" element={<RulebooksPage />} />
              <Route path="/settings/ai" element={<AiSettingsPage />} />
            </Route>
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
        <CookieBanner />
      </BrowserRouter>
    </Sentry.ErrorBoundary>
  )
}
