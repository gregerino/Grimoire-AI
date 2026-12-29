import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { ChevronDown, CornerDownLeft, Loader2, MapPin, Pin, Plus, Trash2, User, X } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { useJournal, type DraftKey, type NoteDraft } from '@/hooks/useJournal'
import { useTr } from '@/lib/i18n'
import { CERTAINTIES, ENTRY_KINDS, placeIdsOf, withPlaces, type Certainty, type EntryInput, type EntryKind, type JournalEntry } from '@/lib/journal'
import { CERTAIN, KINDS, summaryOf, VISIBLE } from '@/lib/journal-labels'
import { linkables, matchLinks, mentionAt, suggestLinks, type Linkable } from '@/lib/note-links'
import { resolveMerged } from '@/lib/npc-match'

interface Props {
  draftKey: DraftKey
  /** What the note begins with before anything has been written. */
  start: EntryInput
  /** The saved note being changed. */
  entry?: JournalEntry
  heading?: string
  /** Puts the cursor in the text each time the number changes. */
  focus?: number
  onSaved?: () => void
  /** Shows a way out. Leaving this way throws the draft away. */
  onCancel?: () => void
}

const select = 'w-full rounded-md border border-navy bg-transparent px-3 py-2 text-base text-parchment focus-ring [&_option]:bg-dark-navy'
const quiet = 'inline-flex min-h-10 items-center gap-1.5 rounded-sm text-base text-stone hover:text-gold focus-ring'

