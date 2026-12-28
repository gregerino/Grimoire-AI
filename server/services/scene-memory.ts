// The running summary of a long session. The model gets the summary plus the
// newest messages; the messages themselves stay in the database for the diary.
import { TASK_OUTPUT, type StoryBudget } from '../lib/budget'
import { askModel, type CallContext } from '../lib/ai'
import { supabaseAdmin } from '../lib/supabase-admin'
import type { AiProvider } from '../../src/types/database'

export interface StoredMessage { id: string; role: 'user' | 'assistant'; content: string; created_at: string; turn_id?: string | null; suggested_actions?: string[] | null }
export interface SessionMemory { text: string; until: string | null }

export async function loadSessionTalk(sessionId: string): Promise<{ memory: SessionMemory; messages: StoredMessage[] }> {
  const { data: session } = await supabaseAdmin.from('sessions').select('*').eq('id', sessionId).maybeSingle()
  const memory: SessionMemory = { text: session?.scene_memory ?? '', until: session?.scene_memory_until ?? null }
  let query = supabaseAdmin.from('messages').select('*').eq('session_id', sessionId)
  if (memory.text && memory.until) query = query.gt('created_at', memory.until)
  const { data } = await query.order('created_at', { ascending: true })
  return { memory, messages: (data as StoredMessage[] | null) ?? [] }
}

const PROMPT = (narrator: string, old: string, talk: string, language: string) => `You keep the working memory of a solo roleplaying session. Update it with the new part of the transcript, so the ${narrator} can continue without having read the rest.

Rules:
- Only what was said or done in the transcript. Invent nothing and draw no conclusions.
- Never drop from the old memory: promises, debts, agreements, deadlines, names and how people feel about the player, where things were left, open questions, injuries and choices that cannot be undone. Shorten the wording instead.
- Drop scenery, small talk and what no longer matters.
- Short lines in second person ("You promised Alma..."), grouped under: Where you are; Promises and debts; People; What happened; Open questions. Leave out empty groups.
- At most 350 words. ${language === 'sv' ? 'Write in Swedish.' : 'Write in English.'} Answer with the memory only.

OLD MEMORY:
${old || '(none yet)'}

NEW PART OF THE TRANSCRIPT:
${talk}`

/**
 * Summarises the older messages once enough have gathered, with the model the
 * player chose. Only new messages are read. On failure nothing changes, and
 * the next turn tries again.
 */
export async function updateSceneMemory(input: { sessionId: string; budget: StoryBudget; provider: AiProvider; narrator: string; language: string; context: CallContext }): Promise<void> {
  try {
    const { memory, messages } = await loadSessionTalk(input.sessionId)
    if (messages.length < input.budget.checkpointAt) return
    const old = messages.slice(0, messages.length - input.budget.keepMessages)
    // Never split at messages saved in the same instant.
    while (old.length > 0 && old.at(-1)!.created_at === messages[old.length]?.created_at) old.pop()
    if (old.length === 0) return
    const talk = old.map((m) => `${m.role === 'user' ? 'PLAYER' : input.narrator}: ${m.content}`).join('\n\n')
    const reply = await askModel({
      task: 'scene-memory', provider: input.provider, context: input.context, maxOutput: TASK_OUTPUT['scene-memory'],
      messages: [{ role: 'user', text: PROMPT(input.narrator, memory.text, talk, input.language) }],
    })
    const text = reply.text.trim()
    if (!text || reply.cutOff) return
    // Only if nobody else has moved the checkpoint meanwhile.
    const write = supabaseAdmin.from('sessions').update({ scene_memory: text, scene_memory_until: old.at(-1)!.created_at }).eq('id', input.sessionId)
    await (memory.until ? write.eq('scene_memory_until', memory.until) : write.is('scene_memory_until', null))
  } catch (err) {
    console.error('Could not update scene memory:', err instanceof Error ? err.message : 'unknown')
  }
}
