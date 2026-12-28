import { Suspense, useEffect, useRef, useState } from 'react'
import { Loader2, X } from 'lucide-react'
import { Link } from 'react-router-dom'
import { Button } from '@/components/ui/Button'
import { findGame, GAMES, hasFeature } from '@/games/registry'
import type { DndCharacter } from '@/games/dnd/character'
import { gameUi } from '@/games/ui'
import { ApiError, createGameCampaign, listRulebooks, syncCharacterFromDndb } from '@/lib/api'
import { toFantasyError } from '@/lib/errors'
import { useLanguageStore, useTr } from '@/lib/i18n'
import { useAuthStore } from '@/stores/authStore'
import { useCampaignStore } from '@/stores/campaignStore'
import type { Rulebook } from '@/types/database'

interface Props { initialGame: string | null; onCreated: (campaignId: string) => void; onClose: () => void }
interface Draft {
  /** Chosen here, so pressing Create twice makes one campaign. */
  id: string
  gameId: string | null
  rules: string[]
  character: unknown
  /** The player has filled in something that belongs to this game only. */
  touched: boolean
  name: string; premise: string; setting: string; notes: string; language: 'sv' | 'en'
}

const KEY = 'grimoire-new-campaign'
const fresh = (gameId: string | null, language: 'sv' | 'en'): Draft => ({
  id: crypto.randomUUID(), gameId, rules: [], character: gameId ? gameUi(gameId).emptyCharacter() : null, touched: false, name: '', premise: '', setting: '', notes: '', language,
})
/** A draft survives a reload in the same tab. */
function restore(initial: string | null, language: 'sv' | 'en'): Draft {
  try {
    const saved = JSON.parse(sessionStorage.getItem(KEY) ?? 'null') as Draft | null
    if (saved && saved.gameId && findGame(saved.gameId) && (!initial || saved.gameId === initial)) return saved
  } catch { /* start over */ }
  return fresh(initial, language)
}

const field = 'min-h-11 w-full rounded-md border border-navy bg-midnight px-3 py-2 text-base text-parchment placeholder-mist focus-ring'

