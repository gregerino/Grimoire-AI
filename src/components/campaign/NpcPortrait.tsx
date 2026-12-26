import { useState } from 'react'
import { ImageIcon, Loader2, RefreshCw } from 'lucide-react'
import { Lightbox } from '@/components/ui/Lightbox'
import { generateNpcPortrait } from '@/lib/api'
import { useTr } from '@/lib/i18n'

interface Props {
  npcId: string
  portraitUrl: string | null
  name: string
  onPortraitGenerated?: (url: string) => void
}

/** Pictures cost money, so one is only made when the player asks for it. */
export function NpcPortrait({ npcId, portraitUrl, name, onPortraitGenerated }: Props) {
  const tr = useTr()
  const [url, setUrl] = useState(portraitUrl)
  const [loading, setLoading] = useState(false)
  const [failed, setFailed] = useState(false)
  const [enlarged, setEnlarged] = useState(false)

  const generate = async () => {
    setLoading(true)
    setFailed(false)
    try {
      const result = await generateNpcPortrait(npcId)
      if (result.url) {
        setUrl(result.url)
        onPortraitGenerated?.(result.url)
      } else setFailed(true)
    } catch {
      setFailed(true)
    }
    setLoading(false)
  }

  return (
    <div className="space-y-1">
      {url ? (
        <button onClick={() => setEnlarged(true)} className="block w-full overflow-hidden rounded-md focus-ring" aria-label={tr(`Visa ${name} i större format`, `Enlarge ${name}`)}>
          <img src={url} alt={name} className="aspect-square w-full object-cover" onError={() => setUrl(null)} />
        </button>
      ) : (
        <div className="flex aspect-square w-full items-center justify-center rounded-md bg-navy font-display text-5xl text-gold" aria-hidden="true">{name.charAt(0)}</div>
      )}
      <button onClick={() => void generate()} disabled={loading} className="flex w-full items-center justify-center gap-1.5 rounded-md py-1 text-sm text-stone hover:text-parchment focus-ring disabled:opacity-60">
        {loading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : url ? <RefreshCw className="h-4 w-4" aria-hidden="true" /> : <ImageIcon className="h-4 w-4" aria-hidden="true" />}
        {url ? tr('Ny bild', 'New picture') : tr('Skapa bild', 'Create picture')}
      </button>
      {failed && <p role="alert" className="text-sm text-blood-light">{tr('Bilden kunde inte skapas.', 'The picture could not be created.')}</p>}
      {enlarged && url && <Lightbox src={url} alt={name} label={name} onClose={() => setEnlarged(false)} />}
    </div>
  )
}
