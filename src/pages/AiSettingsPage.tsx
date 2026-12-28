import { useEffect, useState } from 'react'
import { Loader2 } from 'lucide-react'
import { Link } from 'react-router-dom'
import { Button } from '@/components/ui/Button'
import { findGame } from '@/games/registry'
import { AI_LEVELS, LEVEL_TEXT, type AiLevel, type AiSettings } from '@/lib/ai-levels'
import { ApiError, getAiSettings, getUsage, saveAiSettings, type AiSettingsReport, type UsageGroup, type UsageReport } from '@/lib/api'
import { toFantasyError } from '@/lib/errors'
import { useLanguageStore, useTr } from '@/lib/i18n'
import { usePageTheme } from '@/lib/theme'

const TASKS: Record<string, [string, string]> = {
  story: ['Berättelsen', 'The story'], diary: ['Dagbok', 'Diary'], 'scene-memory': ['Sammanfattning av scenen', 'Scene summary'], 'npc-update': ['Personer', 'People'],
  search: ['Sökning i minnen och böcker', 'Search in memories and books'], loot: ['Fynd', 'Loot'], tavern: ['Värdshus', 'Tavern'], image: ['Bilder', 'Pictures'],
}

export function AiSettingsPage() {
  const tr = useTr()
  usePageTheme('neutral')
  const locale = useLanguageStore((s) => s.language) === 'sv' ? 'sv-SE' : 'en-US'
  const [report, setReport] = useState<AiSettingsReport | null>(null)
  const [usage, setUsage] = useState<UsageReport | null>(null)
  const [days, setDays] = useState(30)
  const [error, setError] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    getAiSettings().then(setReport).catch((err) => setError(toFantasyError(err)))
  }, [attempt])
  useEffect(() => {
    let current = true
    getUsage(days).then((u) => { if (current) setUsage(u) }).catch((err) => { if (current) setError(toFantasyError(err)) })
    return () => { current = false }
  }, [days, attempt])

  const change = async (settings: AiSettings) => {
    if (!report) return
    const before = report
    setReport({ ...report, settings })
    setError(null)
    try {
      await saveAiSettings(settings)
    } catch (err) {
      setReport(before)
      setError(err instanceof ApiError && err.code === 'needs_migration' ? tr('Valet kunde inte sparas. Databasen saknar migration 019.', 'The choice could not be saved. The database lacks migration 019.') : toFantasyError(err))
    }
  }

  const number = (n: number | null) => (n == null ? tr('Okänt', 'Unknown') : n.toLocaleString(locale))
  const cost = (g: UsageGroup) => {
    if (g.cost == null) return tr('Okänd', 'Unknown')
    const text = `$${g.cost.toLocaleString(locale, { minimumFractionDigits: 2, maximumFractionDigits: 4 })}`
    return g.withoutNumbers > 0 ? `${tr('minst', 'at least')} ${text}` : text
  }
  const cell = 'px-3 py-2 text-right tabular-nums'

  return (
    <div className="mx-auto max-w-5xl space-y-12 px-5 py-10">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <h1 className="font-display text-3xl text-parchment">{tr('Inställningar', 'Settings')}</h1>
      </header>
      {error && (
        <div role="alert" className="flex flex-wrap items-center gap-3 rounded-md bg-blood/50 px-4 py-3 text-parchment">
          <span className="flex-1">{error}</span>
          <Button size="sm" variant="outline" onClick={() => { setError(null); setAttempt((n) => n + 1) }}>{tr('Försök igen', 'Try again')}</Button>
        </div>
      )}

      <section aria-labelledby="ai-level">
        <h2 id="ai-level" className="font-display text-2xl text-parchment">AI</h2>
        <p className="mt-1 max-w-2xl text-stone">{tr('Nivån styr hur mycket text som skickas med i varje drag. Regler, löften och vad som hänt i spelet följer alltid med. Valet byter inte modell.', 'The level controls how much text goes along with every turn. Rules, promises and what has happened in the game always come along. The choice does not change the model.')}</p>
        {!report ? !error && <Loader2 className="mt-4 h-5 w-5 animate-spin text-stone" aria-label={tr('Laddar', 'Loading')} /> : (
          <>
            <fieldset className="mt-5 grid gap-3 sm:grid-cols-3">
              <legend className="sr-only">{tr('Nivå', 'Level')}</legend>
              {AI_LEVELS.map((level) => (
                <label key={level} className={`flex cursor-pointer gap-3 rounded-md border p-4 has-focus-visible:ring-2 has-focus-visible:ring-gold ${report.settings.level === level ? 'border-gold bg-gold/10' : 'border-navy hover:border-dusk'}`}>
                  <input type="radio" name="level" className="mt-1 accent-(--color-gold)" checked={report.settings.level === level} onChange={() => void change({ ...report.settings, level })} />
                  <span><span className="block text-parchment">{tr(...LEVEL_TEXT[level].name)}</span><span className="block text-sm text-stone">{tr(...LEVEL_TEXT[level].description)}</span></span>
                </label>
              ))}
            </fieldset>
            <div className="mt-6 divide-y divide-navy">
              {report.models.map((m) => {
                const level = report.settings.perModel[m.id] ?? report.settings.level
                return (
                  <div key={m.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                    <span><span className="block text-parchment">{m.name}</span><span className="block text-sm text-stone">{tr(`Högst cirka ${number(m.budgets[level])} token in per drag`, `At most about ${number(m.budgets[level])} tokens in per turn`)}</span></span>
                    <select
                      aria-label={`${tr('Nivå för', 'Level for')} ${m.name}`} value={report.settings.perModel[m.id] ?? ''}
                      onChange={(e) => {
                        const perModel = { ...report.settings.perModel }
                        if (e.target.value) perModel[m.id] = e.target.value as AiLevel
                        else delete perModel[m.id]
                        void change({ ...report.settings, perModel })
                      }}
                      className="min-h-11 rounded-md border border-navy bg-midnight px-3 text-base text-parchment focus-ring"
                    >
                      <option value="">{tr('Samma som ovan', 'Same as above')}</option>
                      {AI_LEVELS.map((l) => <option key={l} value={l}>{tr(...LEVEL_TEXT[l].name)}</option>)}
                    </select>
                  </div>
                )
              })}
            </div>
          </>
        )}
      </section>

      <section aria-labelledby="ai-usage">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h2 id="ai-usage" className="font-display text-2xl text-parchment">{tr('Användning', 'Usage')}</h2>
          <label className="text-sm text-stone">{tr('Period', 'Period')}{' '}
            <select value={days} onChange={(e) => setDays(Number(e.target.value))} className="ml-1 min-h-11 rounded-md border border-navy bg-midnight px-3 text-base text-parchment focus-ring">
              {[1, 7, 30, 90].map((n) => <option key={n} value={n}>{n === 1 ? tr('Senaste dygnet', 'Last 24 hours') : tr(`${n} dagar`, `${n} days`)}</option>)}
            </select>
          </label>
        </div>
        {!usage ? !error && <Loader2 className="mt-4 h-5 w-5 animate-spin text-stone" aria-label={tr('Laddar', 'Loading')} />
          : !usage.available ? <p className="mt-4 text-stone">{tr('Användningen sparas inte än. Databasen saknar migration 019.', 'Usage is not saved yet. The database lacks migration 019.')}</p>
          : usage.groups.length === 0 ? <p className="mt-4 text-stone">{tr('Inga anrop under perioden.', 'No calls in this period.')}</p>
          : (
            <>
              <div className="mt-4 overflow-x-auto" tabIndex={0} role="region" aria-labelledby="ai-usage">
                <table className="w-full min-w-[56rem] text-base text-parchment">
                  <thead className="border-b border-navy text-sm text-stone">
                    <tr>
                      <th scope="col" className="py-2 pr-3 text-left font-normal">{tr('Modell och uppgift', 'Model and task')}</th>
                      {[tr('Anrop', 'Calls'), tr('Token in', 'Tokens in'), tr('varav ur cache', 'of which cached'), tr('Token ut', 'Tokens out'), tr('varav resonemang', 'of which reasoning'), tr('Beräknad kostnad', 'Calculated cost')].map((h) => <th key={h} scope="col" className={`${cell} font-normal`}>{h}</th>)}
                    </tr>
                  </thead>
                  <tbody>
                    {usage.groups.map((g) => (
                      <tr key={`${g.model}${g.systemId}${g.task}`} className="border-b border-navy/60 align-top">
                        <th scope="row" className="py-2 pr-3 text-left font-normal">
                          {g.modelName}<span className="block text-sm text-stone">{[tr(...(TASKS[g.task] ?? [g.task, g.task])), g.systemId && (findGame(g.systemId)?.name ?? g.systemId)].filter(Boolean).join(', ')}</span>
                        </th>
                        <td className={cell}>{number(g.calls)}{(g.failed > 0 || g.withoutNumbers > 0) && <span className="block text-sm text-stone">{[g.failed > 0 && tr(`${g.failed} misslyckade`, `${g.failed} failed`), g.withoutNumbers > 0 && tr(`${g.withoutNumbers} utan siffror`, `${g.withoutNumbers} without numbers`)].filter(Boolean).join(', ')}</span>}</td>
                        <td className={cell}>{number(g.input)}</td><td className={cell}>{number(g.cached)}</td><td className={cell}>{number(g.output)}</td><td className={cell}>{number(g.reasoning)}</td><td className={cell}>{cost(g)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="mt-4 max-w-3xl space-y-1 text-sm text-stone">
                <p>{tr('Siffrorna kommer från leverantörernas svar. Cache ingår i token in, och resonemang ingår i token ut. Kostnaden är beräknad efter listpris och är inte din faktura.', 'The numbers come from the providers. Cached tokens are part of tokens in, and reasoning is part of tokens out. The cost is calculated from list prices and is not your bill.')}</p>
                {usage.models.filter((m) => m.price).map((m) => <p key={m.id}>{m.name}: ${m.price!.input}/{m.price!.output} {tr('per miljon token in/ut', 'per million tokens in/out')}, <a href={m.source} target="_blank" rel="noreferrer" className="underline underline-offset-4 hover:text-parchment focus-ring">{tr('kontrollerat', 'checked')} {m.checked}</a></p>)}
              </div>
            </>
          )}
      </section>
      <Link to="/privacy" className="inline-block text-stone underline underline-offset-4 hover:text-parchment focus-ring">{tr('Integritet och cookies', 'Privacy and cookies')}</Link>
    </div>
  )
}
