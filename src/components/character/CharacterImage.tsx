import { useEffect, useRef, useState, type ChangeEvent, type ReactNode } from 'react'
import { ImagePlus, UserRound } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'
import { Lightbox } from '@/components/ui/Lightbox'
import { loadCharacterImage, removeCharacterImage, saveCharacterImage, UnreadableImage } from '@/lib/character-image'
import { useTr, type Tr } from '@/lib/i18n'

const problem = (err: unknown, tr: Tr) => err instanceof UnreadableImage
  ? tr('Filen gick inte att läsa som bild. Prova en JPG eller PNG.', 'The file could not be read as a picture. Try a JPG or PNG.')
  : tr('Bilden kunde inte sparas. Försök igen.', 'The picture could not be saved. Try again.')

/** The player's own picture of their character. `children`, such as the name, stand beside it. */
export function CharacterImage({ campaignId, name, children }: { campaignId: string; name: string | null; children?: ReactNode }) {
  const tr = useTr()
  const file = useRef<HTMLInputElement>(null)
  const [image, setImage] = useState<string | null>(null)
  const [status, setStatus] = useState<'loading' | 'unavailable' | 'failed' | 'ready'>('loading')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [enlarged, setEnlarged] = useState(false)
  const [confirming, setConfirming] = useState(false)

  useEffect(() => {
    let current = true
    loadCharacterImage(campaignId).then(
      (found) => { if (current) { setImage(found.image); setStatus(found.available ? 'ready' : 'unavailable') } },
      () => { if (current) setStatus('failed') },
    )
    return () => { current = false }
  }, [campaignId])

  const run = async (change: () => Promise<string | null>) => {
    setSaving(true)
    setError(null)
    try {
      setImage(await change())
    } catch (err) {
      setError(problem(err, tr))
    }
    setSaving(false)
  }

  const choose = (e: ChangeEvent<HTMLInputElement>) => {
    const chosen = e.target.files?.[0]
    // Otherwise choosing the same file again does nothing.
    e.target.value = ''
    if (chosen) void run(() => saveCharacterImage(campaignId, chosen))
  }

  if (status === 'unavailable') return children
  if (status === 'failed') return <>{children}<p className="mb-4 text-sm text-stone">{tr('Karaktärens bild kunde inte hämtas.', "The character's picture could not be loaded.")}</p></>

  const label = name ? tr(`Bild på ${name}`, `Picture of ${name}`) : tr('Bild på karaktären', 'Picture of the character')
  return (
    <div className="mb-4 flex items-center gap-4" aria-busy={status === 'loading' || saving}>
      {image ? (
        <button onClick={() => setEnlarged(true)} className="shrink-0 rounded-lg focus-ring" aria-label={tr('Visa bilden större', 'Show the picture larger')}>
          <img src={image} alt={label} className="h-24 w-24 rounded-lg border border-navy object-cover object-[50%_25%]" />
        </button>
      ) : (
        <div className="flex h-24 w-24 shrink-0 items-center justify-center rounded-lg border border-dashed border-navy text-stone">
          <UserRound className="h-8 w-8" strokeWidth={1.5} aria-hidden="true" />
        </div>
      )}
      <div className="min-w-0">
        {children}
        <div className={`flex flex-wrap gap-2 ${children ? 'mt-2' : ''}`}>
          <Button size="sm" variant="outline" loading={saving} disabled={status === 'loading'} icon={<ImagePlus className="h-4 w-4" aria-hidden="true" />} onClick={() => file.current?.click()}>
            {image ? tr('Byt bild', 'Change picture') : tr('Lägg till bild', 'Add a picture')}
          </Button>
          {image && <Button size="sm" variant="ghost" disabled={saving} onClick={() => setConfirming(true)}>{tr('Ta bort bilden', 'Remove the picture')}</Button>}
        </div>
        {error && <p role="alert" className="mt-2 text-sm text-blood-light">{error}</p>}
      </div>
      <input ref={file} type="file" accept="image/*" hidden onChange={choose} aria-label={tr('Välj en bild på karaktären', 'Choose a picture of the character')} />

      {enlarged && image && <Lightbox src={image} alt={label} label={name ?? undefined} onClose={() => setEnlarged(false)} />}
      <ConfirmDialog
        open={confirming}
        title={tr('Ta bort bilden?', 'Remove the picture?')}
        message={tr('Bilden tas bort från karaktären. Du kan lägga till en ny när du vill.', 'The picture is removed from the character. You can add a new one whenever you like.')}
        confirmLabel={tr('Ta bort', 'Remove')}
        danger
        onConfirm={() => { setConfirming(false); void run(async () => { await removeCharacterImage(campaignId); return null }) }}
        onCancel={() => setConfirming(false)}
      />
    </div>
  )
}
