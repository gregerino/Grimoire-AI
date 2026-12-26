import { useDateFormat, useTr } from '@/lib/i18n'
import { openingExcerpt } from '@/lib/narrative'
import type { Session } from '@/types/database'

interface Props {
  sessions: Session[]
  currentId?: string | null
  onRead: (sessionId: string) => void
}

/** Table of contents, latest chapter first. */
export function ChapterList({ sessions, currentId, onRead }: Props) {
  const tr = useTr()
  const dates = useDateFormat()
  const chapters = sessions.filter((s) => s.ended_at)

  if (chapters.length === 0) {
    return (
      <p className="py-6 font-body text-lg text-stone">
        {tr('Dagboken är tom. Det första kapitlet skrivs när du avslutar en session.', 'The diary is empty. The first chapter is written when you end a session.')}
      </p>
    )
  }

  return (
    <ol className="-mt-3 divide-y divide-gold/15">
      {chapters.map((session, i) => {
        const number = chapters.length - i
        const ingress = openingExcerpt(session.summary)
        return (
          <li key={session.id}>
            <button
              onClick={() => onRead(session.id)}
              aria-current={currentId === session.id ? 'page' : undefined}
              className={`group w-full rounded-sm py-5 text-left focus-ring ${currentId === session.id ? 'border-l-2 border-gold pl-4' : ''}`}
            >
              <span className="block text-sm text-stone">
                {tr('Kapitel', 'Chapter')} {number} · {dates.long(session.started_at)}
              </span>
              <span className="mt-0.5 block font-display text-xl leading-snug text-parchment [overflow-wrap:anywhere] group-hover:text-gold">
                {session.title || `${tr('Session', 'Session')} ${number}`}
              </span>
              <span className={`mt-1.5 block font-body text-base leading-normal ${ingress ? 'text-parchment-dark' : 'text-stone'}`}>
                {ingress ?? tr('Inget dagboksinlägg skrevs. Samtalet finns kvar.', 'No diary entry was written. The conversation is kept.')}
              </span>
            </button>
          </li>
        )
      })}
    </ol>
  )
}
