import { useEffect, useMemo, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, Dices, Download, Target, Volume2, X } from 'lucide-react'
import { Markdown } from '@/components/chat/Markdown'
import { Button } from '@/components/ui/Button'
import { BookDivider } from '@/components/ui/Ornament'
import { getMessages, listThreads } from '@/lib/api'
import { exportChapterPdf } from '@/lib/chapter-pdf'
import { buildLinkIndex, happenedDuring, linkNames, type DiaryLink } from '@/lib/diary'
import { useDateFormat, useTr } from '@/lib/i18n'
import { cleanNarrative, parseDiceDisplay, toPlainText } from '@/lib/narrative'
import { supabase } from '@/lib/supabase'
import type { Campaign, InventoryItem, Npc, PlayerThread, Session, WorldLocation } from '@/types/database'

interface Props {
  campaign: Campaign
  session: Session
  number: number
  onClose: () => void
  onPrevious?: () => void
  onNext?: () => void
  onOpenNpc: (id: string) => void
  onOpenLocation: (id: string) => void
  onOpenChapter: (sessionId: string) => void
  /** Receives the selected words, or an empty text. */
  onAddGoal: (text: string) => void
  onSpeak?: (text: string) => void
}

interface Transcript {
  id: string
  role: 'user' | 'assistant'
  content: string
}

interface Surroundings {
  npcs: Npc[]
  locations: WorldLocation[]
  finds: InventoryItem[]
  threads: PlayerThread[]
}

const NOTHING: Surroundings = { npcs: [], locations: [], finds: [], threads: [] }

const iconButton = 'rounded-md p-2 text-stone transition-colors hover:text-parchment focus-ring disabled:opacity-40'

