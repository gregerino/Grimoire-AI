import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Pin, Trash2, X } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { useJournal } from '@/hooks/useJournal'
import { useTr } from '@/lib/i18n'
import { CERTAINTIES, ENTRY_KINDS, type Certainty, type EntryInput, type EntryKind } from '@/lib/journal'
import { CERTAIN, KINDS, summaryOf, VISIBLE } from '@/lib/journal-labels'

const field = 'w-full rounded-md border border-navy bg-midnight px-3 py-2 text-base text-parchment placeholder-mist focus-ring'

/** The small page the player writes on. Beside the story: nothing in it sends a turn. */
export function NoteEditor() {
  const journal = useJournal()
  if (!journal.editorOpen || (!journal.draft && !journal.waiting)) return null
  return <Editor key={journal.draft?.id ?? 'waiting'} />
}

function Editor() {
  const tr = useTr()
  const { draft, setDraft, waiting, keepDraft, continueWaiting, closeEditor, save, remove, setToast, entries, npcs, places, quests } = useJournal()
  const [status, setStatus] = useState<'idle' | 'saving' | 'failed'>('idle')
  const [more, setMore] = useState(!!draft?.linking || !!draft?.existing)
  const [sure, setSure] = useState(false)
  const text = useRef<HTMLTextAreaElement>(null)
  const person = useRef<HTMLSelectElement>(null)
  const opener = useRef(document.activeElement as HTMLElement | null)
  const working = useRef(false)

  useEffect(() => {
    const back = opener.current
    ;(draft?.linking ? person.current : text.current)?.focus()
    return () => { if (back?.isConnected) back.focus({ preventScroll: true }) }
    // Only when the note opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const input = draft?.input ?? {}
  const set = (change: EntryInput) => { setStatus('idle'); setDraft((now) => now && { ...now, input: { ...now.input, ...change } }) }
  const comment = input.comment ?? ''
  const empty = !comment.trim() && !input.quote

  const store = async () => {
    if (!draft || empty || working.current) return
    working.current = true
    setStatus('saving')
    try {
      const entry = await save(draft.id, input)
      closeEditor(true)
      if (!draft.existing) setToast({ kind: 'saved', entry })
    } catch {
      setStatus('failed')
    } finally {
      working.current = false
    }
  }

  const links = (key: 'npc_ids' | 'location_ids' | 'quest_ids', label: string, add: string, all: { id: string; name: string }[], ref?: typeof person) => {
    const chosen = input[key] ?? []
    const left = all.filter((x) => !chosen.includes(x.id))
    return (
      <div className="space-y-1.5">
        <Chips ids={chosen} names={(id) => all.find((x) => x.id === id)?.name} onRemove={(id) => set({ [key]: chosen.filter((x) => x !== id) })} />
        {left.length > 0 && (
          <select ref={ref} aria-label={label} className={`${field} py-1.5`} value="" onChange={(e) => e.target.value && set({ [key]: [...chosen, e.target.value] })}>
            <option value="">{add}</option>
            {left.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
          </select>
        )}
      </div>
    )
  }
  const visibility = VISIBLE[input.visibility ?? 'private']
  const people = npcs.filter((n) => !n.merged_into || input.npc_ids?.includes(n.id))
  const others = entries.filter((e) => e.id !== draft?.id)

  return (
    <section
      role="dialog"
      aria-label={draft?.existing ? tr('Ändra anteckning', 'Edit note') : tr('Ny anteckning', 'New note')}
      onKeyDown={(e) => {
        // Keeps the panel or dialog behind open, and keeps what was written.
        if (e.key === 'Escape') { e.stopPropagation(); closeEditor(empty) }
        if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); void store() }
      }}
      className="fixed inset-x-0 bottom-[calc(100dvh-var(--app-height,100dvh))] z-[60] flex max-h-[min(34rem,calc(var(--app-height,100dvh)-1rem))] flex-col rounded-t-xl border border-gold/40 bg-dark-navy shadow-card md:inset-x-auto md:right-5 md:bottom-5 md:w-[26rem] md:rounded-xl"
    >
      <div className="flex items-center justify-between px-4 pt-3">
        <h2 className="font-display text-lg text-parchment">{draft?.existing ? tr('Ändra anteckning', 'Edit note') : tr('Ny anteckning', 'New note')}</h2>
        <button onClick={() => closeEditor(empty)} className="-mr-2 rounded-md p-2.5 text-stone hover:text-parchment focus-ring" aria-label={tr('Stäng och behåll utkastet', 'Close and keep the draft')}>
          <X className="h-5 w-5" strokeWidth={1.5} aria-hidden="true" />
        </button>
      </div>

      {waiting ? (
        <div className="space-y-3 p-4 pt-1" role="alert">
          <p className="text-base text-parchment">{tr('Du har en anteckning som inte är sparad.', 'You have a note that is not saved.')}</p>
          <p className="line-clamp-3 font-body text-lg text-parchment-dark">{comment}</p>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" className="h-11" autoFocus onClick={keepDraft}>{tr('Behåll den', 'Keep it')}</Button>
            <Button size="sm" variant="outline" className="h-11" onClick={continueWaiting}>{tr('Kasta den och skriv ny', 'Discard it and write a new one')}</Button>
          </div>
        </div>
      ) : (
        <form className="flex min-h-0 flex-1 flex-col" onSubmit={(e) => { e.preventDefault(); void store() }}>
          <div className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain p-4 pt-1">
            {input.quote && (
              <blockquote className="max-h-32 overflow-y-auto whitespace-pre-line border-l-2 border-gold/60 pl-3 font-body text-base italic leading-snug text-parchment-dark">{input.quote}</blockquote>
            )}
            <textarea
              ref={text}
              rows={3}
              maxLength={8000}
              className={`${field} resize-none font-body text-lg leading-snug`}
              aria-label={input.quote ? tr('Din kommentar', 'Your comment') : tr('Anteckning', 'Note')}
              placeholder={input.quote ? tr('Din kommentar, om du vill', 'Your comment, if you like') : tr('Skriv något att minnas', 'Write something to remember')}
              value={comment}
              onChange={(e) => set({ comment: e.target.value })}
            />

            <fieldset className="space-y-1">
              <legend className="sr-only">{tr('Vem får läsa?', 'Who may read it?')}</legend>
              <div className="flex flex-wrap gap-2">
                {(['private', 'shared'] as const).map((v) => {
                  const { icon: Icon, label } = VISIBLE[v]
                  const on = (input.visibility ?? 'private') === v
                  return (
                    <label key={v} className={`flex min-h-10 cursor-pointer items-center gap-1.5 rounded-md border px-3 text-sm has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-gold ${on ? 'border-gold text-parchment' : 'border-navy text-stone'}`}>
                      <input type="radio" name="visibility" className="sr-only" checked={on} onChange={() => set({ visibility: v })} />
                      <Icon className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />{tr(...label)}
                    </label>
                  )
                })}
              </div>
              <p className="text-sm text-stone">{tr(...visibility.about)}</p>
            </fieldset>

            <button type="button" onClick={() => setMore(!more)} aria-expanded={more} className="min-h-10 rounded-sm text-sm text-gold underline underline-offset-4 focus-ring">
              {more ? tr('Färre val', 'Fewer choices') : tr('Sort, säkerhet och kopplingar', 'Type, certainty and links')}
            </button>
            {more && (
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-3">
                  <Labelled label={tr('Sort', 'Type')}>
                    <select className={`${field} py-1.5`} value={input.kind ?? 'note'} onChange={(e) => set({ kind: e.target.value as EntryKind })}>
                      {ENTRY_KINDS.map((k) => <option key={k} value={k}>{tr(...KINDS[k].label)}</option>)}
                    </select>
                  </Labelled>
                  <Labelled label={tr('Hur säkert är det?', 'How certain is it?')}>
                    <select className={`${field} py-1.5`} value={input.certainty ?? ''} onChange={(e) => set({ certainty: (e.target.value || null) as Certainty | null })}>
                      <option value="">{tr('Inte angett', 'Not stated')}</option>
                      {CERTAINTIES.map((c) => <option key={c} value={c}>{tr(...CERTAIN[c].label)}</option>)}
                    </select>
                  </Labelled>
                </div>
                {input.quote && (
                  <Labelled label={tr('Vem sa det?', 'Who said it?')}>
                    <select className={`${field} py-1.5`} value={input.speaker_npc_id ?? ''} onChange={(e) => set({ speaker_npc_id: e.target.value || null })}>
                      <option value="">{tr('Inte känt', 'Not known')}</option>
                      {people.map((n) => <option key={n.id} value={n.id}>{n.name}</option>)}
                    </select>
                  </Labelled>
                )}
                {links('npc_ids', tr('Koppla till person', 'Link to a person'), tr('Koppla till person', 'Link to a person'), people, person)}
                {links('location_ids', tr('Koppla till plats', 'Link to a place'), tr('Koppla till plats', 'Link to a place'), places)}
                {links('quest_ids', tr('Koppla till uppdrag eller mål', 'Link to a quest or goal'), tr('Koppla till uppdrag eller mål', 'Link to a quest or goal'), quests.map((q) => ({ id: q.id, name: q.title })))}
                {input.certainty === 'conflicting' && others.length > 0 && (
                  <div className="space-y-1.5">
                    <Chips ids={input.conflict_ids ?? []} names={(id) => { const e = others.find((x) => x.id === id); return e && summaryOf(e, 40) }} onRemove={(id) => set({ conflict_ids: (input.conflict_ids ?? []).filter((x) => x !== id) })} />
                    <select aria-label={tr('Säger emot en annan anteckning', 'Contradicts another note')} className={`${field} py-1.5`} value="" onChange={(e) => e.target.value && set({ conflict_ids: [...(input.conflict_ids ?? []), e.target.value] })}>
                      <option value="">{tr('Säger emot en annan anteckning', 'Contradicts another note')}</option>
                      {others.filter((e) => !input.conflict_ids?.includes(e.id)).map((e) => <option key={e.id} value={e.id}>{summaryOf(e, 50)}</option>)}
                    </select>
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 border-t border-navy px-4 py-3">
            <Button type="submit" className="h-11" disabled={empty || status === 'saving'}>{tr('Spara', 'Save')}</Button>
            <Button type="button" variant="ghost" className="h-11" onClick={() => closeEditor(true)}>{tr('Avbryt', 'Cancel')}</Button>
            <button type="button" aria-pressed={!!input.pinned} onClick={() => set({ pinned: !input.pinned })} className={`flex h-11 w-11 items-center justify-center rounded-md focus-ring ${input.pinned ? 'text-gold' : 'text-stone hover:text-parchment'}`} aria-label={tr('Fäst', 'Pin')}>
              <Pin className={`h-5 w-5 ${input.pinned ? 'fill-current' : ''}`} strokeWidth={1.5} aria-hidden="true" />
            </button>
            {draft?.existing && (
              <Button type="button" variant="ghost" className="h-11" onBlur={() => setSure(false)} icon={<Trash2 className="h-4 w-4" aria-hidden="true" />}
                onClick={() => { const entry = entries.find((e) => e.id === draft.id); if (!sure) setSure(true); else if (entry) void remove(entry).then((gone) => gone && closeEditor(true)) }}>
                {sure ? tr('Ta bort anteckningen?', 'Delete the note?') : tr('Ta bort', 'Delete')}
              </Button>
            )}
            <span role="status" className={`ml-auto text-sm ${status === 'failed' ? 'text-blood-light' : 'text-stone'}`}>
              {status === 'saving' && tr('Sparar', 'Saving')}
              {status === 'failed' && tr('Kunde inte spara, försök igen', 'Could not save, try again')}
            </span>
          </div>
        </form>
      )}
    </section>
  )
}

function Labelled({ label, children }: { label: string; children: ReactNode }) {
  return <label className="block min-w-0 space-y-1 text-sm text-stone"><span>{label}</span>{children}</label>
}

function Chips({ ids, names, onRemove }: { ids: string[]; names: (id: string) => string | undefined; onRemove: (id: string) => void }) {
  const tr = useTr()
  const known = ids.flatMap((id) => { const name = names(id); return name ? [{ id, name }] : [] })
  if (known.length === 0) return null
  return (
    <ul className="flex flex-wrap gap-1.5">
      {known.map(({ id, name }) => (
        <li key={id}>
          <button type="button" onClick={() => onRemove(id)} className="flex min-h-9 items-center gap-1.5 rounded-md border border-navy px-2.5 text-left text-sm text-parchment hover:border-gold focus-ring" aria-label={`${tr('Ta bort koppling', 'Remove link')}: ${name}`}>
            {name}<X className="h-3.5 w-3.5 shrink-0 text-stone" aria-hidden="true" />
          </button>
        </li>
      ))}
    </ul>
  )
}
