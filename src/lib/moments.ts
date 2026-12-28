import { isMotif, MOTIF_POSITION, motifFile, type Motif } from '@/games/last-standing/motifs'
import { gameOrNull } from '@/games/registry'
import { supabase } from '@/lib/supabase'
import { resolveMoment, type LatestMessage, type Moment, type MomentPlace } from '@/lib/moment'
import type { Campaign, Quest, Session, WorldLocation } from '@/types/database'

/**
 * Loads what resolveMoment needs for one campaign. Read-only: it uses saved
 * text and never creates a session, moves time or calls a model.
 */
export async function loadMoment(campaign: Campaign): Promise<{ moment: Moment; sessions: Session[] }> {
  const [sessions, messages, place, quests] = await Promise.all([
    supabase.from('sessions').select('*').eq('campaign_id', campaign.id).order('started_at', { ascending: false }),
    supabase
      .from('messages')
      .select('session_id, role, content, created_at')
      .eq('campaign_id', campaign.id)
      .order('created_at', { ascending: false })
      .limit(6),
    loadPlace(campaign),
    supabase.from('quests').select('title, priority').eq('campaign_id', campaign.id).eq('status', 'active').in('priority', ['main', 'personal']).order('created_at', { ascending: false }),
  ])
  // Guessing "new campaign" after a failed request would hide the player's story.
  const error = sessions.error ?? messages.error
  if (error) throw new Error(error.message)

  const list = (sessions.data ?? []) as Session[]
  // Missing quests only make the card say less.
  const open = (quests.data ?? []) as Pick<Quest, 'title' | 'priority'>[]
  return {
    sessions: list,
    moment: resolveMoment({
      campaign,
      sessions: list,
      latestMessages: (messages.data ?? []) as LatestMessage[],
      place,
      aim: (open.find((q) => q.priority === 'main') ?? open[0])?.title ?? null,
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

export interface Picture { src: string; srcSet?: string; position?: string }

/**
 * The picture of a campaign that has none of its own. `chosen` is a D&D
 * background from the settings, so other games do not use it.
 */
export function campaignPicture(campaign: Pick<Campaign, 'id' | 'system_id' | 'scene_motif'>, chosen?: string | null): Picture {
  if (gameOrNull({ system_id: campaign.system_id })?.id !== 'last-standing') return { src: chosen || defaultIllustration(campaign.id) }
  const motif: Motif = isMotif(campaign.scene_motif) ? campaign.scene_motif : 'sparvagn'
  return {
    src: motifFile(motif, 960),
    srcSet: `${motifFile(motif, 360)} 360w, ${motifFile(motif, 960)} 960w, ${motifFile(motif, 'full')} 1672w`,
    position: MOTIF_POSITION[motif],
  }
}
