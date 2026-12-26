import { useState } from 'react'
import { defaultIllustration } from '@/lib/moments'
import { useBackgroundStore } from '@/stores/backgroundStore'

/** The picture of the current place, or a local illustration if it is missing. */
export function CampaignImage({ campaignId, src, className = '' }: { campaignId: string; src: string | null; className?: string }) {
  const chosen = useBackgroundStore((s) => s.backgroundSrc)
  const [broken, setBroken] = useState(false)
  return (
    <img
      src={src && !broken ? src : chosen || defaultIllustration(campaignId)}
      alt=""
      onError={() => setBroken(true)}
      className={`object-cover ${className}`}
    />
  )
}
