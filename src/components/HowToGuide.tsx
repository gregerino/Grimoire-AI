import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { Modal } from '@/components/ui/Modal'
import { BookOpen, Brain, ChevronDown, Map, Mic, Package, Scroll, Search, Swords, Target, X, type LucideIcon } from 'lucide-react'
import { hasFeature } from '@/games/registry'
import type { GameInfo } from '@/games/types'
import { useTr } from '@/lib/i18n'

interface Props {
  open: boolean
  onClose: () => void
  game: GameInfo | null
}

interface Topic { icon: LucideIcon; title: [sv: string, en: string]; description: [sv: string, en: string] }
const sections: Topic[] = [
  {
    icon: Scroll,
    title: ['Fortsätt spela', 'Continue playing'],
    description: [
      'Startsidan visar kampanjen du spelade senast. Fortsätt äventyret tar dig direkt till berättelsen.',
      'The start page shows the campaign you played last. Continue the adventure takes you straight to the story.',
    ],
  },
  {
    icon: Swords,
    title: ['Ditt drag', 'Your turn'],
    description: [
      'Skriv vad din karaktär gör. Ett förslag hamnar i textfältet, så att du kan ändra det innan du skickar.',
      'Write what your character does. A suggestion is put in the text field, so you can change it before you send it.',
    ],
  },
  {
    icon: BookOpen,
    title: ['Dagbok', 'Diary'],
    description: [
      'Välj Avsluta längst upp när du vill runda av. Då skrivs kapitlet in i dagboken. Att läsa gamla kapitel ändrar inget i spelet.',
      'Choose End session at the top when you want to wrap up. The chapter is then written into the diary. Reading old chapters changes nothing in the game.',
    ],
  },
  {
    icon: Target,
    title: ['Mål', 'Goals'],
    description: [
      'Markera något i dagboken eller skriv ett eget mål. Berättelsen kan då knyta an till det.',
      'Mark something in the diary or write a goal of your own. The story can then connect to it.',
    ],
  },
  {
    icon: Map,
    title: ['Personer och platser', 'People and places'],
    description: [
      'De du möter och platserna du besöker sparas under Världen, med det ni har varit med om.',
      'The people you meet and the places you visit are saved under World, with what you have been through together.',
    ],
  },
  {
    icon: BookOpen,
    title: ['Regelböcker', 'Rulebooks'],
    description: [
      'Ladda upp regelböcker som PDF. Spelledaren slår upp regler, besvärjelser och monster i dem.',
      'Upload rulebooks as PDF. The DM looks up rules, spells and monsters in them.',
    ],
  },
  {
    icon: Brain,
    title: ['Spelledarens minne', "Game master's memory"],
    description: [
      'Spelledarens egna minnen finns i inställningarna. De kan avslöja sådant din karaktär inte vet.',
      'The DM\'s own memories are in the settings. They can reveal things your character does not know.',
    ],
  },
  {
    icon: Package,
    title: ['Utrustning', 'Inventory'],
    description: [
      'Föremål och pengar du hittar läggs till automatiskt.',
      'Items and money you find are added automatically.',
    ],
  },
  {
    icon: Mic,
    title: ['Ljud och röst', 'Sound and voice'],
    description: [
      'Du kan få berättelsen uppläst, tala in vad du gör och ställa in musik och ljud.',
      'You can have the story read aloud, dictate what you do and adjust music and sound.',
    ],
  },
]

/** In games where the app keeps the rules, these replace the topics with the same Swedish title. */
const RULE_TOPICS: Topic[] = [
  {
    icon: Swords,
    title: ['Slag och regler', 'Rolls and rules'],
    description: [
      'Ett slag visas ovanför textfältet med tärning och bonus. Låt appen slå eller skriv in dina egna tärningar. Under svaret kan du öppna Så avgjordes det och se uträkningen och sidan i boken.',
      'A roll is shown above the text field with its dice and bonus. Let the app roll or enter your own dice. Below the answer you can open How it was decided to see the calculation and the page in the book.',
    ],
  },
  {
    icon: Package,
    title: ['Utrustning', 'Inventory'],
    description: [
      'Hälsa, ammunition och material räknas av appen. Under Överlevare laddar du om, tillverkar, bygger och köper uppgraderingar.',
      'Health, ammunition and materials are counted by the app. Under Survivor you reload, craft, build and buy upgrades.',
    ],
  },
]

