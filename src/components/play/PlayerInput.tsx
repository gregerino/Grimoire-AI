import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { Dices, Loader2, NotebookPen, Send } from 'lucide-react'
import { MicButton } from '@/components/chat/MicButton'
import { Button } from '@/components/ui/Button'
import { useTr } from '@/lib/i18n'
import type { SttLanguage } from '@/hooks/useSpeechRecognition'

interface Props {
  /** False in games where the app holds the waiting roll itself. */
  manualRoll: boolean
  /** The game's own way to ask for a roll, behind the dice button. `close` hides it again. */
  rollRequest?: (close: () => void) => ReactNode
  input: string
  onInputChange: (value: string) => void
  onSend: () => void
  rollInput: string
  onRollInputChange: (value: string) => void
  onRollSend: () => void
  /** Rolls one d20 in the app. */
  onRollDie: () => void
  /** True while the die is in the air: the field waits with the number. */
  rolling: boolean
  /** The check the DM is waiting for, if any. */
  pendingRoll: string | null
  suggestions: string[]
  streaming: boolean
  /** Opens the note field. Missing when notes cannot be saved. */
  onNote?: () => void
  sttLang: SttLanguage
  onSttTranscript: (text: string) => void
}

const noop = () => {}

export function PlayerInput({
  manualRoll, rollRequest, input, onInputChange, onSend, rollInput, onRollInputChange, onRollSend, onRollDie, rolling, pendingRoll, suggestions, streaming, onNote, sttLang, onSttTranscript,
}: Props) {
  const tr = useTr()
  const field = useRef<HTMLTextAreaElement>(null)
  const [rollOpen, setRollOpen] = useState(false)
  const [listening, setListening] = useState(false)
  /** A suggestion waiting for an answer because there is already a draft. */
  const [conflict, setConflict] = useState<string | null>(null)
  const showRoll = manualRoll && (rollOpen || !!pendingRoll || !!rollInput)
  const showRequest = !!rollRequest && rollOpen

  // Size follows the text however it got there: typing, voice or a suggestion.
  useEffect(() => {
    const el = field.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight + 2, 180)}px`
  }, [input])

  // Give the field back after a reply, unless the player moved on to something
  // else. Skipped on touch screens, where it would open the keyboard.
  const wasStreaming = useRef(streaming)
  useEffect(() => {
    const finished = wasStreaming.current && !streaming
    wasStreaming.current = streaming
    const idle = !document.activeElement || document.activeElement === document.body
    if (finished && idle && window.matchMedia('(pointer: fine)').matches) field.current?.focus()
  }, [streaming])

  const sendOnEnter = (send: () => void) => (e: KeyboardEvent) => {
    if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing) return
    e.preventDefault()
    send()
  }

  const use = (text: string) => {
    onInputChange(text)
    setConflict(null)
    field.current?.focus()
  }

  return (
    <div className="@container shrink-0 border-t border-navy/70 bg-midnight/95 px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 md:px-10">
      <div className="max-w-[44rem] space-y-2.5">
        {conflict ? (
          <div className="flex flex-wrap items-center gap-2 text-sm text-parchment" role="alertdialog" aria-label={tr('Du har redan ett utkast', 'You already have a draft')}>
            <span>{tr(`Byta ut ditt utkast mot ”${conflict}”?`, `Replace your draft with “${conflict}”?`)}</span>
            <Button size="sm" variant="outline" onClick={() => use(conflict)}>{tr('Byt ut', 'Replace')}</Button>
            <Button size="sm" variant="ghost" autoFocus onClick={() => { setConflict(null); field.current?.focus() }}>{tr('Behåll mitt', 'Keep mine')}</Button>
          </div>
        ) : suggestions.length > 0 && !streaming && (
          <ul className="flex flex-wrap gap-2" aria-label={tr('Förslag att utgå från', 'Ideas to start from')}>
            {suggestions.map((text) => (
              <li key={text}>
                <button
                  onClick={() => (input.trim() && input.trim() !== text ? setConflict(text) : use(text))}
                  className="rounded-md border border-gold/35 px-3 py-1.5 text-left text-sm text-parchment transition-colors hover:border-gold hover:bg-gold/10 focus-ring"
                >
                  {text}
                </button>
              </li>
            ))}
          </ul>
        )}

        {showRoll && (
          <div className="flex flex-wrap items-center gap-2">
            <label htmlFor="roll" className="text-sm text-parchment">
              {pendingRoll
                ? tr(`Slå: ${pendingRoll}`, `Roll: ${pendingRoll}`)
                : tr('Slag eller färdighet', 'Roll or skill')}
            </label>
            <input
              id="roll"
              value={rolling ? '' : rollInput}
              onChange={(e) => onRollInputChange(e.target.value)}
              onKeyDown={sendOnEnter(() => { if (!rolling) onRollSend() })}
              placeholder={rolling ? tr('Tärningen rullar…', 'The die is rolling…') : tr('Resultat 1–30', 'Result 1–30')}
              className="min-w-0 flex-1 basis-28 rounded-md border border-navy bg-dark-navy px-3 py-1.5 text-base text-parchment placeholder-mist focus-ring"
            />
            <Button size="sm" variant="ghost" disabled={rolling} onClick={onRollDie}>
              {tr('Slå T20', 'Roll d20')}
            </Button>
            <Button size="sm" variant="outline" onClick={onRollSend} disabled={!rollInput.trim() || streaming || rolling}>
              {tr('Skicka slaget', 'Send roll')}
            </Button>
          </div>
        )}

        {showRequest && rollRequest(() => setRollOpen(false))}

        <div className="flex items-end gap-2">
          <textarea
            ref={field}
            id="say"
            value={input}
            onChange={(e) => onInputChange(e.target.value)}
            onKeyDown={sendOnEnter(onSend)}
            placeholder={tr('Skriv vad du gör…', 'Write what you do…')}
            aria-label={tr('Vad gör du?', 'What do you do?')}
            rows={1}
            className={`min-w-0 flex-1 resize-none rounded-lg border bg-dark-navy px-4 py-2.5 font-body text-lg leading-snug text-parchment placeholder-mist transition-colors placeholder:overflow-hidden placeholder:text-ellipsis placeholder:whitespace-nowrap focus-ring ${
              listening ? 'border-blood-light' : 'border-navy hover:border-dusk'
            }`}
          />
          {onNote && <button
            onClick={onNote}
            aria-label={tr('Anteckna', 'Take a note')}
            title={tr('Anteckna', 'Take a note')}
            className="flex h-11 w-11 shrink-0 items-center justify-center gap-2 rounded-lg border border-navy bg-dark-navy text-stone transition-colors hover:text-gold focus-ring @2xl:w-auto @2xl:px-3"
          >
            <NotebookPen className="h-5 w-5" strokeWidth={1.5} aria-hidden="true" /><span className="hidden text-sm @2xl:inline">{tr('Anteckna', 'Take a note')}</span>
          </button>}
          {(manualRoll || rollRequest) && <button
            onClick={() => setRollOpen((v) => !v)}
            aria-label={rollRequest ? tr('Begär ett slag', 'Ask for a check') : tr('Tärningsslag', 'Dice roll')}
            aria-expanded={showRoll || showRequest}
            className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border transition-colors focus-ring ${
              showRoll || showRequest ? 'border-gold/60 text-gold' : 'border-navy bg-dark-navy text-stone hover:text-gold'
            }`}
          >
            <Dices className="h-5 w-5" strokeWidth={1.5} aria-hidden="true" />
          </button>}
          <MicButton lang={sttLang} disabled={streaming} onTranscript={onSttTranscript} onInterim={noop} onListeningChange={setListening} />
          <button
            onClick={onSend}
            disabled={!input.trim() || streaming}
            aria-label={tr('Skicka', 'Send')}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-gold text-dark-navy transition-colors hover:bg-gold-light disabled:bg-navy disabled:text-mist focus-ring"
          >
            {streaming ? <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" /> : <Send className="h-5 w-5" strokeWidth={1.5} aria-hidden="true" />}
          </button>
        </div>
      </div>
    </div>
  )
}
