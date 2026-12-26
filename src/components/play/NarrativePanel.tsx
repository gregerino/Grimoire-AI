import { useEffect, useRef } from 'react'
import { Dices, Loader2, Volume2 } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Markdown } from '@/components/chat/Markdown'
import { useTr } from '@/lib/i18n'
import { parseDiceDisplay } from '@/lib/narrative'
import type { PlayMessage } from '@/hooks/usePlaySession'

interface Props {
  messages: PlayMessage[]
  streaming: boolean
  characterName: string | null
  speechEnabled: boolean
  onSpeak: (text: string) => void
  waitingForLateReply: boolean
  unanswered: boolean
  onRetry: () => void
}

export function NarrativePanel({ messages, streaming, characterName, speechEnabled, onSpeak, waitingForLateReply, unanswered, onRetry }: Props) {
  const tr = useTr()
  const scroller = useRef<HTMLDivElement>(null)
  const atBottom = useRef(true)
  const count = useRef(0)

  // A new message scrolls into view. Streaming text does not move the page, so
  // the player can read at their own pace.
  useEffect(() => {
    const el = scroller.current
    if (!el || messages.length === count.current) return
    const firstPaint = count.current === 0
    count.current = messages.length
    if (messages[messages.length - 1]?.role === 'user' || firstPaint || atBottom.current) {
      el.scrollTo({ top: el.scrollHeight, behavior: firstPaint ? 'auto' : 'smooth' })
    }
  }, [messages])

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

  return (
    <div
      ref={scroller}
      onScroll={(e) => {
        const el = e.currentTarget
        atBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80
      }}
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
              <div key={message.id} className="group relative">
                <Markdown text={message.content} />
                {speechEnabled && message.content && !isStreaming && (
                  <button
                    onClick={() => onSpeak(message.content)}
                    className="mt-1 inline-flex items-center gap-1.5 rounded-md py-1 font-ui text-sm text-stone hover:text-gold focus-ring"
                  >
                    <Volume2 className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
                    {tr('Läs upp', 'Read aloud')}
                  </button>
                )}
              </div>
            )
          }

          const roll = parseDiceDisplay(message.content)
          if (roll != null) {
            return (
              <p key={message.id} className="flex items-center gap-2 font-ui text-base text-stone">
                <Dices className="h-5 w-5 text-gold" strokeWidth={1.5} aria-hidden="true" />
                {tr('Ditt slag:', 'Your roll:')} <strong className="font-semibold text-parchment">{roll}</strong>
              </p>
            )
          }
          return (
            <div key={message.id} className="border-l-2 border-gold/60 pl-4">
              <span className="block font-ui text-sm font-semibold text-gold">{characterName || tr('Du', 'You')}</span>
              <p className="whitespace-pre-wrap">{message.content}</p>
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
