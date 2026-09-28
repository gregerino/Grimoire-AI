import * as Sentry from '@sentry/react'
import { hasConsent, subscribeConsent } from './consent'

let initialized = false

function startSentry() {
  const dsn = import.meta.env.VITE_SENTRY_DSN
  if (!dsn || initialized) return
  initialized = true

  Sentry.init({
    dsn,
    environment: import.meta.env.MODE,
    release: import.meta.env.VITE_APP_VERSION || '0.1.0',
    sendDefaultPii: false,
    integrations: [
      Sentry.browserTracingIntegration(),
      // Mask everything: narration, character names and notes are user content.
      Sentry.replayIntegration({ maskAllText: true, maskAllInputs: true, blockAllMedia: true }),
    ],
    tracesSampleRate: import.meta.env.PROD ? 0.2 : 1.0,
    replaysSessionSampleRate: 0.1,
    replaysOnErrorSampleRate: 1.0,
    beforeSend(event) {
      if (import.meta.env.DEV) {
        console.warn('[Sentry]', event.exception?.values?.[0]?.value)
        return null
      }
      return event
    },
  })
}

// Sentry (error reports, performance traces, session replay) only runs after the
// user opts in to diagnostics. Withdrawing consent stops it immediately.
export function initSentry() {
  if (hasConsent('diagnostics')) startSentry()

  subscribeConsent((state) => {
    if (state?.diagnostics) {
      startSentry()
    } else if (initialized) {
      initialized = false
      void Sentry.close()
    }
  })
}

// Only the opaque user id — no email — is sent to Sentry.
export function setSentryUser(userId: string) {
  Sentry.setUser({ id: userId })
}

export function clearSentryUser() {
  Sentry.setUser(null)
}

export function setSentryCampaign(campaignId: string, campaignName?: string) {
  Sentry.setTag('campaign_id', campaignId)
  if (campaignName) Sentry.setTag('campaign_name', campaignName)
}

export { Sentry }
