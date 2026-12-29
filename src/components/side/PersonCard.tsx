import { useState } from 'react'
import { ArrowUpRight, ClipboardCheck, Heart, Loader2, Pencil, Skull, Sparkles, Trash2, Users } from 'lucide-react'
import { NpcInteractionHistory } from '@/components/campaign/NpcInteractionHistory'
import { LinkedNotes } from '@/components/journal/LinkedNotes'
import { nameLink } from '@/components/journal/NoteCard'
import { Button } from '@/components/ui/Button'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'
import { Lightbox } from '@/components/ui/Lightbox'
import { useJournal } from '@/hooks/useJournal'
import { usePartyTools } from '@/hooks/useParty'
import { aiUpdateNpc, getMessages } from '@/lib/api'
import { say, toFantasyError } from '@/lib/errors'
import { useTr } from '@/lib/i18n'
import { dispositionLabel, questStatusLabel } from '@/lib/labels'
import { askToJoin } from '@/lib/party'
import { aliasesOf, memoriesByPerson, placeOf } from '@/lib/people'
import { sameScene } from '@/lib/places'
import { supabase } from '@/lib/supabase'
import type { Npc, NpcInteractionLog } from '@/types/database'
import { CompanionPart, Suggested } from './party'
import { Face, MoreMenu, PlaceLink, SmallFold } from './parts'
import { PortraitButton, PortraitStatus } from './Portrait'
import { DISPOSITION_DOT, inputClass, mainButton, textLink } from './styles'

interface Props {
  npc: Npc
  logs: NpcInteractionLog[]
  /** Everything open, and no name, which the dialog around it already says. */
  whole?: boolean
  onGone: () => void
  /** Called before a link leads somewhere else. */
  onLeave?: () => void
  onOpenChapter?: (sessionId: string) => void
}

const FIELDS = ['description', 'location', 'backstory', 'relationship', 'notes'] as const
type Fields = Record<(typeof FIELDS)[number], string>
const toFields = (npc: Npc) => Object.fromEntries(FIELDS.map((f) => [f, npc[f] ?? ''])) as Fields

