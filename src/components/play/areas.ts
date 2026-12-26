import { BookOpen, Globe, Settings, Swords, User, type LucideIcon } from 'lucide-react'

type Label = [sv: string, en: string]

export const AREAS = {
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
export interface OpenPanel { area: AreaId; tab: string }

export const AREA_IDS = Object.keys(AREAS) as AreaId[]
export const areaTabs = (area: AreaId) => Object.entries(AREAS[area].tabs) as [string, Label][]
export const firstTab = (area: AreaId): OpenPanel => ({ area, tab: areaTabs(area)[0][0] })
