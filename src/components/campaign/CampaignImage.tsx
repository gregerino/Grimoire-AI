import { useState } from 'react'
import { campaignPicture } from '@/lib/moments'
import { useBackgroundStore } from '@/stores/backgroundStore'
import type { Campaign } from '@/types/database'

interface Props {
  campaign: Pick<Campaign, 'id' | 'system_id' | 'scene_motif'>
  /** The campaign's own picture. Always used when there is one. */
  src: string | null
  /** How wide the picture is shown, so the browser can pick a small file. */
  sizes: string
  className?: string
}

/** The picture of the current place, or a local illustration if it is missing. */
export function CampaignImage({ campaign, src, sizes, className = '' }: Props) {
  const chosen = useBackgroundStore((s) => s.backgroundSrc)
  const [broken, setBroken] = useState(false)
  const own = src && !broken ? { src, position: undefined, srcSet: undefined } : campaignPicture(campaign, chosen)
  return (
    <img
      src={own.src}
      srcSet={own.srcSet}
      sizes={own.srcSet && sizes}
      style={own.position ? { objectPosition: own.position } : undefined}
      alt=""
      onError={() => setBroken(true)}
      className={`object-cover ${className}`}
    />
  )
}
