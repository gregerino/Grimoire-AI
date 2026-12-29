import type { PlayUi } from '@/games/ui'
import { BookOpen, Globe, Settings, Swords, User, Users, type LucideIcon } from 'lucide-react'

type Label = [sv: string, en: string]

const AREAS = {
  character: {
    icon: User,
    label: ['Karaktär', 'Character'],
    tabs: {
      sheet: ['Egenskaper', 'Sheet'],
      inventory: ['Utrustning', 'Inventory'],
      companions: ['Följeslagare', 'Companions'],
      status: ['Läge', 'Status'],
    },
  },
  diary: {
    icon: BookOpen,
    label: ['Dagbok', 'Diary'],
    tabs: {
      now: ['Just nu', 'Right now'],
      chapters: ['Kapitel', 'Chapters'],
      quests: ['Uppdrag', 'Quests'],
      goals: ['Mål', 'Goals'],
      notes: ['Anteckningar', 'Notes'],
    },
  },
  world: {
    icon: Globe,
    label: ['Världen', 'World'],
    tabs: {
      locations: ['Platser', 'Places'],
      npcs: ['Personer', 'People'],
      factions: ['Grupper', 'Factions'],
    },
  },
  party: {
    icon: Users,
    label: ['Gruppen', 'Party'],
    tabs: { group: ['Gruppen', 'Party'] },
  },
  combat: {
    icon: Swords,
    label: ['Strid', 'Combat'],
    tabs: { tracker: ['Strid', 'Combat'] },
  },
  settings: {
    icon: Settings,
    label: ['Inställningar', 'Settings'],
    tabs: {
      game: ['Spel', 'Game'],
      audio: ['Ljud', 'Audio'],
      memory: ['DM-minne', 'DM memory'],
      library: ['PDF-filer', 'PDFs'],
    },
  },
} satisfies Record<string, { icon: LucideIcon; label: Label; tabs: Record<string, Label> }>

export type AreaId = keyof typeof AREAS
/** `focus` is a row or section to show in the tab. */
export interface OpenPanel { area: AreaId; tab: string; focus?: string | null }

export const AREA_IDS = Object.keys(AREAS) as AreaId[]
export type Areas = Record<AreaId, { icon: LucideIcon; label: Label; tabs: Record<string, Label> }>

/** The areas, with the tabs of the game being played. */
export function areasOf(play: PlayUi | undefined): Areas {
  if (!play) return AREAS
  return {
    character: { icon: AREAS.character.icon, ...play.character },
    diary: { icon: AREAS.diary.icon, label: play.diary.label, tabs: play.diary.tabs },
    world: { ...AREAS.world, tabs: { locations: AREAS.world.tabs.locations, npcs: AREAS.world.tabs.npcs } },
    party: AREAS.party,
    combat: { icon: AREAS.combat.icon, ...play.combat },
    settings: { ...AREAS.settings, tabs: { ...AREAS.settings.tabs, memory: ['Spelledarens minne', "Game master's memory"] } },
  }
}
export const areaTabs = (areas: Areas, area: AreaId) => Object.entries(areas[area].tabs)
export const firstTab = (areas: Areas, area: AreaId): OpenPanel => ({ area, tab: areaTabs(areas, area)[0][0] })