export function NewCampaign({ initialGame, onCreated, onClose }: Props) {
  const tr = useTr()
  const language = useLanguageStore((s) => s.language)
  const user = useAuthStore((s) => s.user)
  const { createCampaign, addCampaign } = useCampaignStore()
  const [draft, setDraft] = useState(() => restore(initialGame, language))
  const [step, setStep] = useState(0)
  const [switching, setSwitching] = useState<string | null>(null)
  const [books, setBooks] = useState<Rulebook[] | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  /** Made, but the import failed. */
  const [made, setMade] = useState<string | null>(null)
  const dialog = useRef<HTMLDivElement>(null)
  const title = useRef<HTMLHeadingElement>(null)

  const game = draft.gameId ? findGame(draft.gameId) : null
  const ui = game && gameUi(game.id)
  const problem = ui ? ui.problem(draft.character, draft.rules) : null
  const change = (part: Partial<Draft>) => setDraft((now) => ({ ...now, ...part }))

  useEffect(() => { try { sessionStorage.setItem(KEY, JSON.stringify(draft)) } catch { /* lives until reload */ } }, [draft])
  useEffect(() => { title.current?.focus(); dialog.current?.scrollTo?.({ top: 0 }) }, [step])
  useEffect(() => {
    if (!user) return
    listRulebooks(user.id).then(({ rulebooks }) => setBooks(rulebooks as Rulebook[])).catch(() => setBooks([]))
  }, [user])

  const pick = (id: string) => {
    if (id === draft.gameId) return
    if (draft.touched) return setSwitching(id)
    switchTo(id)
  }
  // Name, premise and language belong to the player and follow along.
  const switchTo = (id: string) => {
    change({ gameId: id, rules: [], character: gameUi(id).emptyCharacter(), touched: false })
    setSwitching(null)
  }

  const create = async () => {
    if (!game) return
    setSaving(true)
    setError(null)
    try {
      const name = draft.name.trim() || tr(...game.terms.newCampaign)
      if (hasFeature(game, 'rule-engine')) {
        const { campaign } = await createGameCampaign({ id: draft.id, system_id: game.id, name, description: draft.premise, setting: draft.setting, character: draft.character, rules: draft.rules, language: draft.language })
        addCampaign(campaign)
      } else {
        const c = draft.character as DndCharacter
        const campaign = await createCampaign(
          { id: draft.id, name, description: draft.premise.trim() || null, setting: draft.setting.trim() || null, character_name: c.name.trim() || null, character_class: c.className || null, character_level: c.level, dm_notes: draft.notes.trim() || null },
          { system_id: game.id, ruleset_version: game.rulesets[0].id, schema_version: game.schemaVersion, game_settings: { language: draft.language } },
        )
        if (!campaign) throw new Error('Request failed')
        if (c.beyondUrl.trim()) {
          try { await syncCharacterFromDndb(draft.id, c.beyondUrl.trim()) } catch (err) {
            sessionStorage.removeItem(KEY)
            setMade(draft.id)
            setError(`${tr('Kampanjen är skapad, men karaktären kunde inte hämtas från D&D Beyond.', 'The campaign is created, but the character could not be imported from D&D Beyond.')} ${err instanceof Error ? err.message : ''}`)
            return
          }
        }
      }
      sessionStorage.removeItem(KEY)
      onCreated(draft.id)
    } catch (err) {
      if (err instanceof ApiError && err.rule) setError(tr(...err.rule.text))
      else if (err instanceof ApiError && err.code === 'needs_migration') setError(tr('Databasen är inte förberedd för det här spelet. Kör migration 019 först.', 'The database is not prepared for this game. Run migration 019 first.'))
      else setError(toFantasyError(err))
    } finally {
      setSaving(false)
    }
  }

  const steps = [tr('Spel', 'Game'), tr('Regler', 'Rules'), tr('Karaktär', 'Character'), tr('Äventyr', 'Adventure')]
  const usable = (books ?? []).filter((b) => b.system_id === game?.id)
  const unsorted = (books ?? []).filter((b) => b.system_id == null)

  return (
    <div
      ref={dialog} data-theme={game?.theme ?? 'neutral'} role="dialog" aria-modal="true" aria-label={tr('Ny kampanj', 'New campaign')}
      className="fixed inset-0 z-50 overflow-y-auto bg-midnight"
      onKeyDown={(e) => {
        if (e.key === 'Escape') onClose()
        if (e.key !== 'Tab') return
        const all = [...dialog.current!.querySelectorAll<HTMLElement>('button:not(:disabled), a[href], input, select, textarea, summary')].filter((el) => el.offsetParent)
        const edge = e.shiftKey ? all[0] : all[all.length - 1]
        if (document.activeElement === edge) { e.preventDefault(); (e.shiftKey ? all[all.length - 1] : all[0])?.focus() }
      }}
    >
      <div className="mx-auto flex min-h-full max-w-3xl flex-col px-5 pb-6 pt-4">
        <div className="flex items-center justify-between gap-4">
          <ol className="flex flex-wrap gap-x-4 gap-y-1 text-sm" aria-label={tr('Steg', 'Steps')}>
            {steps.map((name, i) => <li key={name} aria-current={i === step ? 'step' : undefined} className={i === step ? 'border-b-2 border-gold pb-1 text-parchment' : 'pb-1 text-stone'}>{i + 1}. {name}</li>)}
          </ol>
          <button onClick={onClose} className="rounded-md p-2.5 text-stone hover:text-parchment focus-ring" aria-label={tr('Stäng', 'Close')}><X className="h-5 w-5" aria-hidden="true" /></button>
        </div>

        <div className="flex-1 py-8">
          <h1 ref={title} tabIndex={-1} className="mb-6 font-display text-3xl leading-tight text-parchment outline-none sm:text-4xl">
            {[tr('Vilket spel?', 'Which game?'), tr('Regler och böcker', 'Rules and books'), game ? tr(...game.terms.character) : '', tr('Var börjar det?', 'Where does it begin?')][step]}
          </h1>

          {step === 0 && (
            <div className="grid gap-5 sm:grid-cols-2" role="radiogroup" aria-label={tr('Spel', 'Game')}>
              {GAMES.map((g) => (
                <button
                  key={g.id} role="radio" aria-checked={draft.gameId === g.id} data-theme={g.theme} onClick={() => pick(g.id)}
                  className={`overflow-hidden rounded-lg border-2 bg-dark-navy text-left focus-ring ${draft.gameId === g.id ? 'border-gold' : 'border-navy hover:border-dusk'}`}
                >
                  <img src={g.cover} alt="" className="h-44 w-full object-cover sm:h-64" style={{ objectPosition: '50% 60%' }} />
                  <span className="block space-y-1.5 p-4">
                    <span className="block font-display text-2xl leading-tight text-parchment">{g.name}</span>
                    <span className="block text-base text-parchment-dark">{tr(...g.tagline)}</span>
                    <span className="block text-sm text-stone">{tr('Exempel på slag:', 'Example roll:')} {tr(...g.exampleRoll)}</span>
                  </span>
                </button>
              ))}
              {switching && (
                <div role="alertdialog" aria-label={tr('Byta spel?', 'Switch game?')} className="rounded-lg border border-gold bg-dark-navy p-4 sm:col-span-2">
                  <p className="text-parchment">{tr(`Karaktären och reglerna du har valt gäller bara ${game?.name} och försvinner om du byter. Namn, premiss och språk finns kvar.`, `The character and rules you chose belong to ${game?.name} and are lost if you switch. Name, premise and language are kept.`)}</p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <Button size="sm" variant="outline" onClick={() => switchTo(switching)}>{tr('Byt ändå', 'Switch anyway')}</Button>
                    <Button size="sm" variant="ghost" autoFocus onClick={() => setSwitching(null)}>{tr('Behåll', 'Keep')}</Button>
                  </div>
                </div>
              )}
            </div>
          )}

          {step === 1 && game && (
            <div className="space-y-8">
              <p className="text-base text-parchment-dark">{tr('Regelversion:', 'Rules version:')} <span className="text-parchment">{game.rulesets[0].name}</span></p>
              {game.optionalRules.length > 0 && [false, true].map((house) => (
                <fieldset key={String(house)}>
                  <legend className="mb-2 font-display text-xl text-parchment">{house ? tr('Husregler för ensamspel', 'House rules for solo play') : tr('Valbara regler ur boken', 'Optional rules from the book')}</legend>
                  {house && <p className="mb-3 text-sm text-stone">{tr('De här finns inte i boken. De är avstängda om du inte väljer dem.', 'These are not in the book. They are off unless you choose them.')}</p>}
                  <div className="space-y-2">
                    {game.optionalRules.filter((r) => r.houseRule === house).map((r) => (
                      <label key={r.id} className="flex cursor-pointer gap-3 rounded-md border border-navy px-3 py-3 hover:border-dusk has-focus-visible:ring-2 has-focus-visible:ring-gold">
                        <input type="checkbox" className="mt-1 accent-(--color-gold)" checked={draft.rules.includes(r.id)} onChange={(e) => change({ touched: true, rules: e.target.checked ? [...draft.rules, r.id] : draft.rules.filter((x) => x !== r.id) })} />
                        <span><span className="block text-parchment">{tr(...r.name)}{r.page && <span className="text-sm text-stone"> · {tr('s.', 'p.')} {r.page}</span>}</span><span className="block text-sm text-stone">{tr(...r.description)}</span></span>
                      </label>
                    ))}
                  </div>
                </fieldset>
              ))}
              <section>
                <h2 className="mb-2 font-display text-xl text-parchment">{tr('Dina böcker', 'Your books')}</h2>
                {!books ? <Loader2 className="h-5 w-5 animate-spin text-stone" aria-label={tr('Laddar', 'Loading')} /> : usable.length > 0
                  ? <ul className="space-y-1 text-parchment">{usable.map((b) => <li key={b.id}>{b.filename}</li>)}</ul>
                  : <p className="text-stone">{tr(`Inga böcker är sorterade under ${game.name}. Det går bra att spela utan.`, `No books are sorted under ${game.name}. You can play without.`)}</p>}
                <p className="mt-2 text-sm text-stone">
                  {unsorted.length > 0 && tr(`${unsorted.length} böcker saknar spel och används inte här. `, `${unsorted.length} books have no game and are not used here. `)}
                  <Link to="/rulebooks" className="rounded-sm text-gold underline underline-offset-4 focus-ring">{tr('Ladda upp eller sortera böcker', 'Upload or sort books')}</Link>
                </p>
              </section>
            </div>
          )}

          {step === 2 && ui && (
            <Suspense fallback={<Loader2 className="h-6 w-6 animate-spin text-gold" aria-label={tr('Laddar', 'Loading')} />}>
              <ui.CharacterForm value={draft.character} rules={draft.rules} onChange={(character) => change({ character, touched: true })} />
            </Suspense>
          )}

          {step === 3 && game && ui && (
            <div className="space-y-5">
              <label className="block space-y-1.5 text-sm text-parchment-dark">{tr('Kampanjens namn', 'Campaign name')}<input className={field} maxLength={200} value={draft.name} placeholder={tr(...game.terms.newCampaign)} onChange={(e) => change({ name: e.target.value })} /></label>
              <label className="block space-y-1.5 text-sm text-parchment-dark">{tr('Premiss (valfritt)', 'Premise (optional)')}<textarea rows={4} maxLength={4000} className={field} value={draft.premise} placeholder={tr(...ui.premise)} onChange={(e) => change({ premise: e.target.value })} /></label>
              <label className="block space-y-1.5 text-sm text-parchment-dark">{tr('Värld eller plats (valfritt)', 'World or place (optional)')}<input className={field} maxLength={400} value={draft.setting} onChange={(e) => change({ setting: e.target.value })} /></label>
              {!hasFeature(game, 'rule-engine') && (
                <label className="block space-y-1.5 text-sm text-parchment-dark">{tr('Ton och svårighet (valfritt)', 'Tone and difficulty (optional)')}<input className={field} value={draft.notes} placeholder={tr('Till exempel: dyster ton, farliga strider', 'For example: grim tone, deadly fights')} onChange={(e) => change({ notes: e.target.value })} /></label>
              )}
              <label className="block space-y-1.5 text-sm text-parchment-dark">{tr('Berättelsens språk', 'Language of the story')}
                <select className={field} value={draft.language} onChange={(e) => change({ language: e.target.value as 'sv' | 'en' })}><option value="sv">Svenska</option><option value="en">English</option></select>
              </label>
              <section className="border-l-2 border-gold pl-4" aria-label={tr('Sammanfattning', 'Summary')}>
                <p className="text-parchment">{game.name}, {game.rulesets[0].name}</p>
                {ui.summary(draft.character).map((line) => <p key={line[1]} className="text-parchment-dark">{tr(...line)}</p>)}
                {draft.rules.length > 0 && <p className="text-sm text-stone">{game.optionalRules.filter((r) => draft.rules.includes(r.id)).map((r) => tr(...r.name)).join(', ')}</p>}
              </section>
            </div>
          )}
        </div>

        {error && <p role="alert" className="mb-3 rounded-md bg-blood/50 px-4 py-3 text-parchment">{error}</p>}
        {(step === 2 || step === 3) && problem && <p role="status" className="mb-3 text-sm text-stone">{tr(...problem)}</p>}
        <div className="sticky bottom-0 -mx-5 flex justify-between gap-3 border-t border-navy bg-midnight px-5 py-3">
          <Button variant="ghost" size="lg" onClick={() => (step === 0 ? onClose() : setStep(step - 1))} disabled={saving || !!made}>{step === 0 ? tr('Avbryt', 'Cancel') : tr('Tillbaka', 'Back')}</Button>
          {made
            ? <Button size="lg" onClick={() => onCreated(made)}>{tr('Öppna kampanjen ändå', 'Open the campaign anyway')}</Button>
            : step < 3
              ? <Button size="lg" disabled={!game || !!switching || (step === 2 && !!problem)} onClick={() => setStep(step + 1)}>{tr('Nästa', 'Next')}</Button>
              : <Button size="lg" loading={saving} disabled={!!problem} onClick={() => void create()}>{tr('Skapa och börja spela', 'Create and start playing')}</Button>}
        </div>
      </div>
    </div>
  )
}
