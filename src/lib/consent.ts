// GDPR / ePrivacy consent. Strictly necessary storage (Supabase auth session,
// UI preferences) needs no consent; everything else is opt-in and gated here.

export type ConsentCategory = 'diagnostics'

export interface ConsentState {
  version: number
  decidedAt: string
  diagnostics: boolean
}

const STORAGE_KEY = 'grimoire-consent'
// Bump when the set of processors or purposes changes, so users are asked again.
const CONSENT_VERSION = 1
// Re-ask after 12 months, in line with common EU DPA guidance.
const MAX_AGE_MS = 365 * 24 * 60 * 60 * 1000

type Listener = (state: ConsentState | null) => void
const listeners = new Set<Listener>()

export function getConsent(): ConsentState | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return null
    const state = JSON.parse(raw) as ConsentState
    if (state.version !== CONSENT_VERSION) return null
    if (Date.now() - new Date(state.decidedAt).getTime() > MAX_AGE_MS) return null
    return state
  } catch {
    return null
  }
}

export function hasConsent(category: ConsentCategory): boolean {
  return getConsent()?.[category] === true
}

export function setConsent(choices: Pick<ConsentState, ConsentCategory>) {
  const state: ConsentState = { version: CONSENT_VERSION, decidedAt: new Date().toISOString(), ...choices }
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state))
  } catch {
    // Storage blocked — the choice still applies for this page load.
  }
  listeners.forEach((l) => l(state))
}

export function subscribeConsent(listener: Listener): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

// Lets any "Cookie settings" link reopen the banner.
export const OPEN_CONSENT_EVENT = 'grimoire:open-consent'
export function openConsentSettings() {
  window.dispatchEvent(new Event(OPEN_CONSENT_EVENT))
}
