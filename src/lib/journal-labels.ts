import { Check, CircleHelp, GitFork, Lightbulb, Lock, MessageCircle, NotebookPen, Quote, Route, Search, Share2, type LucideIcon } from 'lucide-react'
import type { Certainty, EntryKind, JournalEntry, Visibility } from './journal'
import { TIME_NAMES, type Tr } from './i18n'
import { getWorldTime } from '@/stores/timeStore'

type Named = { icon: LucideIcon; label: [sv: string, en: string] }

export const KINDS: Record<EntryKind, Named & { plural: [sv: string, en: string] }> = {
  note: { icon: NotebookPen, label: ['Egen anteckning', 'Own note'], plural: ['Egna anteckningar', 'Own notes'] },
  clue: { icon: Search, label: ['Ledtråd', 'Clue'], plural: ['Ledtrådar', 'Clues'] },
  theory: { icon: Lightbulb, label: ['Teori', 'Theory'], plural: ['Teorier', 'Theories'] },
  plan: { icon: Route, label: ['Plan', 'Plan'], plural: ['Planer', 'Plans'] },
  quote: { icon: Quote, label: ['Citat', 'Quote'], plural: ['Citat', 'Quotes'] },
}

/** Always shown as a symbol and a word together. */
export const CERTAIN: Record<Certainty, Named> = {
  confirmed: { icon: Check, label: ['Bekräftat', 'Confirmed'] },
  rumor: { icon: MessageCircle, label: ['Rykte', 'Rumor'] },
  theory: { icon: CircleHelp, label: ['Egen teori', 'Own theory'] },
  conflicting: { icon: GitFork, label: ['Motstridiga uppgifter', 'Conflicting accounts'] },
}

export const VISIBLE: Record<Visibility, Named & { about: [sv: string, en: string] }> = {
  private: { icon: Lock, label: ['Bara jag', 'Only me'], about: ['Spelledaren får aldrig läsa anteckningen.', 'The game master never gets to read the note.'] },
  shared: {
    icon: Share2, label: ['Delad med spelledaren', 'Shared with the game master'],
    about: [
      'Spelledaren kan läsa anteckningen när den passar i scenen. Den räknas som dina tankar, inte som fakta. Du kan ta tillbaka den, och då följer den inte med i kommande svar. Det som redan har berättats ändras inte.',
      'The game master may read the note when it fits the scene. It counts as your thoughts, not as facts. You can take it back, and then it is left out of coming replies. What has already been told does not change.',
    ],
  },
}

export const dayLabel = (day: number, hour: number | null, tr: Tr) =>
  [`${tr('Dag', 'Day')} ${day}`, hour != null && tr(...TIME_NAMES[getWorldTime(day, hour).timeOfDay]).toLowerCase()].filter(Boolean).join(', ')

export const summaryOf = (e: JournalEntry, max = 60) => {
  const text = (e.comment.trim() || e.quote || '').replace(/\s+/g, ' ')
  return text.length > max ? `${text.slice(0, max).trimEnd()}…` : text
}
