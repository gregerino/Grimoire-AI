import { Router, Request, Response } from 'express'
import { supabaseAdmin } from '../lib/supabase-admin'
import { ownedCampaign, ownedRow, callerId, ownedCampaignId } from '../lib/auth'
import { gameModule } from '../games'
import { askModel, resolveProvider } from '../lib/ai'
import { DIARY_SOURCE_CHARS, TASK_OUTPUT } from '../lib/budget'
import type { Campaign } from '../../src/types/database'
import { writeWithOptional } from '../lib/optional-columns'
import { parseChronicle } from '../services/chronicle'
import { closingExcerpt } from '../../src/lib/narrative'

export const sessionRoutes = Router()
sessionRoutes.param('campaignId', ownedCampaign)
sessionRoutes.param('id', ownedRow('sessions'))

// POST /api/session — create a new session
sessionRoutes.post('/', async (req: Request, res: Response) => {
  const { campaign_id } = req.body

  if (!campaign_id) {
    res.status(400).json({ error: 'Missing campaign_id' })
    return
  }

  const { data, error } = await supabaseAdmin
    .from('sessions')
    .insert({ campaign_id })
    .select()
    .single()

  if (error) {
    res.status(500).json({ error: error.message })
    return
  }

  res.json({ session: data })
})

// GET /api/session/list/:campaignId — list sessions for a campaign
sessionRoutes.get('/list/:campaignId', async (req: Request, res: Response) => {
  const { campaignId } = req.params

  const { data, error } = await supabaseAdmin
    .from('sessions')
    .select('*')
    .eq('campaign_id', campaignId)
    .order('started_at', { ascending: false })

  if (error) {
    res.status(500).json({ error: error.message })
    return
  }

  res.json({ sessions: data })
})

// PATCH /api/session/:id — end a session (set ended_at, title, summary)
sessionRoutes.patch('/:id', async (req: Request, res: Response) => {
  const { id } = req.params
  const updates = req.body

  const { data, error } = await supabaseAdmin
    .from('sessions')
    .update(updates)
    .eq('id', id)
    .select()
    .single()

  if (error) {
    res.status(500).json({ error: error.message })
    return
  }

  res.json({ session: data })
})

// POST /api/session/:id/message — save a chat message
sessionRoutes.post('/:id/message', async (req: Request, res: Response) => {
  const { id } = req.params
  const { role, content, turn_id } = req.body
  const campaign_id = ownedCampaignId(res)

  if (!role || !content) {
    res.status(400).json({ error: 'Missing role or content' })
    return
  }

  const { data, error } = await writeWithOptional(
    { session_id: id, campaign_id, role, content },
    turn_id ? { turn_id } : {},
    (row) => supabaseAdmin.from('messages').insert(row).select().single(),
  )

  // Sent again after a lost connection: answer with the one already saved.
  if (error?.code === '23505') {
    const ofTurn = (who: string) => supabaseAdmin.from('messages').select('*').eq('session_id', id).eq('turn_id', turn_id).eq('role', who).maybeSingle()
    const { data: earlier } = await ofTurn(role)
    // A turn that was too long, or never arrived, may come back with a new text.
    if (earlier && role === 'user' && earlier.content !== content && !(await ofTurn('assistant')).data) {
      const { data: changed } = await supabaseAdmin.from('messages').update({ content }).eq('id', earlier.id).select().single()
      res.json({ message: changed })
      return
    }
    res.json({ message: earlier })
    return
  }

  if (error) {
    res.status(500).json({ error: error.message })
    return
  }

  res.json({ message: data })
})

// GET /api/session/:id/messages — get all messages for a session
sessionRoutes.get('/:id/messages', async (req: Request, res: Response) => {
  const { id } = req.params

  const { data, error } = await supabaseAdmin
    .from('messages')
    .select('*')
    .eq('session_id', id)
    .order('created_at', { ascending: true })

  if (error) {
    res.status(500).json({ error: error.message })
    return
  }

  res.json({ messages: data })
})

