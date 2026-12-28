// How much text the AI gets to work with. Shared by client and server.
import type { Bilingual } from '../games/types'

export type AiLevel = 'sparse' | 'balanced' | 'detailed'
export const AI_LEVELS: AiLevel[] = ['sparse', 'balanced', 'detailed']
export const DEFAULT_LEVEL: AiLevel = 'balanced'
export const isLevel = (value: unknown): value is AiLevel => AI_LEVELS.includes(value as AiLevel)

export const LEVEL_TEXT: Record<AiLevel, { name: Bilingual; description: Bilingual }> = {
  sparse: { name: ['Sparsam', 'Sparse'], description: ['Kortare minne av samtalet och färre utdrag ur böckerna.', 'A shorter memory of the talk and fewer excerpts from your books.'] },
  balanced: { name: ['Balanserad', 'Balanced'], description: ['Det viktigaste följer alltid med. Passar de flesta.', 'What matters always comes along. Suits most players.'] },
  detailed: { name: ['Utförlig', 'Detailed'], description: ['Mer av samtalet och böckerna i varje drag. Kostar mer.', 'More of the talk and your books in every turn. Costs more.'] },
}

export interface AiSettings { level: AiLevel; perModel: Record<string, AiLevel> }
export const levelFor = (settings: AiSettings, model: string): AiLevel => settings.perModel[model] ?? settings.level
