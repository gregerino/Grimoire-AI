// Pictures made in the background when the story meets someone or somewhere
// new. Only for campaigns where the player has turned image generation on.
import crypto from 'crypto'
import { openai } from '../lib/ai'
import { withRetry } from '../lib/retry'
import { supabaseAdmin } from '../lib/supabase-admin'
import { gameModule } from '../games'
import type { ImageStyle } from '../games/types'

const NO_TEXT = 'Do not include any text, labels, or watermarks.'

export function portraitPrompt(npc: { name: string; race?: string | null; occupation?: string | null; description?: string | null }, style: ImageStyle): string {
  const who = [npc.race, npc.occupation].filter(Boolean).join(' ')
  return [`${style.portrait} of ${npc.name}${who ? `, a ${who}` : ''}`, npc.description, `Style: ${style.portraitStyle}`, `${NO_TEXT} Square format, bust portrait.`].filter(Boolean).join('. ')
}

export function placePrompt(place: { name: string; description?: string | null; timeOfDay?: string; weather?: string }, style: ImageStyle): string {
  return [
    `${style.place}: ${place.name}`, place.description, place.timeOfDay && `Time of day: ${place.timeOfDay}`, place.weather && `Weather: ${place.weather}`,
    `Style: ${style.placeStyle}`, `${NO_TEXT} Wide format landscape.`,
  ].filter(Boolean).join('. ')
}

async function draw(campaignId: string, kind: 'npc_portrait' | 'location', size: '1024x1024' | '1792x1024', prompt: (style: ImageStyle) => string, save: (url: string) => PromiseLike<unknown>) {
  try {
    const { data: campaign } = await supabaseAdmin.from('campaigns').select('*').eq('id', campaignId).single()
    if (!campaign?.image_generation_enabled) return
    const text = prompt(gameModule(campaign).images)
    const response = await withRetry(
      () => openai.images.generate({ model: 'dall-e-3', prompt: text, n: 1, size, quality: 'standard', response_format: 'b64_json' }),
      { maxRetries: 2, timeoutMs: 60_000 },
    )
    const b64 = response.data?.[0].b64_json
    if (!b64) return
    const hash = crypto.createHash('sha256').update(text).digest('hex').slice(0, 16)
    const path = `${campaignId}/${kind}/${hash}.png`
    const bucket = supabaseAdmin.storage.from('generated-images')
    await bucket.upload(path, Buffer.from(b64, 'base64'), { contentType: 'image/png', upsert: true })
    const url = bucket.getPublicUrl(path).data.publicUrl
    await supabaseAdmin.from('generated_images').upsert({ campaign_id: campaignId, prompt_hash: hash, image_type: kind, storage_path: path, public_url: url }, { onConflict: 'campaign_id,prompt_hash' })
    await save(url)
  } catch (err) {
    console.error(`Automatic ${kind} image failed:`, err instanceof Error ? err.message : err)
  }
}

export const drawNpc = (npc: { id: string; campaign_id: string; name: string; race?: string | null; occupation?: string | null; description?: string | null }) =>
  draw(npc.campaign_id, 'npc_portrait', '1024x1024', (style) => portraitPrompt(npc, style), (url) => supabaseAdmin.from('npcs').update({ portrait_url: url }).eq('id', npc.id))

export const drawLocation = (place: { id: string; campaign_id: string; name: string; description?: string | null }) =>
  draw(place.campaign_id, 'location', '1792x1024', (style) => placePrompt(place, style), (url) => supabaseAdmin.from('world_locations').update({ image_url: url }).eq('id', place.id))