/** Reads one chapter. Only ever reads: the game stays where it was. */
export function ChapterReader({
  campaign, session, number, onClose, onPrevious, onNext, onOpenNpc, onOpenLocation, onOpenChapter, onAddGoal, onSpeak,
}: Props) {
  const tr = useTr()
  const dates = useDateFormat()
  const [around, setAround] = useState<Surroundings>(NOTHING)
  const [transcript, setTranscript] = useState<Transcript[] | null>(null)
  const [transcriptState, setTranscriptState] = useState<'closed' | 'loading' | 'open' | 'failed'>('closed')
  const heading = useRef<HTMLHeadingElement>(null)
  const body = useRef<HTMLDivElement>(null)
  const title = session.title || `${tr('Session', 'Session')} ${number}`

  useEffect(() => {
    heading.current?.focus()
  }, [])

  useEffect(() => {
    let current = true
    const ofCampaign = (table: string) => supabase.from(table).select('*').eq('campaign_id', campaign.id)
    // The chapter is readable without any of this, so failures leave it out.
    void Promise.all([
      ofCampaign('npcs'), ofCampaign('world_locations'), ofCampaign('inventory_items'), listThreads(campaign.id).catch(() => []),
    ]).then(([npcs, locations, items, threads]) => {
      if (!current) return
      setAround({
        npcs: (npcs.data ?? []) as Npc[],
        locations: ((locations.data ?? []) as WorldLocation[]).filter((l) => l.discovered),
        finds: ((items.data ?? []) as InventoryItem[]).filter((i) => happenedDuring(i.created_at, session)),
        threads,
      })
    })
    return () => { current = false }
  }, [campaign.id, session])

  const paragraphs = useMemo(() => {
    const index = buildLinkIndex(around.npcs, around.locations)
    return toPlainText(session.summary ?? '').split(/\n+/).filter(Boolean).map((text) => linkNames(text, index))
  }, [session.summary, around])

  const newPlaces = around.locations.filter((l) => happenedDuring(l.created_at, session))
  const made = around.threads.filter((t) => t.session_id === session.id)
  const settled = around.threads.filter((t) => t.resolved_session_id === session.id && t.session_id !== session.id)
  const follow = (link: DiaryLink) => (link.kind === 'npc' ? onOpenNpc(link.id) : onOpenLocation(link.id))

  const loadTranscript = async (): Promise<Transcript[]> => {
    if (transcript) return transcript
    const { messages } = (await getMessages(session.id)) as { messages: Transcript[] }
    const cleaned = messages.map((m) => ({ ...m, content: m.role === 'assistant' ? cleanNarrative(m.content) : m.content }))
    setTranscript(cleaned)
    return cleaned
  }

  const toggleTranscript = async () => {
    if (transcriptState === 'open') return setTranscriptState('closed')
    setTranscriptState('loading')
    try {
      await loadTranscript()
      setTranscriptState('open')
    } catch {
      setTranscriptState('failed')
    }
  }

  const exportPdf = async () => {
    try {
      const messages = await loadTranscript()
      await exportChapterPdf({ title, date: dates.long(session.started_at), summary: session.summary, messages, characterName: campaign.character_name }, tr)
    } catch {
      setTranscriptState('failed')
    }
  }

  const addGoal = () => {
    const selection = window.getSelection()
    const inside = selection?.anchorNode && body.current?.contains(selection.anchorNode)
    onAddGoal(inside ? selection.toString().replace(/\s+/g, ' ').trim().slice(0, 140) : '')
  }

  const kindLabel: Record<PlayerThread['kind'], string> = {
    promise: tr('Löfte', 'Promise'),
    debt: tr('Skuld', 'Debt'),
    decision: tr('Beslut', 'Decision'),
    world: tr('I världen', 'In the world'),
  }

  return (
    <article
      className="@container flex min-h-0 flex-1 flex-col bg-midnight"
      aria-labelledby="chapter-title"
      onKeyDown={(e) => { if (e.key === 'Escape') onClose() }}
    >
      <div className="flex shrink-0 items-center gap-1 border-b border-navy/70 px-3 py-1.5 md:px-6">
        <button onClick={onPrevious} disabled={!onPrevious} className={iconButton} aria-label={tr('Föregående kapitel', 'Previous chapter')}>
          <ChevronLeft className="h-5 w-5" strokeWidth={1.5} aria-hidden="true" />
        </button>
        <button onClick={onNext} disabled={!onNext} className={iconButton} aria-label={tr('Nästa kapitel', 'Next chapter')}>
          <ChevronRight className="h-5 w-5" strokeWidth={1.5} aria-hidden="true" />
        </button>
        <span className="flex-1" />
        {onSpeak && session.summary && (
          <button onClick={() => onSpeak(session.summary!)} className={iconButton} aria-label={tr('Läs upp kapitlet', 'Read the chapter aloud')}>
            <Volume2 className="h-5 w-5" strokeWidth={1.5} aria-hidden="true" />
          </button>
        )}
        {/* Keeps the selected words selected when the button is pressed. */}
        <button onMouseDown={(e) => e.preventDefault()} onClick={addGoal} className={iconButton} aria-label={tr('Gör markerad text till ett personligt mål', 'Make the selected text a personal goal')} title={tr('Gör markerad text till ett personligt mål', 'Make the selected text a personal goal')}>
          <Target className="h-5 w-5" strokeWidth={1.5} aria-hidden="true" />
        </button>
        <button onClick={() => void exportPdf()} className={iconButton} aria-label={tr('Spara som PDF', 'Save as PDF')}>
          <Download className="h-5 w-5" strokeWidth={1.5} aria-hidden="true" />
        </button>
        <Button size="sm" variant="outline" onClick={onClose} icon={<X className="h-4 w-4" aria-hidden="true" />}>
          {tr('Till spelet', 'Back to the game')}
        </Button>
      </div>

      <div className="flex-1 overflow-y-auto overscroll-contain px-5 py-8 md:px-10 md:py-12" tabIndex={0} aria-label={title} role="region">
        <div className="mx-auto grid max-w-[62rem] gap-x-14 @min-[56rem]:grid-cols-[minmax(0,1fr)_14rem]">
          <header className="prose-narrative @min-[56rem]:col-span-2">
            <p className="font-ui text-base text-stone">{tr('Kapitel', 'Chapter')} {number} · {dates.long(session.started_at)}</p>
            <h1 id="chapter-title" ref={heading} tabIndex={-1} className="mt-1 font-display text-3xl leading-tight outline-none md:text-4xl">{title}</h1>
            <BookDivider className="my-6" />
          </header>

          <div ref={body} className="prose-narrative min-w-0 space-y-5">
            {paragraphs.map((segments, i) => (
              <p key={i}>
                {segments.map((segment, j) =>
                  segment.link ? (
                    <button
                      key={j}
                      onClick={() => follow(segment.link!)}
                      className="rounded-sm underline decoration-gold/60 decoration-1 underline-offset-4 hover:text-gold focus-ring"
                    >
                      {segment.text}
                    </button>
                  ) : segment.text,
                )}
              </p>
            ))}
            {paragraphs.length === 0 && (
              <p className="text-stone">{tr('Inget dagboksinlägg skrevs för den här sessionen. Samtalet finns kvar nedan.', 'No diary entry was written for this session. The conversation is kept below.')}</p>
            )}
          </div>

          {(made.length > 0 || settled.length > 0) && (
            <aside className="mt-10 space-y-5 border-t border-gold/20 pt-6 text-base @min-[56rem]:mt-1 @min-[56rem]:border-l @min-[56rem]:border-t-0 @min-[56rem]:pl-6 @min-[56rem]:pt-0" aria-label={tr('Viktiga beslut', 'Important decisions')}>
              {made.map((thread) => (
                <div key={thread.id}>
                  <p className="text-sm font-semibold text-gold">{kindLabel[thread.kind]}</p>
                  <p className="font-body text-lg leading-snug text-parchment">{thread.summary}</p>
                  {thread.outcome && (
                    <p className="mt-1 text-stone">
                      {tr('Så gick det:', 'What came of it:')} {thread.outcome}{' '}
                      {thread.resolved_session_id && thread.resolved_session_id !== session.id && (
                        <button onClick={() => onOpenChapter(thread.resolved_session_id!)} className="rounded-sm text-gold underline underline-offset-4 focus-ring">
                          {tr('Läs kapitlet', 'Read the chapter')}
                        </button>
                      )}
                    </p>
                  )}
                </div>
              ))}
              {settled.map((thread) => (
                <div key={thread.id}>
                  <p className="text-sm font-semibold text-gold">{tr('Följd av ett tidigare val', 'From an earlier choice')}</p>
                  <p className="font-body text-lg leading-snug text-parchment">{thread.outcome || thread.summary}</p>
                  {thread.session_id && (
                    <button onClick={() => onOpenChapter(thread.session_id!)} className="mt-1 rounded-sm text-gold underline underline-offset-4 focus-ring">
                      {tr('Där det började', 'Where it began')}
                    </button>
                  )}
                </div>
              ))}
            </aside>
          )}

          <div className="mt-10 max-w-[44rem] space-y-8 @min-[56rem]:col-span-2">
            {around.finds.length > 0 && (
              <section aria-labelledby="finds">
                <h2 id="finds" className="font-display text-xl text-parchment">{tr('Fynd', 'Finds')}</h2>
                <ul className="mt-2 divide-y divide-gold/15 border-y border-gold/15">
                  {around.finds.map((item) => (
                    <li key={item.id} className="py-3">
                      <p className="font-body text-lg text-parchment">{item.name}{item.quantity > 1 && ` × ${item.quantity}`}</p>
                      {item.description && <p className="whitespace-pre-line font-body text-lg leading-normal text-parchment-dark">{item.description}</p>}
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {newPlaces.length > 0 && (
              <section aria-labelledby="new-places">
                <h2 id="new-places" className="font-display text-xl text-parchment">{tr('Nya platser', 'New places')}</h2>
                <ul className="mt-2 flex flex-wrap gap-x-5 gap-y-1">
                  {newPlaces.map((place) => (
                    <li key={place.id}>
                      <button onClick={() => onOpenLocation(place.id)} className="rounded-sm font-body text-lg text-parchment underline decoration-gold/60 decoration-1 underline-offset-4 hover:text-gold focus-ring">
                        {place.name}
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            <section>
              <Button variant="ghost" className="-ml-4" onClick={() => void toggleTranscript()} aria-expanded={transcriptState === 'open'} loading={transcriptState === 'loading'}>
                {transcriptState === 'open' ? tr('Dölj samtalet', 'Hide the conversation') : tr('Visa hela samtalet', 'Show the whole conversation')}
              </Button>
              {transcriptState === 'failed' && (
                <p role="alert" className="text-blood-light">{tr('Samtalet kunde inte hämtas. Försök igen.', 'The conversation could not be loaded. Try again.')}</p>
              )}
              {transcriptState === 'open' && transcript && (
                <div className="prose-narrative mt-4 space-y-5">
                  {transcript.length === 0 && <p className="text-stone">{tr('Inga repliker sparades.', 'Nothing was saved.')}</p>}
                  {transcript.map((message) => {
                    if (message.role === 'assistant') return <Markdown key={message.id} text={message.content} />
                    const roll = parseDiceDisplay(message.content)
                    return roll == null ? (
                      <div key={message.id} className="border-l-2 border-gold/60 pl-4">
                        <span className="block font-ui text-sm font-semibold text-gold">{campaign.character_name || tr('Du', 'You')}</span>
                        <p className="whitespace-pre-wrap">{message.content}</p>
                      </div>
                    ) : (
                      <p key={message.id} className="flex items-center gap-2 font-ui text-base text-stone">
                        <Dices className="h-5 w-5 text-gold" strokeWidth={1.5} aria-hidden="true" /> {tr('Ditt slag:', 'Your roll:')} {roll}
                      </p>
                    )
                  })}
                </div>
              )}
            </section>
          </div>
        </div>
      </div>
    </article>
  )
}
