import { supabase } from './supabase'

/** Longest side in pixels. Enough to fill a phone, and small enough for a table row. */
const MAX_SIDE = 768

/** Thrown when the browser cannot read the file as a picture. */
export class UnreadableImage extends Error {}

/** The size that fits within MAX_SIDE. Small pictures are never enlarged. */
export function fittedSize(width: number, height: number): [width: number, height: number] {
  const scale = Math.min(1, MAX_SIDE / Math.max(width, height))
  return [Math.max(1, Math.round(width * scale)), Math.max(1, Math.round(height * scale))]
}

/** Draws the picture again as a small JPEG, which leaves metadata such as GPS behind. */
async function shrink(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file).catch(() => { throw new UnreadableImage() })
  const canvas = document.createElement('canvas')
  ;[canvas.width, canvas.height] = fittedSize(bitmap.width, bitmap.height)
  const context = canvas.getContext('2d')
  if (!context) throw new Error('No canvas')
  // JPEG has no transparency; without this, cut-out pictures get a black background.
  context.fillStyle = '#ffffff'
  context.fillRect(0, 0, canvas.width, canvas.height)
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()
  return canvas.toDataURL('image/jpeg', 0.85)
}

/** `available` is false until migration 021 has run. */
export async function loadCharacterImage(campaignId: string): Promise<{ available: boolean; image: string | null }> {
  const { data, error } = await supabase.from('character_images').select('image').eq('campaign_id', campaignId).maybeSingle()
  if (error?.code === 'PGRST205' || error?.code === '42P01') return { available: false, image: null }
  if (error) throw new Error(error.message)
  return { available: true, image: data?.image ?? null }
}

export async function saveCharacterImage(campaignId: string, file: File): Promise<string> {
  const image = await shrink(file)
  const { error } = await supabase.from('character_images').upsert({ campaign_id: campaignId, image }, { onConflict: 'campaign_id' })
  if (error) throw new Error(error.message)
  return image
}

export async function removeCharacterImage(campaignId: string): Promise<void> {
  const { error } = await supabase.from('character_images').delete().eq('campaign_id', campaignId)
  if (error) throw new Error(error.message)
}
