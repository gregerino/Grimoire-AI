// The browser side of each game: the forms and panels it brings along.
import { lazy, type ComponentType } from 'react'
import { DND_CLASSES, dndSummary, emptyDndCharacter, type DndCharacter } from './dnd/character'
import { characterProblem, emptyCharacter, survivorSummary, type LastStandingCharacter } from './last-standing/character'
import { canRequestCheck } from './last-standing/check-request'
import type { Action, RollInput } from './last-standing/engine'
import type { GameView } from './last-standing/view'
import type { Bilingual } from './types'

export interface CharacterFormProps<T> { value: T; onChange: (next: T) => void; rules: string[] }

export interface PlayProps {
  game: GameView
  /** True while something is being saved or told. */
  busy: boolean
  act: (action: Action) => void
  roll: (input: RollInput & { rollId: string }) => void
  leave: () => void
  tell: () => void
}
export interface CheckRequestProps { busy: boolean; ask: (text: string) => void }
type Tabs = Record<string, Bilingual>
/** For games with rules calculated by the app. Others use the D&D view. */
export interface PlayUi {
  Status: ComponentType<{ game: GameView; onOpen: (part: 'health' | 'gear') => void }>
  Tray: ComponentType<PlayProps>
  /** `focus` is a part of the tab to bring into view. */
  Panel: ComponentType<PlayProps & { campaignId: string; tab: string; focus?: string | null }>
  /** Lets the player ask for a check of their own choice. */
  CheckRequest: ComponentType<CheckRequestProps>
  canRequestCheck: (game: GameView) => boolean
  character: { label: Bilingual; tabs: Tabs }
  diary: { label: Bilingual; tabs: Tabs }
  combat: { label: Bilingual; tabs: Tabs }
}

export interface GameUi<T = unknown> {
  CharacterForm: ComponentType<CharacterFormProps<T>>
  emptyCharacter: () => T
  /** What is missing before the campaign can be created. */
  problem: (character: T, rules: string[]) => Bilingual | null
  summary: (character: T) => Bilingual[]
  premise: Bilingual
  play?: PlayUi
}

const dnd: GameUi<DndCharacter> = {
  CharacterForm: lazy(() => import('./dnd/ui/CharacterForm').then((m) => ({ default: m.CharacterForm }))),
  emptyCharacter: emptyDndCharacter,
  problem: (c) => (c.className && !DND_CLASSES.includes(c.className) ? ['Välj en klass i listan.', 'Choose a class from the list.'] : null),
  summary: dndSummary,
  premise: ['Till exempel: Ljusen längs kusten har slocknat ett efter ett.', 'For example: The lights along the coast have gone out one by one.'],
}
const lastStanding: GameUi<LastStandingCharacter> = {
  CharacterForm: lazy(() => import('./last-standing/ui/CharacterForm').then((m) => ({ default: m.CharacterForm }))),
  emptyCharacter,
  problem: characterProblem,
  summary: survivorSummary,
  premise: ['Till exempel: Radion har varit tyst i elva dagar. I natt svarade någon.', 'For example: The radio has been silent for eleven days. Last night someone answered.'],
  play: {
    Status: lazy(() => import('./last-standing/ui/Status').then((m) => ({ default: m.Status }))),
    Tray: lazy(() => import('./last-standing/ui/Tray').then((m) => ({ default: m.Tray }))),
    Panel: lazy(() => import('./last-standing/ui/Panel').then((m) => ({ default: m.Panel }))),
    CheckRequest: lazy(() => import('./last-standing/ui/CheckRequest').then((m) => ({ default: m.CheckRequest }))),
    canRequestCheck,
    character: { label: ['Överlevare', 'Survivor'], tabs: { survivor: ['Läge och utrustning', 'Status and gear'], profile: ['Profil', 'Profile'], workshop: ['Arbetsbänk', 'Workbench'], perks: ['Uppgraderingar', 'Upgrades'] } },
    diary: { label: ['Journal', 'Journal'], tabs: { now: ['Just nu', 'Right now'], chapters: ['Reselogg', 'Travel log'], quests: ['Uppdrag', 'Quests'], goals: ['Mål och anteckningar', 'Goals and notes'] } },
    combat: { label: ['Fara', 'Danger'], tabs: { encounter: ['Konfrontation', 'Encounter'] } },
  },
}

const UI: Record<string, GameUi> = { dnd: dnd as unknown as GameUi, 'last-standing': lastStanding as unknown as GameUi }
/** Throws for a game without a browser side, instead of showing another game's. */
export function gameUi(systemId: string): GameUi {
  const ui = UI[systemId]
  if (!ui) throw new Error(`No interface for game "${systemId}"`)
  return ui
}
