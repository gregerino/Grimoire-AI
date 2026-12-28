import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { CLASSES } from '@/games/last-standing/data'
import { gameOrNull, hasFeature } from '@/games/registry'
import type { TimeOfDay } from '@/types/database'

// Language of menus and buttons only. The story is written in the campaign's
// own language, and saved diary entries are always shown as they were written.
export type UiLanguage = 'sv' | 'en'

interface LanguageState {
  language: UiLanguage
  setLanguage: (language: UiLanguage) => void
}

const browserLanguage = (): UiLanguage =>
  typeof navigator !== 'undefined' && !navigator.language?.toLowerCase().startsWith('sv') ? 'en' : 'sv'

export const useLanguageStore = create<LanguageState>()(
  persist(
    (set) => ({ language: browserLanguage(), setLanguage: (language) => set({ language }) }),
    { name: 'grimoire-language' },
  ),
)

export type Tr = (sv: string, en: string) => string

const pick = (language: UiLanguage): Tr => (sv, en) => (language === 'sv' ? sv : en)
const translators: Record<UiLanguage, Tr> = { sv: pick('sv'), en: pick('en') }

/** `const tr = useTr()` and then `tr('Spara', 'Save')`. */
export function useTr(): Tr {
  return translators[useLanguageStore((s) => s.language)]
}

/** For code outside components. */
export const tr: Tr = (sv, en) => translators[useLanguageStore.getState().language](sv, en)

export function useDateFormat() {
  const locale = useLanguageStore((s) => s.language) === 'sv' ? 'sv-SE' : 'en-GB'
  return {
    long: (iso: string) => new Date(iso).toLocaleDateString(locale, { year: 'numeric', month: 'long', day: 'numeric' }),
    short: (iso: string) => new Date(iso).toLocaleDateString(locale, { month: 'short', day: 'numeric' }),
    ago: (iso: string) => {
      const days = Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000)
      const format = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' })
      if (days < 7) return format.format(-Math.max(0, days), 'day')
      if (days < 31) return format.format(-Math.floor(days / 7), 'week')
      if (days < 365) return format.format(-Math.floor(days / 30), 'month')
      return format.format(-Math.floor(days / 365), 'year')
    },
  }
}

export const TIME_NAMES: Record<TimeOfDay, [sv: string, en: string]> = {
  dawn: ['Gryning', 'Dawn'],
  morning: ['Morgon', 'Morning'],
  midday: ['Mitt på dagen', 'Midday'],
  afternoon: ['Eftermiddag', 'Afternoon'],
  dusk: ['Skymning', 'Dusk'],
  evening: ['Kväll', 'Evening'],
  night: ['Natt', 'Night'],
  midnight: ['Småtimmarna', 'Small hours'],
}

const CLASS_NAMES_SV: Record<string, string> = {
  barbarian: 'Barbar', bard: 'Bard', cleric: 'Präst', druid: 'Druid', fighter: 'Krigare', monk: 'Munk',
  paladin: 'Paladin', ranger: 'Jägare', rogue: 'Skurk', sorcerer: 'Besvärjare', warlock: 'Häxmästare', wizard: 'Trollkarl',
}

export const classLabel = (name: string, translate: Tr) => translate(CLASS_NAMES_SV[name.toLowerCase()] ?? name, name)

/** "Karlach · Barbar · Nivå 1" or "Vera · Smugglare", leaving out whatever is unknown. */
export function characterLine(
  c: { character_name: string | null; character_class: string | null; character_level: number; system_id?: string | null },
  translate: Tr,
): string {
  if (!c.character_name && !c.character_class) return ''
  if (!hasFeature(gameOrNull({ system_id: c.system_id }), 'dnd-sheet')) {
    const role = CLASSES.find((x) => x.label[1] === c.character_class)
    return [c.character_name, role ? translate(...role.label) : c.character_class].filter(Boolean).join(' · ')
  }
  const cls = c.character_class ? translate(CLASS_NAMES_SV[c.character_class.toLowerCase()] ?? c.character_class, c.character_class) : null
  return [c.character_name, cls, `${translate('Nivå', 'Level')} ${c.character_level}`].filter(Boolean).join(' · ')
}
