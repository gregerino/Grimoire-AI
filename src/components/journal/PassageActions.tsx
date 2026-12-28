import { Lightbulb, NotebookPen, Pin, Target, User, type LucideIcon } from 'lucide-react'
import { useJournal } from '@/hooks/useJournal'
import { useTr } from '@/lib/i18n'
import type { Passage } from '@/lib/passage'

interface Props {
  passage: Passage
  /** True for the newest reply, the only one whose place and time are known. */
  latest: boolean
  onDone: () => void
}

/** The five things that can be done with words from the story. */
export function PassageActions({ passage, latest, onDone }: Props) {
  const tr = useTr()
  const { about, compose, quickSave, nav } = useJournal()
  const actions: [LucideIcon, string, () => void][] = [
    [NotebookPen, tr('Anteckna', 'Take a note'), () => compose({ ...about(passage, latest), kind: 'note' })],
    [Lightbulb, tr('Spara ledtråd', 'Save clue'), () => void quickSave({ ...about(passage, latest), kind: 'clue' })],
    [Target, tr('Skapa mål', 'Create goal'), () => nav.addGoal(passage.quote.replace(/\s+/g, ' ').slice(0, 140))],
    [Pin, tr('Fäst', 'Pin'), () => void quickSave({ ...about(passage, latest), kind: 'quote', pinned: true })],
    [User, tr('Koppla till person', 'Link to a person'), () => compose({ ...about(passage, latest), kind: 'quote' }, true)],
  ]
  return actions.map(([Icon, label, run]) => (
    <button
      key={label}
      type="button"
      // Keeps the words marked while the button is pressed.
      onMouseDown={(e) => e.preventDefault()}
      onClick={() => { run(); onDone() }}
      className="flex min-h-11 items-center gap-1.5 whitespace-nowrap rounded-md px-2.5 text-sm text-parchment hover:bg-navy focus-ring"
    >
      <Icon className="h-4 w-4 text-gold" strokeWidth={1.5} aria-hidden="true" />{label}
    </button>
  ))
}
