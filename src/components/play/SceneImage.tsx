import { useState } from 'react'
import { useMediaQuery } from '@/hooks/useMediaQuery'
import { gameOrNull } from '@/games/registry'
import { campaignPicture } from '@/lib/moments'
import { useBackgroundStore } from '@/stores/backgroundStore'
import type { Campaign } from '@/types/database'

interface Props {
  campaign: Campaign
  /** Picture of the current place, if there is one. */
  src: string | null
  /** Height on phones. The story gets more room as the conversation grows. */
  size: 'large' | 'small' | 'none'
  /** False when a panel takes the space to the right of the story. */
  beside: boolean
}

/**
 * Sits to the right of the story on wide screens and above it on phones.
 * Falls back to the chosen background, then to a local picture.
 */
export function SceneImage({ campaign, src, size, beside }: Props) {
  const wide = useMediaQuery('(min-width: 48rem)')
  const { backgroundId, backgroundSrc } = useBackgroundStore()
  const [broken, setBroken] = useState<string[]>([])

  // The background picker holds D&D pictures. Other games bring their own.
  const fallback = backgroundId === 'none' && gameOrNull(campaign)?.id === 'dnd' ? null : campaignPicture(campaign, backgroundSrc)
  const image = [src, fallback?.src].find((candidate) => candidate && !broken.includes(candidate))
  if (!image || (wide ? !beside : size === 'none')) return null

  const props = {
    src: image, alt: '', onError: () => setBroken((list) => [...list, image]),
    ...(image === fallback?.src && { srcSet: fallback.srcSet, sizes: fallback.srcSet && (wide ? '52vw' : '100vw'), style: { objectPosition: fallback.position } }),
  }

  if (wide) {
    return (
      <div className="pointer-events-none absolute inset-y-0 right-0 w-[42%] lg:w-[52%]" aria-hidden="true">
        <img {...props} className="h-full w-full object-cover opacity-80 [mask-image:linear-gradient(to_right,transparent_20%,black_80%)]" />
      </div>
    )
  }
  return (
    <div
      className="shrink-0 overflow-hidden transition-[height] duration-500"
      style={{ height: `calc(var(--app-height, 100dvh) * ${size === 'large' ? 0.2 : 0.1})` }}
      aria-hidden="true"
    >
      <img {...props} className="h-full w-full object-cover [mask-image:linear-gradient(to_bottom,black_55%,transparent)]" />
    </div>
  )
}
