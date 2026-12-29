import { useCallback, useEffect, useImperativeHandle, useRef, type Ref } from 'react'
import { Dices, Loader2, Volume2 } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Markdown } from '@/components/chat/Markdown'
import { ChangesList } from '@/components/journal/ChangesList'
import { MessageMenu } from '@/components/journal/MessageMenu'
import type { LogEntry } from '@/games/last-standing/view'
import type { DiaryLink, LinkIndex } from '@/lib/diary'
import { useTr } from '@/lib/i18n'
import type { Source } from '@/lib/journal'
import { parseDiceDisplay } from '@/lib/narrative'
import { quotable, showSource, type Shown } from '@/lib/passage'
import type { PlayMessage } from '@/hooks/usePlaySession'

/** Where the player was reading: a message and how far into it. Null means at the end. */
export type ReadingPosition = { messageId: string; offset: number } | null
export interface StoryHandle {
  position: () => ReadingPosition
  restore: (position: ReadingPosition) => void
  /** Null when the message is not here. */
  show: (source: Source) => Shown | null
}

interface Props {
  ref?: Ref<StoryHandle>
  sessionId: string | null
  /** Where to begin when the page opens. */
  startAt: ReadingPosition
  onPosition: (position: ReadingPosition) => void
  messages: PlayMessage[]
  streaming: boolean
  characterName: string | null
  speechEnabled: boolean
  onSpeak: (text: string) => void
  waitingForLateReply: boolean
  unanswered: boolean
  onRetry: () => void
  /** Known people and places, which become links. */
  names: LinkIndex
  onOpenName: (link: DiaryLink) => void
}

const nearEnd = (el: HTMLElement) => el.scrollHeight - el.scrollTop - el.clientHeight < 80

