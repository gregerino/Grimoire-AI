import type { Npc } from '@/types/database'

export const inputClass = 'w-full min-w-0 rounded-md border border-navy bg-transparent px-3 py-2 text-base text-parchment placeholder-stone focus-ring [&_option]:bg-dark-navy'
export const textLink = 'inline-flex min-h-10 items-center gap-1.5 rounded-sm text-base text-gold underline-offset-4 hover:underline focus-ring'
export const DISPOSITION_DOT: Record<Npc['disposition'], string> = { friendly: 'bg-forest-light', neutral: 'bg-stone', hostile: 'bg-blood-light' }
export const wideButton = 'flex min-h-12 w-full items-center justify-center gap-3 rounded-sm border border-stone/70 px-4 text-lg text-parchment transition-colors hover:border-gold hover:text-gold focus-ring disabled:opacity-60'
export const mainButton = 'flex min-h-12 w-full items-center justify-center gap-3 rounded-sm bg-gold px-4 text-lg font-semibold text-dark-navy transition-colors hover:bg-gold-light focus-ring disabled:opacity-60'
