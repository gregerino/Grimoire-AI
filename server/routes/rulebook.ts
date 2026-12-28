import { createHash } from 'node:crypto'
import { Router, Request, Response } from 'express'
import { findGame } from '../../src/games/registry'
import { writeWithOptional } from '../lib/optional-columns'
import { supabaseAdmin } from '../lib/supabase-admin'
import { ownedRow, callerId, isOwnFile } from '../lib/auth'
import { parsePdfToChunks } from '../services/chunker'
import { embedAndStoreRulebook } from '../services/embedder'

const KINDS = ['rules', 'adventure', 'house_rules']

/** Which game a book belongs to. Null when the player has not said. */
function sorting(body: Record<string, unknown>): Record<string, unknown> | null {
  if (body.system_id == null) return { system_id: null, ruleset_version: null, kind: null }
  const game = findGame(String(body.system_id))
  if (!game || !KINDS.includes(String(body.kind ?? 'rules'))) return null
  const version = body.ruleset_version ?? null
  if (version !== null && !game.rulesets.some((r) => r.id === version)) return null
  return { system_id: game.id, ruleset_version: version, kind: body.kind ?? 'rules' }
}

export const rulebookRoutes = Router()
rulebookRoutes.param('id', ownedRow('rulebooks'))

rulebookRoutes.post('/process', async (req: Request, res: Response): Promise<void> => {
  try {
    const { storage_path: storagePath, filename, total_chunks: totalChunks } = req.body

    const userId = callerId(res)

    if (!storagePath || !filename) {
      res.status(400).json({ error: 'Missing storage_path or filename' })
      return
    }
    if (!isOwnFile(userId, storagePath)) {
      res.status(404).json({ error: 'File not found' })
      return
    }

    const sorted = sorting(req.body)
    if (!sorted) {
      res.status(400).json({ error: 'Unknown game or kind of book' })
      return
    }

    const { data: record, error: insertError } = await writeWithOptional(
      { user_id: userId, filename, storage_path: storagePath, status: 'processing' },
      sorted,
      (row) => supabaseAdmin.from('rulebooks').insert(row).select().single(),
    )

    if (insertError || !record) {
      res.status(500).json({ error: `DB insert failed: ${insertError?.message}` })
      return
    }

    res.json({ rulebook: record, message: 'Upload started, processing in background' })

    processInBackground(record.id, storagePath, filename, userId, totalChunks)
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error'
    res.status(500).json({ error: message })
  }
})

async function downloadFromStorage(storagePath: string, totalChunks?: number): Promise<Buffer> {
  if (totalChunks && totalChunks > 1) {
    const parts: Buffer[] = []
    for (let i = 0; i < totalChunks; i++) {
      const { data, error } = await supabaseAdmin.storage
        .from('pdfs')
        .download(`${storagePath}/part-${i}`)
      if (error || !data) throw new Error(`Failed to download part ${i}: ${error?.message}`)
      parts.push(Buffer.from(await data.arrayBuffer()))
    }
    // Clean up chunk files
    const chunkPaths = Array.from({ length: totalChunks }, (_, i) => `${storagePath}/part-${i}`)
    await supabaseAdmin.storage.from('pdfs').remove(chunkPaths)
    return Buffer.concat(parts)
  }
  const { data, error } = await supabaseAdmin.storage.from('pdfs').download(storagePath)
  if (error || !data) throw new Error(`Failed to download from storage: ${error?.message}`)
  return Buffer.from(await data.arrayBuffer())
}

async function processInBackground(
  rulebookId: string,
  storagePath: string,
  filename: string,
  userId: string,
  totalChunks?: number
) {
  try {
    console.log(`Processing rulebook: ${filename}${totalChunks ? ` (${totalChunks} chunks)` : ''}`)

    const buffer = await downloadFromStorage(storagePath, totalChunks)
    const chunks = await parsePdfToChunks(buffer, filename)
    console.log(`Parsed ${chunks.length} chunks from rulebook ${filename}`)

    await embedAndStoreRulebook(chunks, rulebookId, userId)
    console.log(`Embedded and stored ${chunks.length} chunks for rulebook ${filename}`)

    await writeWithOptional(
      { status: 'indexed' },
      // Lets the rule references tell one printing of a book from another.
      { content_hash: createHash('sha256').update(buffer).digest('hex') },
      (row) => supabaseAdmin.from('rulebooks').update(row).eq('id', rulebookId),
    )
  } catch (err) {
    const message = err instanceof Error ? err.stack || err.message : String(err)
    console.error(`Failed to process rulebook ${filename}:`, message)
    await supabaseAdmin
      .from('rulebooks')
      .update({ status: 'error' })
      .eq('id', rulebookId)
  }
}

rulebookRoutes.get('/list/:userId', async (req: Request, res: Response) => {
  const userId = callerId(res)
  if (req.params.userId !== userId) {
    res.status(404).json({ error: '404 Not Found' })
    return
  }

  const { data, error } = await supabaseAdmin
    .from('rulebooks')
    .select('*')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })

  if (error) {
    res.status(500).json({ error: error.message })
    return
  }

  res.json({ rulebooks: data })
})

// PATCH /api/rulebook/:id: sort a book under a game.
rulebookRoutes.patch('/:id', async (req: Request, res: Response) => {
  const sorted = sorting(req.body)
  if (!sorted) return void res.status(400).json({ error: 'Unknown game or kind of book' })
  const { data, error } = await supabaseAdmin.from('rulebooks').update(sorted).eq('id', String(req.params.id)).select().single()
  if (error) return void res.status(error.code === 'PGRST204' ? 503 : 500).json({ error: error.message })
  res.json({ rulebook: data })
})

rulebookRoutes.delete('/:id', async (req: Request, res: Response) => {
  const { id } = req.params

  const { data: rulebook, error: fetchError } = await supabaseAdmin
    .from('rulebooks')
    .select('storage_path')
    .eq('id', id)
    .single()

  if (fetchError || !rulebook) {
    res.status(404).json({ error: 'Rulebook not found' })
    return
  }

  // Players can write this row themselves, so the path is not trusted.
  if (isOwnFile(callerId(res), rulebook.storage_path)) {
    await supabaseAdmin.storage.from('pdfs').remove([rulebook.storage_path])
  }
  const { error } = await supabaseAdmin.from('rulebooks').delete().eq('id', id)

  if (error) {
    res.status(500).json({ error: error.message })
    return
  }

  res.json({ success: true })
})
