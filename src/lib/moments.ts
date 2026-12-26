import { supabase } from '@/lib/supabase'
import { resolveMoment, type LatestMessage, type Moment, type MomentPlace } from '@/lib/moment'
import type { Campaign, Session, WorldLocation } from '@/types/database'

/**
 * Loads what resolveMoment needs for one campaign. Read-only: it uses saved
 * text and never creates a session, moves time or calls a model.
 */
export async function loadMoment(campaign: Campaign): Promise<{ moment: Moment; sessions: Session[] }> {
  const [sessions, messages, place] = await Promise.all([
    supabase.from('sessions').select('*').eq('campaign_id', campaign.id).order('started_at', { ascending: false }),
    supabase
      .from('messages')
      .select('session_id, role, content, created_at')
      .eq('campaign_id', campaign.id)
      .order('created_at', { ascending: false })
      .limit(6),
    loadPlace(campaign),
  ])
  // Guessing "new campaign" after a failed request would hide the player's story.
  const error = sessions.error ?? messages.error
  if (error) throw new Error(error.message)

  const list = (sessions.data ?? []) as Session[]
  return {
    sessions: list,
    moment: resolveMoment({
      campaign,
      sessions: list,
      latestMessages: (messages.data ?? []) as LatestMessage[],
      place,
    }),
  }
}

async function loadPlace(campaign: Campaign): Promise<MomentPlace | null> {
  if (!campaign.current_location_id) return null
  const { data } = await supabase
    .from('world_locations')
    .select('id, name, parent_id, image_url')
    .eq('campaign_id', campaign.id)
  const all = (data ?? []) as Pick<WorldLocation, 'id' | 'name' | 'parent_id' | 'image_url'>[]
  const here = all.find((l) => l.id === campaign.current_location_id)
  if (!here) return null
  const parent = all.find((l) => l.id === here.parent_id)
  return { name: here.name, parentName: parent?.name ?? null, imageUrl: here.image_url ?? parent?.image_url ?? null }
}

export const placeLabel = (place: MomentPlace) => [place.name, place.parentName].filter(Boolean).join(', ')

// bg-2 is left out: it carries a visible copyright notice.
const ILLUSTRATIONS = ['/bg-village.jpg', '/bg-1.jpg', '/bg-3.jpg', '/bg-6.jpg', '/bg-5.webp', '/bg-7.webp']

/** A local picture that stays the same for a campaign without its own art. */
export function defaultIllustration(campaignId: string): string {
  let hash = 0
  for (const char of campaignId) hash = (hash * 31 + char.charCodeAt(0)) >>> 0
  return ILLUSTRATIONS[hash % ILLUSTRATIONS.length]
}
