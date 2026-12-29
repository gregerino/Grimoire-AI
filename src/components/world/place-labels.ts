import { Building2, Castle, Church, Home, Landmark, Mountain, Shield, Swords, TreePine, Waves, type LucideIcon } from 'lucide-react'
import type { LocationStatus, LocationType } from '@/types/database'

type Label = [sv: string, en: string]

export const PLACE_TYPES: Record<LocationType, { icon: LucideIcon; label: Label }> = {
  city: { icon: Castle, label: ['Stad', 'City'] },
  dungeon: { icon: Swords, label: ['Grotta', 'Dungeon'] },
  forest: { icon: TreePine, label: ['Skog', 'Forest'] },
  ruin: { icon: Landmark, label: ['Ruin', 'Ruin'] },
  sea: { icon: Waves, label: ['Hav', 'Sea'] },
  fort: { icon: Shield, label: ['Fästning', 'Fort'] },
  temple: { icon: Church, label: ['Tempel', 'Temple'] },
  village: { icon: Home, label: ['By', 'Village'] },
  region: { icon: Mountain, label: ['Region', 'Region'] },
  wilderness: { icon: TreePine, label: ['Vildmark', 'Wilderness'] },
  building: { icon: Building2, label: ['Byggnad', 'Building'] },
}
export const placeType = (type: LocationType) => PLACE_TYPES[type] ?? PLACE_TYPES.building

export const PLACE_STATUS: Record<LocationStatus, { dot: string; label: Label }> = {
  undiscovered: { dot: 'bg-gray-500', label: ['Ej upptäckt', 'Undiscovered'] },
  known: { dot: 'bg-amber-400', label: ['Känd', 'Known'] },
  visited: { dot: 'bg-blue-400', label: ['Besökt', 'Visited'] },
  completed: { dot: 'bg-green-400', label: ['Avslutad', 'Completed'] },
}
export const placeStatus = (status: LocationStatus) => PLACE_STATUS[status] ?? PLACE_STATUS.known