function highlight(text: string, query: string): ReactNode {
  if (!query.trim()) return text
  const idx = text.toLowerCase().indexOf(query.toLowerCase())
  if (idx === -1) return text
  return (
    <>
      {text.slice(0, idx)}
      <mark className="rounded-sm bg-gold/25 text-gold">{text.slice(idx, idx + query.length)}</mark>
      {text.slice(idx + query.length)}
    </>
  )
}

export function HowToGuide({ open, onClose, game }: Props) {
  const tr = useTr()
  const [query, setQuery] = useState('')
  const [openTitles, setOpenTitles] = useState<Set<string>>(new Set())
  const searchRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!open) return
    setQuery('')
    requestAnimationFrame(() => searchRef.current?.focus())
  }, [open])

  const isSearching = query.trim().length > 0

  const filtered = useMemo(() => {
    const own = hasFeature(game, 'rule-engine') ? RULE_TOPICS : []
    const texts = [...own, ...sections.filter((s) => !own.some((o) => o.title[0] === s.title[0]))].map((s) => ({ icon: s.icon, title: tr(...s.title), description: tr(...s.description) }))
    if (!isSearching) return texts
    const q = query.trim().toLowerCase()
    return texts.filter((s) => s.title.toLowerCase().includes(q) || s.description.toLowerCase().includes(q))
  }, [query, isSearching, tr, game])

  const toggle = (title: string) => {
    setOpenTitles((prev) => {
      const next = new Set(prev)
      if (!next.delete(title)) next.add(title)
      return next
    })
  }

  return (
    <Modal open={open} onClose={onClose} title={tr('Hur man spelar', 'How to play')} size="lg">
      <div className="relative mb-4">
        <Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-gray-600" />
        <input
          ref={searchRef}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={tr('Sök i guiden', 'Search the guide')}
          className="w-full rounded-lg border border-navy bg-midnight pl-9 pr-9 py-2 text-xs text-parchment placeholder-gray-600 outline-none focus:border-gold/40 transition-colors"
        />
        {isSearching && (
          <button
            onClick={() => { setQuery(''); searchRef.current?.focus() }}
            aria-label={tr('Rensa sökning', 'Clear search')}
            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-600 hover:text-gold transition-colors"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      <div className="space-y-2 max-h-[55vh] overflow-y-auto pr-1">
        {filtered.length === 0 && (
          <p className="py-6 text-center font-body text-xs text-stone">
            {tr('Inga träffar för ”', 'No matches for “')}{query}{tr('”.', '”.')}
          </p>
        )}
        {filtered.map((section) => {
          const Icon = section.icon
          const isOpen = isSearching || openTitles.has(section.title)
          return (
            <div key={section.title} className="rounded-lg border border-navy bg-midnight/50 overflow-hidden">
              <button
                onClick={() => toggle(section.title)}
                className="flex w-full items-center gap-3 p-3 text-left focus-ring"
                aria-expanded={isOpen}
              >
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-gold/10">
                  <Icon className="h-4 w-4 text-gold" />
                </div>
                <h3 className="font-ui text-base font-semibold text-parchment flex-1">
                  {highlight(section.title, query)}
                </h3>
                <ChevronDown
                  className={`h-3.5 w-3.5 shrink-0 text-gray-600 transition-transform ${isOpen ? 'rotate-180' : ''}`}
                />
              </button>
              <AnimatePresence initial={false}>
                {isOpen && (
                  <motion.div
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: 'auto' }}
                    exit={{ opacity: 0, height: 0 }}
                    transition={{ duration: 0.2 }}
                  >
                    <p className="font-body text-lg text-parchment-dark leading-snug px-3 pb-3 pl-14">
                      {highlight(section.description, query)}
                    </p>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          )
        })}
      </div>
    </Modal>
  )
}
