// Making pictures and storing them. A place gets its picture in the background
// when the story first goes there, if the player has turned pictures on. People
// get theirs only when the player asks: see portraits.ts.
import crypto from 'crypto'
import { openai } from '../lib/ai'
import { withRetry } from '../lib/retry'
import { supabaseAdmin } from '../lib/supabase-admin'
import { gameModule } from '../games'
import type { ImageStyle } from '../games/types'

const NO_TEXT = 'Do not include any text, labels, or watermarks.'

/** Only what can be seen. The name stays out: it says nothing about looks, and may be a secret. */
export function portraitPrompt(appearance: string, style: ImageStyle): string {
  return [style.portrait, `Visible features, and nothing else about the person: ${appearance}`, 'Where a feature is not described, keep it plain and in shadow. A covered face stays covered', `Style: ${style.portraitStyle}`, `${NO_TEXT} Square format, bust portrait.`].join('. ')
}

export function placePrompt(place: { name: string; description?: string | null; timeOfDay?: string; weather?: string }, style: ImageStyle): string {
  return [
    `${style.place}: ${place.name}`, place.description, place.timeOfDay && `Time of day: ${place.timeOfDay}`, place.weather && `Weather: ${place.weather}`,
    `Style: ${style.placeStyle}`, `${NO_TEXT} Wide format landscape.`,
  ].filter(Boolean).join('. ')
}

async function draw(campaignId: string, kind: 'location', size: '1792x1024', prompt: (style: ImageStyle) => string, save: (url: string) => PromiseLike<unknown>) {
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

export const drawLocation = (place: { id: string; campaign_id: string; name: string; description?: string | null }) =>
  draw(place.campaign_id, 'location', '1792x1024', (style) => placePrompt(place, style), (url) => supabaseAdmin.from('world_locations').update({ image_url: url }).eq('id', place.id))

const hashPrompt = (prompt: string) => crypto.createHash('sha256').update(prompt).digest('hex').slice(0, 16)

/** Makes and stores one picture. The same request is not paid for twice, unless `fresh` asks for a new version. */
export async function generatePicture(campaignId: string, prompt: string, kind: 'npc_portrait' | 'location', size: '1024x1024' | '1536x1024', fresh = ''): Promise<string> {
  const hash = hashPrompt(prompt + fresh)
  const { data: cached } = await supabaseAdmin.from('generated_images').select('public_url').eq('campaign_id', campaignId).eq('prompt_hash', hash).maybeSingle()
  if (cached?.public_url) return cached.public_url
  const response = await withRetry(() => openai.images.generate({ model: 'gpt-image-2', prompt, n: 1, size, quality: 'medium' }), { maxRetries: 2, timeoutMs: 240_000 })
  const b64 = response.data?.[0].b64_json
  if (!b64) throw new Error('No image data returned')
  const path = `${campaignId}/${kind}/${hash}.png`
  const bucket = supabaseAdmin.storage.from('generated-images')
  const { error } = await bucket.upload(path, Buffer.from(b64, 'base64'), { contentType: 'image/png', upsert: true })
  if (error) throw new Error(`Storage upload failed: ${error.message}`)
  const url = bucket.getPublicUrl(path).data.publicUrl
  await supabaseAdmin.from('generated_images').upsert({ campaign_id: campaignId, prompt_hash: hash, image_type: kind, storage_path: path, public_url: url }, { onConflict: 'campaign_id,prompt_hash' })
  return url
}
