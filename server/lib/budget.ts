// How much each kind of task may send. The task sets the frame, then the
// model's own limits, then the player's choice between the three levels.
import type { AiLevel } from '../../src/lib/ai-levels'
import type { ModelProfile } from './models'

export type Task = 'story' | 'scene-memory' | 'diary' | 'npc-update' | 'tavern' | 'loot' | 'party' | 'appearance'

export interface StoryBudget {
  /** All input together, in estimated tokens. */
  input: number
  output: number
  memories: number
  people: number
  excerpts: number
  /** Messages kept word for word after a checkpoint. */
  keepMessages: number
  /** A checkpoint is made when this many messages are not summarised yet. */
  checkpointAt: number
}

const STORY: Record<AiLevel, StoryBudget> = {
  sparse: { input: 12_000, output: 1500, memories: 6, people: 5, excerpts: 2, keepMessages: 4, checkpointAt: 10 },
  balanced: { input: 20_000, output: 3000, memories: 10, people: 8, excerpts: 3, keepMessages: 6, checkpointAt: 14 },
  detailed: { input: 40_000, output: 4000, memories: 20, people: 10, excerpts: 6, keepMessages: 12, checkpointAt: 24 },
}

export function storyBudget(level: AiLevel, model: ModelProfile): StoryBudget {
  const wanted = STORY[level]
  const output = Math.min(wanted.output, model.maxOutput)
  return { ...wanted, output, input: Math.min(wanted.input, model.maxInput - output - model.reasoningReserve) }
}

/** Output limits for the other tasks. Their input is limited where it is built. */
export const TASK_OUTPUT: Record<Exclude<Task, 'story'>, number> = {
  'scene-memory': 700, diary: 1024, 'npc-update': 700, tavern: 1024, loot: 1024, party: 1500, appearance: 300,
}
/** The longest diary source, in characters, before the summary replaces the start of it. */
export const DIARY_SOURCE_CHARS = 48_000

/** The player's words are never cut. A message this long gets a clear error instead. */
export const MAX_PLAYER_CHARS = 12_000