/** Where every note is written and changed. Nothing in it sends a turn, and nothing is sent anywhere before Save. */
export function NoteForm({ draftKey, start, entry, heading, focus = 0, onSaved, onCancel }: Props) {
  const tr = useTr()
  const journal = useJournal()
  const { npcs, places, quests, entries, waiting } = journal
  const draft = journal.drafts[draftKey]
  const id = useId()
  const [fresh, renew] = useState(() => crypto.randomUUID() as string)
  const noteId = entry?.id ?? draft?.id ?? fresh
  const input = draft?.input ?? start
  const comment = input.comment ?? ''
  const empty = !comment.trim() && !input.quote
  const linking = !!draft?.linking

  const [status, setStatus] = useState<'idle' | 'saving' | 'failed'>('idle')
  const [more, setMore] = useState(false)
  const [who, setWho] = useState(false)
  const [sure, setSure] = useState(false)
  const [picking, setPicking] = useState(linking)
  const [search, setSearch] = useState('')
  const [caret, setCaret] = useState(0)
  const [active, setActive] = useState(0)
  /** Suggestions the player has turned down for this note. */
  const [declined, setDeclined] = useState<string[]>([])
  const box = useRef<HTMLDivElement>(null)
  const text = useRef<HTMLTextAreaElement>(null)
  const picker = useRef<HTMLInputElement>(null)
  const working = useRef(false)

  const set = (change: EntryInput) => {
    setStatus('idle')
    journal.putDraft(draftKey, { id: noteId, at: draft ? draft.at : journal.here.location_id, input: { ...input, ...change } } satisfies NoteDraft)
  }

  // --- Links ---
  const placeIds = placeIdsOf(input)
  const npcIds = input.npc_ids ?? []
  const person = (npcId: string) => { const n = npcs.find((x) => x.id === npcId); return n && resolveMerged(n, npcs) }
  const linked = new Set([...placeIds, ...npcIds, ...npcIds.flatMap((x) => person(x)?.id ?? [])])
  // Someone taken away is not suggested again straight after.
  const drop = (x: string, change: EntryInput) => { setDeclined((d) => [...d, x]); set(change) }
  const chips: { key: string; name: string; icon: typeof User; remove: () => void }[] = [
    ...npcIds.flatMap((x) => { const n = person(x); return n ? [{ key: x, name: n.name, icon: User, remove: () => drop(n.id, { npc_ids: npcIds.filter((y) => y !== x) }) }] : [] }),
    ...placeIds.flatMap((x) => { const p = places.find((y) => y.id === x); return p ? [{ key: x, name: p.name, icon: MapPin, remove: () => drop(x, withPlaces(input, placeIds.filter((y) => y !== x))) }] : [] }),
  ]
  const all = linkables(npcs, places).filter((x) => !linked.has(x.id))
  const mention = picking ? null : mentionAt(comment, caret)
  const mentioned = mention && !declined.includes(`@${mention.start}`) ? matchLinks(mention.query, all) : []
  const named = picking || mentioned.length > 0 ? [] : suggestLinks(comment, npcs, places).filter((x) => !linked.has(x.id) && !declined.includes(x.id)).slice(0, 6)
  const options = picking ? matchLinks(search, all, 30) : mentioned.length > 0 ? mentioned : named
  const at = Math.min(active, Math.max(0, options.length - 1))

  const link = (x: Linkable) => {
    const change: EntryInput = x.kind === 'npc' ? { npc_ids: [...npcIds, x.id] } : withPlaces(input, [...placeIds, x.id])
    if (mentioned.length > 0 && mention) {
      // The @ becomes the name, and the cursor goes on after it.
      const before = `${comment.slice(0, mention.start)}${x.name}`
      set({ ...change, comment: before + comment.slice(caret) })
      setCaret(before.length)
      requestAnimationFrame(() => text.current?.setSelectionRange(before.length, before.length))
    } else set(change)
    setActive(0)
    if (picking) { setPicking(false); setSearch('') }
    text.current?.focus()
  }
  const decline = () => {
    if (picking) { setPicking(false); setSearch(''); text.current?.focus() }
    else if (mentioned.length > 0 && mention) setDeclined((d) => [...d, `@${mention.start}`])
    else setDeclined((d) => [...d, ...named.map((x) => x.id)])
    setActive(0)
  }

  // --- Saving ---
  const store = async () => {
    if (empty || working.current) return
    working.current = true
    setStatus('saving')
    try {
      const saved = await journal.save(noteId, input)
      journal.putDraft(draftKey, null)
      renew(crypto.randomUUID())
      setDeclined([])
      setMore(false)
      setWho(false)
      setStatus('idle')
      if (!entry) journal.setToast({ kind: 'saved', entry: saved })
      onSaved?.()
    } catch {
      setStatus('failed')
    } finally {
      working.current = false
    }
  }

  const onKey = (e: KeyboardEvent) => {
    if (e.nativeEvent.isComposing) return
    if (e.key === 'Escape' && options.length + Number(picking) > 0) { e.stopPropagation(); e.preventDefault(); return decline() }
    if (e.key === 'Escape' && who) { e.stopPropagation(); return setWho(false) }
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); return void store() }
    const typing = e.target === text.current || e.target === picker.current
    if (!typing || e.shiftKey) return
    if (options.length > 0 && (e.key === 'ArrowDown' || e.key === 'ArrowUp') && (picking || e.target === text.current)) {
      e.preventDefault()
      return setActive((at + (e.key === 'ArrowDown' ? 1 : -1) + options.length) % options.length)
    }
    if (e.key !== 'Enter') return
    e.preventDefault()
    if (options.length > 0) link(options[at])
    else if (!picking) void store()
  }

  // --- The field follows the text, and stays above the keyboard on a phone ---
  useLayoutEffect(() => {
    const el = text.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight, 280)}px`
  }, [comment])
  useEffect(() => {
    if (!focus && !linking) return
    const el = linking ? picker.current : text.current
    el?.focus({ preventScroll: true })
    if (el === text.current && el) (el as HTMLTextAreaElement).setSelectionRange(el.value.length, el.value.length)
    box.current?.scrollIntoView({ block: 'nearest' })
  }, [focus, linking])
  useEffect(() => {
    const keep = () => { if (box.current?.contains(document.activeElement)) requestAnimationFrame(() => box.current?.scrollIntoView({ block: 'nearest' })) }
    window.visualViewport?.addEventListener('resize', keep)
    return () => window.visualViewport?.removeEventListener('resize', keep)
  }, [])

  const visibility = input.visibility ?? 'private'
  const { icon: Eye, label: readers, about } = VISIBLE[visibility]
  const permission = (
    <button type="button" onClick={() => setWho(!who)} aria-expanded={who} aria-controls={`${id}-who`} className={`${quiet} ${visibility === 'shared' ? 'text-gold' : ''}`}>
      <Eye className="h-5 w-5 shrink-0" strokeWidth={1.5} aria-hidden="true" /><span className="sr-only">{tr('Vem får läsa?', 'Who may read it?')} </span>{tr(...readers)}
    </button>
  )
  const others = entries.filter((e) => e.id !== noteId)
  const questIds = input.quest_ids ?? []
  const speakers = npcs.filter((n) => !n.merged_into || n.id === input.speaker_npc_id)

  if (draftKey === 'quick' && waiting) return (
    <section aria-label={heading} className="space-y-3" role="alert">
      <h3 className="side-heading">{heading}</h3>
      <p className="text-lg text-parchment">{tr('Du har en anteckning som inte är sparad.', 'You have a note that is not saved.')}</p>
      <p className="line-clamp-3 border-l-2 border-gold pl-3 text-lg text-parchment-dark">{comment}</p>
      <div className="flex flex-wrap gap-2">
        <Button className="h-11" autoFocus onClick={journal.keepDraft}>{tr('Behåll den', 'Keep it')}</Button>
        <Button variant="outline" className="h-11" onClick={journal.continueWaiting}>{tr('Kasta den och skriv ny', 'Discard it and write a new one')}</Button>
      </div>
    </section>
  )

  return (
    <section aria-label={heading ?? (entry ? tr('Ändra anteckning', 'Edit note') : tr('Ny anteckning', 'New note'))}>
      <form className="space-y-2" onKeyDown={onKey} onSubmit={(e) => { e.preventDefault(); void store() }}>
        {heading && <div className="flex flex-wrap items-center justify-between gap-x-3"><h3 className="side-heading">{heading}</h3>{permission}</div>}

        {who && (
          <fieldset id={`${id}-who`} className="space-y-1 pb-1">
            <legend className="sr-only">{tr('Vem får läsa?', 'Who may read it?')}</legend>
            <div className="flex flex-wrap gap-2">
              {(['private', 'shared'] as const).map((v) => {
                const { icon: Icon, label } = VISIBLE[v]
                return (
                  <label key={v} className={`flex min-h-11 cursor-pointer items-center gap-1.5 rounded-md border px-3 text-base has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-gold ${visibility === v ? 'border-gold text-parchment' : 'border-navy text-stone'}`}>
                    <input type="radio" name={`${id}-visibility`} className="sr-only" checked={visibility === v} onChange={() => set({ visibility: v })} />
                    <Icon className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />{tr(...label)}
                  </label>
                )
              })}
            </div>
            <p className="text-base text-stone">{tr(...about)}</p>
          </fieldset>
        )}

        <div ref={box} className="scroll-m-4 rounded-md border border-navy focus-within:border-gold">
          {input.quote && <blockquote className="mx-4 mt-3 max-h-32 overflow-y-auto whitespace-pre-line border-l-2 border-gold/60 pl-3 text-base italic leading-snug text-parchment-dark">{input.quote}</blockquote>}
          <textarea
            ref={text}
            rows={2}
            maxLength={8000}
            className="block min-h-[4.5rem] w-full resize-none bg-transparent px-4 pt-3 text-lg leading-snug text-parchment placeholder-stone outline-none"
            aria-label={input.quote ? tr('Din kommentar', 'Your comment') : tr('Anteckning', 'Note')}
            aria-autocomplete="list"
            aria-controls={options.length > 0 && !picking ? `${id}-list` : undefined}
            aria-activedescendant={options.length > 0 && !picking ? `${id}-${at}` : undefined}
            placeholder={input.quote ? tr('Din kommentar, om du vill', 'Your comment, if you like') : tr('Skriv något att minnas…', 'Write something to remember…')}
            value={comment}
            onSelect={(e) => setCaret(e.currentTarget.selectionStart)}
            onChange={(e) => { setCaret(e.target.selectionStart); setActive(0); set({ comment: e.target.value }) }}
          />
          <div className="flex flex-wrap items-end justify-between gap-2 p-3 pt-2">
            <ul className="flex min-w-0 flex-1 flex-wrap items-center gap-2" aria-label={tr('Kopplingar', 'Links')}>
              {chips.map(({ key, name, icon: Icon, remove }) => (
                <li key={key} className="min-w-0 max-w-full">
                  <span className="flex min-h-10 max-w-full items-center gap-2 rounded-md border border-navy pl-2.5 text-base text-parchment">
                    <Icon className="h-4 w-4 shrink-0" strokeWidth={1.5} aria-hidden="true" /><span className="truncate" title={name}>{name}</span>
                    <button type="button" onClick={() => { remove(); text.current?.focus() }} className="flex min-h-10 min-w-9 shrink-0 items-center justify-center rounded-md text-stone hover:text-gold focus-ring" aria-label={`${tr('Ta bort koppling', 'Remove link')}: ${name}`}><X className="h-4 w-4" aria-hidden="true" /></button>
                  </span>
                </li>
              ))}
              <li>
                <button type="button" aria-expanded={picking} onClick={() => { setPicking(!picking); setSearch(''); setActive(0); if (!picking) requestAnimationFrame(() => picker.current?.focus()) }} className={`${quiet} px-1`}>
                  <Plus className="h-4 w-4" aria-hidden="true" />{tr('Koppla', 'Link')}
                </button>
              </li>
            </ul>
            <button type="submit" disabled={empty || status === 'saving'} className="side-label inline-flex h-11 items-center gap-2 rounded-md bg-gold px-4 text-midnight hover:bg-gold-light focus-ring disabled:bg-navy disabled:text-stone">
              {tr('Spara', 'Save')}{status === 'saving' ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <CornerDownLeft className="h-4 w-4" aria-hidden="true" />}
            </button>
          </div>

          {(picking || options.length > 0) && (
            <div className="border-t border-navy">
              {picking ? (
                <input
                  ref={picker} type="text" role="combobox" autoComplete="off" value={search} maxLength={60}
                  aria-expanded={options.length > 0} aria-controls={`${id}-list`} aria-activedescendant={options.length > 0 ? `${id}-${at}` : undefined}
                  aria-label={tr('Koppla till person eller plats', 'Link to a person or place')} placeholder={tr('Namn på person eller plats', 'Name of a person or place')}
                  onChange={(e) => { setSearch(e.target.value); setActive(0) }}
                  className="min-h-11 w-full bg-transparent px-4 text-base text-parchment placeholder-stone outline-none"
                />
              ) : <p className="px-4 pt-2 text-sm text-stone">{mentioned.length > 0 ? tr('Koppla till', 'Link to') : tr('Koppla anteckningen till', 'Link the note to')}</p>}
              <div role="listbox" id={`${id}-list`} aria-label={tr('Namnförslag', 'Name suggestions')} className="max-h-60 overflow-y-auto overscroll-contain p-1">
                {options.map((x, i) => {
                  const Icon = x.kind === 'npc' ? User : MapPin
                  return (
                    <div key={x.id} id={`${id}-${i}`} role="option" aria-selected={i === at} onMouseDown={(e) => e.preventDefault()} onMouseMove={() => setActive(i)} onClick={() => link(x)}
                      className={`flex min-h-11 cursor-pointer items-center gap-2 rounded-md px-3 text-base text-parchment [overflow-wrap:anywhere] ${i === at ? 'bg-gold/15' : ''}`}>
                      <Icon className="h-4 w-4 shrink-0 text-gold" strokeWidth={1.5} aria-hidden="true" />{x.name}
                      {i === at && <CornerDownLeft className="ml-auto h-4 w-4 shrink-0 text-stone" aria-hidden="true" />}
                    </div>
                  )
                })}
              </div>
              {picking && options.length === 0 && <p className="px-4 pb-3 text-base text-stone">{all.length === 0 ? tr('Du känner inte till fler personer eller platser än.', 'You know of no more people or places yet.') : tr('Ingen du känner till heter så.', 'Nobody and nowhere you know has that name.')}</p>}
            </div>
          )}
        </div>

        {status === 'failed' && (
          <p role="alert" className="flex flex-wrap items-center gap-x-3 text-base text-blood-light">
            {tr('Kunde inte spara. Texten och kopplingarna finns kvar.', 'Could not save. The text and links are kept.')}
            <button type="submit" className="min-h-10 rounded-sm text-gold underline underline-offset-4 focus-ring">{tr('Försök igen', 'Try again')}</button>
          </p>
        )}

        <div className="flex flex-wrap items-center gap-x-5">
          {!heading && permission}
          <button type="button" onClick={() => setMore(!more)} aria-expanded={more} className={quiet}>
            {tr('Fler val', 'More choices')}<ChevronDown className={`h-4 w-4 transition-transform ${more ? 'rotate-180' : ''}`} aria-hidden="true" />
          </button>
          {onCancel ? <button type="button" className={quiet} onClick={() => { journal.putDraft(draftKey, null); onCancel() }}>{tr('Avbryt', 'Cancel')}</button>
            : draft && !empty && <button type="button" className={quiet} onClick={() => { journal.putDraft(draftKey, null); renew(crypto.randomUUID()); text.current?.focus() }}>{tr('Kasta utkastet', 'Discard the draft')}</button>}
        </div>

        {more && (
          <div className="space-y-3 pb-2">
            <div className="grid grid-cols-2 gap-3">
              <Labelled label={tr('Sort', 'Type')}>
                <select className={select} value={input.kind ?? 'note'} onChange={(e) => set({ kind: e.target.value as EntryKind })}>
                  {ENTRY_KINDS.map((k) => <option key={k} value={k}>{tr(...KINDS[k].label)}</option>)}
                </select>
              </Labelled>
              <Labelled label={tr('Hur säkert är det?', 'How certain is it?')}>
                <select className={select} value={input.certainty ?? ''} onChange={(e) => set({ certainty: (e.target.value || null) as Certainty | null })}>
                  <option value="">{tr('Inte angett', 'Not stated')}</option>
                  {CERTAINTIES.map((c) => <option key={c} value={c}>{tr(...CERTAIN[c].label)}</option>)}
                </select>
              </Labelled>
            </div>
            {input.quote && (
              <Labelled label={tr('Vem sa det?', 'Who said it?')}>
                <select className={select} value={input.speaker_npc_id ?? ''} onChange={(e) => set({ speaker_npc_id: e.target.value || null })}>
                  <option value="">{tr('Inte känt', 'Not known')}</option>
                  {speakers.map((n) => <option key={n.id} value={n.id}>{n.name}</option>)}
                </select>
              </Labelled>
            )}
            <Several
              label={tr('Koppla till uppdrag eller mål', 'Link to a quest or goal')} chosen={questIds} all={quests.map((q) => ({ id: q.id, name: q.title }))}
              onChange={(quest_ids) => set({ quest_ids })}
            />
            {input.certainty === 'conflicting' && (
              <Several
                label={tr('Säger emot en annan anteckning', 'Contradicts another note')} chosen={input.conflict_ids ?? []} all={others.map((e) => ({ id: e.id, name: summaryOf(e, 50) }))}
                onChange={(conflict_ids) => set({ conflict_ids })}
              />
            )}
            <div className="flex flex-wrap gap-x-5">
              <button type="button" aria-pressed={!!input.pinned} onClick={() => set({ pinned: !input.pinned })} className={`${quiet} ${input.pinned ? 'text-gold' : ''}`}>
                <Pin className={`h-4 w-4 ${input.pinned ? 'fill-current' : ''}`} strokeWidth={1.5} aria-hidden="true" />{input.pinned ? tr('Fäst överst', 'Pinned to the top') : tr('Fäst överst', 'Pin to the top')}
              </button>
              {entry && (
                <button type="button" onBlur={() => setSure(false)} className={`${quiet} ${sure ? 'text-blood-light' : ''}`}
                  onClick={() => { if (!sure) setSure(true); else void journal.remove(entry).then((gone) => { if (gone) { journal.putDraft(draftKey, null); onCancel?.() } }) }}>
                  <Trash2 className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />{sure ? tr('Ta bort anteckningen?', 'Delete the note?') : tr('Ta bort', 'Delete')}
                </button>
              )}
            </div>
          </div>
        )}
      </form>
    </section>
  )
}

function Labelled({ label, children }: { label: string; children: ReactNode }) {
  return <label className="block min-w-0 space-y-1 text-base text-stone"><span>{label}</span>{children}</label>
}

function Several({ label, chosen, all, onChange }: { label: string; chosen: string[]; all: { id: string; name: string }[]; onChange: (ids: string[]) => void }) {
  const tr = useTr()
  const left = all.filter((x) => !chosen.includes(x.id))
  const known = all.filter((x) => chosen.includes(x.id))
  if (all.length === 0) return null
  return (
    <div className="space-y-2">
      {known.map((x) => (
        <button key={x.id} type="button" onClick={() => onChange(chosen.filter((y) => y !== x.id))} aria-label={`${tr('Ta bort koppling', 'Remove link')}: ${x.name}`} className="mr-2 inline-flex min-h-10 max-w-full items-center gap-2 rounded-md border border-navy px-2.5 text-left text-base text-parchment hover:border-gold focus-ring">
          <span className="truncate">{x.name}</span><X className="h-4 w-4 shrink-0 text-stone" aria-hidden="true" />
        </button>
      ))}
      {left.length > 0 && (
        <select aria-label={label} className={select} value="" onChange={(e) => e.target.value && onChange([...chosen, e.target.value])}>
          <option value="">{label}</option>
          {left.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
        </select>
      )}
    </div>
  )
}
