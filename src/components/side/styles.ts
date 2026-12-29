import type { Npc } from '@/types/database'

export const inputClass = 'w-full min-w-0 rounded-md border border-navy bg-transparent px-3 py-2 text-base text-parchment placeholder-stone focus-ring [&_option]:bg-dark-navy'
export const textLink = 'inline-flex min-h-10 items-center gap-1.5 rounded-sm text-base text-gold underline-offset-4 hover:underline focus-ring'
export const DISPOSITION_DOT: Record<Npc['disposition'], string> = { friendly: 'bg-forest-light', neutral: 'bg-stone', hostile: 'bg-blood-light' }