/** One person: who they are, what the player has noted, and what has been said. */
export function PersonCard({ npc, logs, whole = false, onGone, onLeave, onOpenChapter }: Props) {
  const tr = useTr()
  const { npcs, quests, places, nav, npcTable, campaign } = useJournal()
  const party = usePartyTools()
  const [mode, setMode] = useState<'edit' | 'ai' | null>(null)
  const [form, setForm] = useState(() => toFields(npc))
  const [context, setContext] = useState('')
  const [busy, setBusy] = useState<'ai' | 'talk' | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [enlarged, setEnlarged] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const changed = () => void npcTable.refetch()

  const labels: Fields = {
    description: tr('Beskrivning', 'Description'),
    location: tr('Plats', 'Place'),
    backstory: tr('Bakgrund', 'Background'),
    relationship: tr('Relation', 'Relationship'),
    notes: tr('Äldre anteckningar på kortet', 'Older notes on the card'),
  }
  const store = async (request: PromiseLike<{ error: unknown }>): Promise<boolean> => {
    const { error: problem } = await request
    setError(problem ? say('saveFailed') : null)
    if (!problem) changed()
    return !problem
  }
  const update = (fields: Partial<Npc>, id = npc.id) => store(supabase.from('npcs').update(fields).eq('id', id))
  const run = async (what: NonNullable<typeof busy>, work: () => Promise<void>) => {
    setBusy(what)
    setError(null)
    try { await work() } catch (err) { setError(toFantasyError(err)) }
    setBusy(null)
  }
  const askAi = () => run('ai', async () => {
    const { npc: updated } = await aiUpdateNpc(npc.id, context)
    if (updated) setForm(toFields(updated))
    setContext('')
    setMode(null)
    changed()
  })
  const aliases = aliasesOf(npc, npcs)
  const ids = [npc.id, ...aliases.map((a) => a.id)]
  const memories = memoriesByPerson(logs, npcs).get(npc.id) ?? []
  const [latest, ...earlier] = memories
  const place = placeOf(npc, places)
  const member = party?.view?.members.find((m) => m.npcId === npc.id)
  const here = campaign?.current_location_id
  // Known, alive, not already along, and in the scene: only then can they be asked.
  const canAsk = !!party?.view?.rules && npc.is_alive !== false && (!member?.role || member.presence === 'left') && !!here && !!place && sameScene(place.id, here, places)
  const theirs = quests.filter((q) => q.source_npc_id && ids.includes(q.source_npc_id))
  const leave = (open: () => void) => () => { onLeave?.(); open() }

  /** The reply saved closest to the memory is where the words were said. */
  const showTalk = (log: NpcInteractionLog) => run('talk', async () => {
    const { messages } = (await getMessages(log.session_id!)) as { messages: { id: string; role: string; created_at: string }[] }
    const away = (m: { created_at: string }) => Math.abs(Date.parse(m.created_at) - Date.parse(log.created_at))
    const reply = messages.filter((m) => m.role === 'assistant').sort((a, b) => away(a) - away(b))[0]
    onLeave?.()
    nav.openSource({ kind: reply ? 'message' : 'chapter', sessionId: log.session_id!, messageId: reply?.id ?? null })
  })

  const more = (['backstory', 'relationship', 'notes'] as const).filter((f) => npc[f])
  const older = <NpcInteractionHistory memories={earlier} onOpenChapter={onOpenChapter} />

  return (
    <article className="space-y-5" aria-label={npc.name}>
      <div>
        <div className="flex items-start gap-5">
          {npc.portrait_url
            ? <button onClick={() => setEnlarged(true)} className="shrink-0 rounded-md focus-ring" aria-label={tr(`Visa ${npc.name} i större format`, `Enlarge ${npc.name}`)}><Face npc={npc} className="h-28 w-28 sm:h-36 sm:w-36" /></button>
            : <Face npc={npc} className="h-20 w-20" />}
          <div className="min-w-0 flex-1">
            <div className="flex items-start gap-2">
              {!whole && <h2 className="side-title min-w-0 flex-1">{npc.name}</h2>}
              {whole && <span className="flex-1" />}
              <MoreMenu label={`${tr('Fler åtgärder', 'More actions')}: ${npc.name}`} items={[
                { icon: Pencil, label: tr('Ändra', 'Edit'), onSelect: () => { setForm(toFields(npc)); setMode('edit') } },
                { icon: npc.is_alive ? Skull : Heart, label: npc.is_alive ? tr('Markera som död', 'Mark as dead') : tr('Markera som levande', 'Mark as alive'), onSelect: () => void update({ is_alive: !npc.is_alive }) },
                { icon: Sparkles, label: tr('Uppdatera med AI', 'Update with AI'), onSelect: () => setMode('ai') },
                { icon: Trash2, label: tr('Ta bort', 'Delete'), onSelect: () => setDeleting(true), danger: true },
              ]} />
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-x-6">
              <span className="inline-flex min-h-10 items-center gap-2.5 text-lg text-parchment">
                <span className={`h-3 w-3 rounded-full ${DISPOSITION_DOT[npc.disposition]}`} aria-hidden="true" />{dispositionLabel(npc.disposition, tr)}{!npc.is_alive && ` · ${tr('Död', 'Dead')}`}
              </span>
              {place ? <PlaceLink name={place.name} onOpen={leave(() => nav.openTarget('location', place.id))} /> : npc.location && <span className="text-lg text-parchment-dark [overflow-wrap:anywhere]">{npc.location}</span>}
            </div>
            {(npc.race || npc.occupation) && <p className="text-base text-stone">{[npc.race, npc.occupation].filter(Boolean).join(' · ')}</p>}
            {!npc.portrait_url && <p className="text-base text-stone">{tr('Saknar porträtt', 'No portrait')}</p>}
          </div>
        </div>
        <div className="mt-4"><PortraitButton npc={npc} wide={!npc.portrait_url} /><PortraitStatus npc={npc} /></div>
        {aliases.map((alias) => (
          <p key={alias.id} className="mt-2 text-base text-stone">
            {tr('Även känd som', 'Also known as')} {alias.name}.{' '}
            <button onClick={() => void update({ merged_into: null, distinct_from: [...(alias.distinct_from ?? []), npc.id] }, alias.id)} className="min-h-8 rounded-sm text-gold underline underline-offset-4 focus-ring">{tr('Dela upp igen', 'Separate again')}</button>
          </p>
        ))}
        {npc.description && mode !== 'edit' && (
          <section aria-label={tr('Spelledarens beskrivning', 'The game master’s description')} className="mt-4 border-t border-navy pt-4">
            <h3 className="side-heading">{tr('Spelledarens beskrivning', 'The game master’s description')}</h3>
            <p className="mt-1 whitespace-pre-line text-lg leading-snug text-parchment [overflow-wrap:anywhere]">{npc.description}</p>
          </section>
        )}
      </div>

      {canAsk && <button onClick={() => party!.suggest(askToJoin(npc.name))} className={mainButton}><Users className="h-5 w-5" strokeWidth={1.5} aria-hidden="true" />{tr('Fråga om sällskap', 'Ask for company')}</button>}
      <CompanionPart npc={npc} />
      {party && <Suggested party={party} />}

      {error && <p role="alert" className="text-base text-blood-light">{error}</p>}

      {mode === 'edit' && (
        <form className="space-y-3 border-t border-navy pt-4" onSubmit={(e) => { e.preventDefault(); void update(form).then((saved) => saved && setMode(null)) }}>
          <p className="text-base text-stone">{tr('Fälten läses av AI:n bara när du väljer Uppdatera med AI. När du skapar en bild används beskrivningen om berättelsen inte har någon egen. Mina anteckningar läses aldrig.', 'The AI reads these fields only when you choose Update with AI. When you create a picture the description is used if the story has none of its own. My notes are never read.')}</p>
          {FIELDS.map((field) => (
            <label key={field} className="block space-y-1 text-base text-stone">
              <span>{labels[field]}</span>
              <textarea rows={field === 'location' || field === 'relationship' ? 1 : 2} className={`${inputClass} resize-none`} value={form[field]} onChange={(e) => setForm({ ...form, [field]: e.target.value })} />
            </label>
          ))}
          <div className="flex gap-2">
            <Button type="submit">{tr('Spara', 'Save')}</Button>
            <Button variant="ghost" type="button" onClick={() => setMode(null)}>{tr('Avbryt', 'Cancel')}</Button>
          </div>
        </form>
      )}
      {mode === 'ai' && (
        <div className="space-y-2 border-t border-navy pt-4">
          <p className="text-base text-stone">{tr('AI:n läser personens kort och det du skriver här. Den läser inte Mina anteckningar.', 'The AI reads the person’s card and what you write here. It does not read My notes.')}</p>
          <textarea autoFocus className={`${inputClass} resize-none`} rows={2} aria-label={tr('Vad har hänt med personen?', 'What has happened with this person?')} placeholder={tr('Vad har hänt med personen?', 'What has happened with this person?')} value={context} onChange={(e) => setContext(e.target.value)} />
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => void askAi()} disabled={!!busy || !context.trim()} loading={busy === 'ai'} icon={<Sparkles className="h-4 w-4" aria-hidden="true" />}>{tr('Uppdatera', 'Update')}</Button>
            <Button variant="ghost" onClick={() => setMode(null)}>{tr('Avbryt', 'Cancel')}</Button>
          </div>
        </div>
      )}

      <div className="border-t border-navy pt-4"><LinkedNotes npcId={npc.id} /></div>

      <section aria-label={tr('Senaste samtalet', 'Latest conversation')} className="border-t border-navy pt-4">
        <h3 className="side-heading">{tr('Senaste samtalet', 'Latest conversation')}</h3>
        {latest ? (
          <>
            <p className="mt-1 text-lg leading-snug text-parchment [overflow-wrap:anywhere]">{latest.summary}</p>
            {latest.session_id && (
              <button onClick={() => void showTalk(latest)} disabled={busy === 'talk'} className={`${textLink} mt-1 text-lg`}>
                {tr('Visa samtalet', 'Show the conversation')}{busy === 'talk' ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <ArrowUpRight className="h-5 w-5" strokeWidth={1.5} aria-hidden="true" />}
              </button>
            )}
          </>
        ) : <p className="mt-1 text-base text-stone">{tr('Ni har inget gemensamt minne än.', 'You share no memories yet.')}</p>}
      </section>

      <div className="border-navy [&:not(:empty)]:border-b">
        {earlier.length > 0 && <SmallFold title={tr('Tidigare möten', 'Earlier meetings')} count={earlier.length} start={whole}>{older}</SmallFold>}
        {theirs.length > 0 && (
          <SmallFold title={tr('Uppdrag', 'Quests')} icon={ClipboardCheck} count={theirs.length} start={whole}>
            <ul className="space-y-1">{theirs.map((q) => <li key={q.id} className="flex flex-wrap items-center gap-x-3 text-lg"><button onClick={leave(() => nav.openTarget(q.priority === 'personal' ? 'goal' : 'quest', q.id))} className={`${nameLink} min-h-10 [overflow-wrap:anywhere]`}>{q.title}</button><span className="text-base text-stone">{questStatusLabel(q.status, tr)}</span></li>)}</ul>
          </SmallFold>
        )}
        {more.length > 0 && mode !== 'edit' && (
          <SmallFold title={tr('Mer om personen', 'More about the person')} start={whole}>
            <dl className="space-y-3">
              {more.map((field) => (
                <div key={field}>
                  <dt className="text-base text-stone">{labels[field]}</dt>
                  <dd className="whitespace-pre-line text-lg leading-snug text-parchment [overflow-wrap:anywhere]">{npc[field]}</dd>
                  {field === 'notes' && <dd className="text-base text-stone">{tr('Läses av AI:n bara när du väljer Uppdatera med AI.', 'Read by the AI only when you choose Update with AI.')}</dd>}
                </div>
              ))}
            </dl>
          </SmallFold>
        )}
      </div>

      {enlarged && npc.portrait_url && <Lightbox src={npc.portrait_url} alt={npc.name} label={npc.name} onClose={() => setEnlarged(false)} />}
      <ConfirmDialog
        open={deleting}
        title={tr(`Ta bort ${npc.name}?`, `Delete ${npc.name}?`)}
        message={tr('Personen och era gemensamma minnen tas bort. Dina anteckningar finns kvar. Det går inte att ångra.', 'The person and your shared memories are removed. Your notes are kept. This cannot be undone.')}
        confirmLabel={tr('Ta bort', 'Delete')}
        danger
        onConfirm={() => void store(supabase.from('npcs').delete().eq('id', npc.id)).then((gone) => { setDeleting(false); if (gone) onGone() })}
        onCancel={() => setDeleting(false)}
      />
    </article>
  )
}