export function NarrativePanel({ ref, sessionId, startAt, onPosition, messages, streaming, characterName, speechEnabled, onSpeak, waitingForLateReply, unanswered, onRetry, names, onOpenName }: Props) {
  const tr = useTr()
  const scroller = useRef<HTMLDivElement>(null)
  const atBottom = useRef(true)
  const count = useRef(0)

  const position = useCallback((): ReadingPosition => {
    const el = scroller.current
    if (!el || atBottom.current) return null
    const top = el.getBoundingClientRect().top
    for (const item of el.querySelectorAll<HTMLElement>('[data-item]')) {
      const box = item.getBoundingClientRect()
      if (box.bottom > top) return { messageId: item.dataset.item!, offset: Math.round(top - box.top) }
    }
    return null
  }, [])
  const restore = useCallback((to: ReadingPosition) => {
    const el = scroller.current
    if (!el) return
    const item = to && el.querySelector<HTMLElement>(`[data-item="${CSS.escape(to.messageId)}"]`)
    if (to && item) el.scrollTop += item.getBoundingClientRect().top - el.getBoundingClientRect().top + to.offset
    else el.scrollTop = el.scrollHeight
  }, [])
  useImperativeHandle(ref, () => ({
    position, restore,
    show: (source) => {
      const root = scroller.current?.querySelector<HTMLElement>(`[data-quotable][data-message="${CSS.escape(source.messageId ?? '')}"]`)
      return root ? showSource(root, source) : null
    },
  }), [position, restore])
  const report = useRef(onPosition)
  useEffect(() => { report.current = onPosition })
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  useEffect(() => () => clearTimeout(timer.current), [])

  // A new message scrolls into view. Streaming text does not move the page, so
  // the player can read at their own pace.
  useEffect(() => {
    const el = scroller.current
    if (!el) return
    if (messages.length === count.current) {
      // A reply that grew past the edge: the reader is at its start, not at the end.
      atBottom.current = nearEnd(el)
      return
    }
    const firstPaint = count.current === 0
    count.current = messages.length
    if (firstPaint && startAt) restore(startAt)
    else if (messages[messages.length - 1]?.role === 'user' || firstPaint || atBottom.current) {
      el.scrollTo({ top: el.scrollHeight, behavior: firstPaint ? 'auto' : 'smooth' })
    }
  }, [messages, startAt, restore])

  // Keep the latest line visible when the keyboard or a panel changes the size.
  useEffect(() => {
    const el = scroller.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(() => {
      if (atBottom.current) el.scrollTop = el.scrollHeight
    })
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  const last = messages[messages.length - 1]
  const source = (message: PlayMessage) => (message.saved && sessionId ? quotable({ kind: 'message', sessionId, messageId: message.id }) : {})

  return (
    <div
      ref={scroller}
      onScroll={(e) => {
        const el = e.currentTarget
        atBottom.current = nearEnd(el)
        clearTimeout(timer.current)
        timer.current = setTimeout(() => report.current(position()), 300)
      }}
      data-scroller
      tabIndex={0}
      className="flex-1 overflow-y-auto overscroll-contain px-5 py-6 outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-gold/50 md:px-10 md:py-8"
      role="log"
      aria-busy={streaming}
      aria-label={tr('Berättelsen', 'The story')}
    >
      <div className="prose-narrative space-y-6">
        {messages.map((message) => {
          if (message.role === 'assistant') {
            const isStreaming = streaming && message === last
            return (
              <div key={message.key ?? message.id} data-item={message.id} className="group relative">
                <div {...(isStreaming ? {} : source(message))}><Markdown text={message.content} names={isStreaming ? undefined : names} onOpenName={onOpenName} /></div>
                {!!message.mechanics?.length && <Mechanics entries={message.mechanics} />}
                {!!message.changes?.length && <ChangesList changes={message.changes} />}
                <div className="flex flex-wrap items-start gap-x-5">
                {speechEnabled && message.content && !isStreaming && (
                  <button
                    onClick={() => onSpeak(message.content)}
                    className="inline-flex min-h-9 items-center gap-1.5 rounded-md font-ui text-sm text-stone hover:text-gold focus-ring"
                  >
                    <Volume2 className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
                    {tr('Läs upp', 'Read aloud')}
                  </button>
                )}
                {message.saved && !isStreaming && <MessageMenu messageId={message.id} latest={message === last} />}
                </div>
              </div>
            )
          }

          const roll = parseDiceDisplay(message.content)
          if (roll != null) {
            return (
              <p key={message.id} data-item={message.id} className="flex items-center gap-2 font-ui text-base text-stone">
                <Dices className="h-5 w-5 text-gold" strokeWidth={1.5} aria-hidden="true" />
                {tr('Ditt slag:', 'Your roll:')} <strong className="font-semibold text-parchment">{roll}</strong>
              </p>
            )
          }
          return (
            <div key={message.id} data-item={message.id} className="border-l-2 border-gold/60 pl-4">
              <span className="block font-ui text-sm font-semibold text-gold">{characterName || tr('Du', 'You')}</span>
              <p className="whitespace-pre-wrap" {...source(message)}>{message.content}</p>
            </div>
          )
        })}

        {(waitingForLateReply || (streaming && last?.role === 'user')) && (
          <p className="flex items-center gap-2 font-ui text-base text-stone" role="status">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            {tr('Berättaren funderar', 'The storyteller is thinking')}
          </p>
        )}
        {unanswered && (
          <div className="flex flex-wrap items-center gap-3 font-ui text-base text-stone" role="status">
            {tr('Du har inte fått något svar än.', 'You have not had an answer yet.')}
            <Button size="sm" variant="outline" onClick={onRetry}>{tr('Hämta svaret', 'Get the answer')}</Button>
          </div>
        )}
      </div>
    </div>
  )
}

/** The saved rolls and rules behind a piece of the story. */
function Mechanics({ entries }: { entries: LogEntry[] }) {
  const tr = useTr()
  return (
    <details className="mt-2 font-ui text-base text-stone">
      <summary className="inline-block cursor-pointer rounded-sm text-sm underline decoration-gold/50 underline-offset-4 hover:text-parchment focus-ring">{tr('Så avgjordes det', 'How it was decided')}</summary>
      <ul className="mt-2 space-y-2 border-l border-navy pl-4">
        {entries.map((entry) => (
          <li key={entry.id}>
            <span className="text-parchment">{tr(...entry.title)}</span>
            {entry.outcome && <span className="tabular-nums"> · {tr('tärningar', 'dice')} {entry.outcome.naturals.join(', ')}, {tr('totalt', 'total')} {entry.outcome.total}</span>}
            {entry.facts.map((fact, i) => (
              <span key={i} className="block text-sm">{tr(...fact.text)} {fact.calc && <span className="tabular-nums">{fact.calc}</span>}{fact.page != null && ` ${tr('s.', 'p.')} ${fact.page}`}</span>
            ))}
          </li>
        ))}
      </ul>
    </details>
  )
}
