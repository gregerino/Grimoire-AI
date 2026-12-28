import { Link } from 'react-router-dom'
import { openConsentSettings } from '@/lib/consent'

// Controller details shown to users (GDPR art. 13). Keep these up to date.
const CONTROLLER_NAME = 'Grimoire'
const CONTACT_EMAIL = 'marcus.hultberg@live.se'
const LAST_UPDATED = '2026-09-28'

const PROCESSORS = [
  { name: 'Supabase', purpose: 'Account, database and file storage (campaigns, characters, uploaded PDFs)' },
  { name: 'Vercel', purpose: 'Hosting of the web app and API' },
  { name: 'Google', purpose: 'Sign-in with Google (only if you choose it)' },
  { name: 'Anthropic', purpose: 'AI Dungeon Master — your messages and campaign context are sent to generate narration' },
  { name: 'OpenAI', purpose: 'AI generation, image generation and text embeddings for search in your rulebooks' },
  { name: 'Inworld AI', purpose: 'Text-to-speech for narration (only if you enable voice)' },
  { name: 'Sentry', purpose: 'Error reports, performance data and masked session replays — only with your consent' },
]

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-2">
      <h2 className="font-display text-xl font-semibold text-gold">{title}</h2>
      <div className="space-y-2 font-body text-parchment/90">{children}</div>
    </section>
  )
}

export function PrivacyPage() {
  return (
    <div className="min-h-screen bg-midnight px-4 py-12">
      <article className="mx-auto max-w-3xl space-y-8">
        <header className="space-y-2">
          <Link to="/" className="font-ui text-sm text-mist hover:text-gold">← Back to Grimoire</Link>
          <h1 className="font-display text-3xl font-bold text-parchment">Privacy policy</h1>
          <p className="font-ui text-sm text-mist">Last updated {LAST_UPDATED}</p>
        </header>

        <Section title="Who is responsible">
          <p>
            {CONTROLLER_NAME} is the data controller for personal data processed in the service. Contact us at{' '}
            <a href={`mailto:${CONTACT_EMAIL}`} className="text-gold underline">{CONTACT_EMAIL}</a>.
          </p>
        </Section>

        <Section title="What we collect and why">
          <ul className="list-disc space-y-1 pl-6">
            <li><strong>Account data</strong> (email, name and avatar from Google) — to let you sign in. Legal basis: contract (GDPR art. 6.1 b).</li>
            <li><strong>Game content</strong> (campaigns, characters and pictures of them, chat with the DM, notes, uploaded rulebooks) — to provide the game. Legal basis: contract.</li>
            <li><strong>Diagnostics</strong> (errors, performance, masked session replays) — to find and fix bugs. Legal basis: consent (art. 6.1 a), which you can withdraw at any time.</li>
          </ul>
          <p>We do not sell your data and we do not use advertising or tracking cookies.</p>
        </Section>

        <Section title="Cookies and browser storage">
          <p>
            We use browser storage (localStorage) that is strictly necessary to keep you signed in and to remember
            your settings, such as backgrounds and window positions. This does not require consent. Diagnostics via
            Sentry are only activated if you accept them.
          </p>
          <button onClick={openConsentSettings} className="font-ui text-sm text-gold underline hover:text-gold-light">
            Change cookie settings
          </button>
        </Section>

        <Section title="Who we share data with">
          <p>We use the following sub-processors. Some are based in the USA; transfers rely on the EU–US Data Privacy Framework or standard contractual clauses.</p>
          <ul className="list-disc space-y-1 pl-6">
            {PROCESSORS.map((p) => (
              <li key={p.name}><strong>{p.name}</strong> — {p.purpose}</li>
            ))}
          </ul>
        </Section>

        <Section title="How long we keep data">
          <p>
            Account data and game content are kept until you delete them or your account. Diagnostic data is
            deleted by Sentry after at most 90 days.
          </p>
        </Section>

        <Section title="Your rights">
          <p>
            You have the right to access, correct, delete and export your data, to object to or restrict processing,
            and to withdraw consent. Contact us at{' '}
            <a href={`mailto:${CONTACT_EMAIL}`} className="text-gold underline">{CONTACT_EMAIL}</a> and we will respond
            within 30 days. You can also lodge a complaint with the Swedish Authority for Privacy Protection (IMY),{' '}
            <a href="https://www.imy.se" className="text-gold underline" target="_blank" rel="noreferrer">imy.se</a>.
          </p>
        </Section>
      </article>
    </div>
  )
}
