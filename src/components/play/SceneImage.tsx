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
  /** On wide screens: to the right of the story, above it when the side panel stands there, or not at all. */
  layout: 'beside' | 'above' | 'none'
  /** Said over the picture when it stands above the story. */
  title: string | null
}

/**
 * Sits to the right of the story on wide screens and above it on phones.
 * Falls back to the chosen background, then to a local picture.
 */
export function SceneImage({ campaign, src, size, layout, title }: Props) {
  const wide = useMediaQuery('(min-width: 48rem)')
  const { backgroundId, backgroundSrc } = useBackgroundStore()
  const [broken, setBroken] = useState<string[]>([])

  // The background picker holds D&D pictures. Other games bring their own.
  const fallback = backgroundId === 'none' && gameOrNull(campaign)?.id === 'dnd' ? null : campaignPicture(campaign, backgroundSrc)
  const image = [src, fallback?.src].find((candidate) => candidate && !broken.includes(candidate))
  if (!image || (wide ? layout === 'none' : size === 'none')) return null

  const props = {
    src: image, alt: '', onError: () => setBroken((list) => [...list, image]),
    ...(image === fallback?.src && { srcSet: fallback.srcSet, sizes: fallback.srcSet && (wide ? '52vw' : '100vw'), style: { objectPosition: fallback.position } }),
  }

  if (wide && layout === 'above') {
    return (
      <div className="relative shrink-0 overflow-hidden [@media(max-height:38rem)]:hidden" style={{ height: `calc(var(--app-height, 100dvh) * ${size === 'large' ? 0.42 : size === 'small' ? 0.32 : 0.22})` }}>
        <img {...props} className="h-full w-full object-cover [mask-image:linear-gradient(to_bottom,black_50%,transparent)]" />
        {title && (
          <div className="absolute inset-x-0 bottom-0 px-5 md:px-10" aria-hidden="true">
            <p className="side-kicker truncate">{campaign.name}</p>
            <p className="scene-title truncate">{title}</p>
          </div>
        )}
      </div>
    )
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