// POST /api/session/:id/summarize — end the session and write its diary entry.
// The session ends even if the model fails; the recap then falls back to an excerpt.
sessionRoutes.post('/:id/summarize', async (req: Request, res: Response) => {
  const { id } = req.params
  const { character_name } = req.body
  const campaign_id = ownedCampaignId(res)

  const { data: row } = await supabaseAdmin.from('campaigns').select('*').eq('id', campaign_id).single()
  const campaign = row as Campaign
  const game = gameModule(campaign)
  const provider = resolveProvider(callerId(res), campaign.ai_provider ?? 'claude')

  const { data: msgs } = await supabaseAdmin
    .from('messages')
    .select('role, content, created_at')
    .eq('session_id', id)
    .order('created_at', { ascending: true })

  if (!msgs || msgs.length === 0) {
    res.json({ summary: null })
    return
  }

  const lines = (list: { role: string; content: string }[]) =>
    list.map((m) => `${m.role === 'user' ? 'PLAYER' : game.narrator}: ${m.content}`).join('\n\n')
  let transcript = lines(msgs)
  // A very long session: the running summary stands in for what it covers.
  const { scene_memory: memory, scene_memory_until: until } = res.locals.row as { scene_memory?: string | null; scene_memory_until?: string | null }
  if (transcript.length > DIARY_SOURCE_CHARS && memory && until) {
    transcript = `EARLIER IN THE SESSION (summary):\n${memory}\n\n${lines(msgs.filter((m: { created_at: string }) => Date.parse(m.created_at) > Date.parse(until)))}`
  }

  const complete = async () => (await askModel({
    task: 'diary',
    provider,
    context: { userId: callerId(res), campaignId: campaign_id, sessionId: id as string, systemId: game.info.id },
    maxOutput: TASK_OUTPUT.diary,
    messages: [
      {
        role: 'user',
        text: `You are a chronicler writing a journal entry for ${game.hero}${character_name ? ` named ${character_name}` : ''}. Based on the session transcript below:

1. Write a short, evocative title (3-7 words) that captures the essence of this session like a chapter name in a novel. Output this on the FIRST line prefixed with "TITLE: ".

2. Then write a first-person diary entry (2-4 paragraphs) that captures the key events, encounters, discoveries, and emotional moments. Write in an evocative, atmospheric style, as if the character looks back on the day before falling asleep. Include specific details from the session. Do not include a date header or "Dear Diary", start directly with the narrative. Write plain prose without Markdown.

3. After the diary entry, add two lines for the next time the player opens the game:
"RECAP: " followed by exactly two short sentences in second person ("You ...") about where the session stopped and what the character had planned. Only facts from the transcript that the character knows.
"QUESTION: " followed by one short open question about what the character does next. No new events, people or hints.

Use the same language as the ${game.narrator} in the transcript.

SESSION TRANSCRIPT:
${transcript}`,
      },
    ],
  })).text
  let chronicle: ReturnType<typeof parseChronicle> | null = null
  try {
    chronicle = parseChronicle(await complete())
  } catch (err) {
    console.error('Could not write diary entry:', err instanceof Error ? err.message : err)
  }

  const lastReply = [...msgs].reverse().find((m: { role: string }) => m.role === 'assistant')
  const recap = chronicle?.recap ?? closingExcerpt(chronicle?.summary ?? lastReply?.content)

  const { error } = await writeWithOptional(
    {
      ended_at: new Date().toISOString(),
      // Never replace an existing entry with nothing.
      ...(chronicle?.summary && { summary: chronicle.summary, title: chronicle.title }),
    },
    { recap, open_question: chronicle?.question ?? null },
    (row) => supabaseAdmin.from('sessions').update(row).eq('id', id),
  )
  if (error) {
    res.status(500).json({ error: error.message })
    return
  }

  if (chronicle?.summary) {
    const content = `Session summary: ${chronicle.summary.slice(0, 500)}`
    // A session that is reopened and ended again keeps one summary memory.
    const { data: earlier } = await supabaseAdmin
      .from('campaign_memories')
      .select('id, content')
      .eq('campaign_id', campaign_id)
      .eq('session_id', id)
    const existing = (earlier ?? []).find((m: { content: string }) => m.content.startsWith('Session summary: '))
    if (existing) await supabaseAdmin.from('campaign_memories').update({ content }).eq('id', existing.id)
    else await supabaseAdmin.from('campaign_memories').insert({ campaign_id, session_id: id, content })
  }

  res.json({ summary: chronicle?.summary ?? null, title: chronicle?.title ?? null, recap })
})
