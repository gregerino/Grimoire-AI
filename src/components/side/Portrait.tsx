import { useEffect } from 'react'
import { ImageIcon, Loader2 } from 'lucide-react'
import { useTr } from '@/lib/i18n'
import { drawingOf, usePortraitStore } from '@/stores/portraitStore'
import type { Npc } from '@/types/database'
import { textLink, wideButton } from './styles'

/** The same button and the same picture for every person, in the group or not. Pictures cost money, so one is only made here. */
export function PortraitButton({ npc, wide = false }: { npc: Npc; wide?: boolean }) {
  const tr = useTr()
  const drawing = usePortraitStore(drawingOf(npc.id))
  const draw = usePortraitStore((s) => s.draw)
  const waiting = drawing.job?.status === 'ready'
  return (
    <button onClick={() => void draw(npc.id)} disabled={drawing.busy || waiting} className={wide ? wideButton : `${textLink} min-h-11 disabled:opacity-60`} aria-label={`${npc.portrait_url ? tr('Generera ny bild', 'Generate new image') : tr('Generera bild', 'Generate image')}: ${npc.name}`}>
      {drawing.busy ? <Loader2 className="h-5 w-5 shrink-0 animate-spin" aria-hidden="true" /> : <ImageIcon className="h-5 w-5 shrink-0" strokeWidth={1.5} aria-hidden="true" />}
      {drawing.busy ? tr('Skapar bild', 'Creating picture') : npc.portrait_url ? tr('Generera ny bild', 'Generate new image') : tr('Generera bild', 'Generate image')}
    </button>
  )
}

/** What the player has to know or decide about a picture. */
export function PortraitStatus({ npc }: { npc: Npc }) {
  const tr = useTr()
  const { job, busy, problem, passages, detail } = usePortraitStore(drawingOf(npc.id))
  const { draw, answer, look, dismiss } = usePortraitStore.getState()
  useEffect(() => { void look(npc.id) }, [look, npc.id])

  const text = problem && ({
    disabled: tr('Bilder är avstängda för kampanjen. Du kan slå på dem när du ändrar kampanjen.', 'Pictures are turned off for this campaign. You can turn them on when you edit the campaign.'),
    failed: `${detail ?? tr('Bilden kunde inte skapas.', 'The picture could not be created.')} ${tr('Inget har ändrats. Du kan försöka igen.', 'Nothing has changed. You can try again.')}`,
    stale: tr('Personen fick en annan bild medan den här skapades. Den andra behölls.', 'The person got another picture while this one was being made. The other one was kept.'),
    needs_migration: tr('Databasen saknar migration 022.', 'The database lacks migration 022.'),
    unclear: tr('Stycket säger inte hur personen ser ut. Välj ett annat.', 'That passage does not say how the person looks. Choose another.'),
  })[problem]

  return (
    <div className="space-y-3 empty:hidden [&:not(:empty)]:mt-3">
      {busy && job?.status !== 'ready' && <p role="status" className="text-base text-stone">{tr('Bilden skapas. Du kan stänga kortet under tiden.', 'The picture is being made. You can close the card meanwhile.')}</p>}
      {text && <p role="alert" className="text-base text-blood-light">{text}</p>}
      {job?.status === 'ready' && job.url && (
        <div role="group" aria-label={tr('Ny bild att ta ställning till', 'A new picture to decide on')} className="rounded-md border border-navy p-3">
          <p className="mb-2 text-lg text-parchment">{tr('Vill du byta till den nya bilden?', 'Do you want to change to the new picture?')}</p>
          <div className="flex gap-3">
            {npc.portrait_url && <figure className="min-w-0 flex-1"><img src={npc.portrait_url} alt={tr('Nuvarande bild', 'Current picture')} className="aspect-square w-full rounded-md border border-navy object-cover" /><figcaption className="mt-1 text-base text-stone">{tr('Nu', 'Now')}</figcaption></figure>}
            <figure className="min-w-0 flex-1"><img src={job.url} alt={tr('Ny bild', 'New picture')} className="aspect-square w-full rounded-md border border-gold object-cover" /><figcaption className="mt-1 text-base text-stone">{tr('Ny', 'New')}</figcaption></figure>
          </div>
          {detail && <p role="alert" className="mt-2 text-base text-blood-light">{detail}</p>}
          <div className="mt-3 flex flex-wrap gap-x-5">
            <button onClick={() => void answer(npc.id, true)} disabled={busy} className={`${textLink} min-h-11 font-semibold`}>{tr('Använd den nya', 'Use the new one')}</button>
            <button onClick={() => void answer(npc.id, false)} disabled={busy} className={`${textLink} min-h-11`}>{tr('Behåll den gamla', 'Keep the old one')}</button>
          </div>
        </div>
      )}
      {passages && (
        <div role="group" aria-label={tr('Välj beskrivning', 'Choose a description')} className="rounded-md border border-navy p-3">
          {passages.length > 0 ? (
            <>
              <p className="text-lg text-parchment">{tr(`Berättelsen har ingen sparad beskrivning av ${npc.name}. Välj ett stycke som säger hur personen ser ut, eller vänta på fler detaljer.`, `The story has no saved description of ${npc.name}. Choose a passage that says how they look, or wait for more details.`)}</p>
              <ul className="mt-2 divide-y divide-navy">
                {passages.map((p) => <li key={`${p.messageId}:${p.index}`}><button onClick={() => void draw(npc.id, p)} disabled={busy} className="min-h-11 w-full rounded-sm py-2 text-left text-base leading-snug text-parchment-dark hover:text-gold focus-ring">{p.text}</button></li>)}
              </ul>
            </>
          ) : <p className="text-lg text-parchment">{tr(`Berättelsen har inte sagt hur ${npc.name} ser ut än. Vänta på fler detaljer, eller be om en beskrivning i spelet.`, `The story has not said how ${npc.name} looks yet. Wait for more details, or ask for a description in the game.`)}</p>}
          <button onClick={() => dismiss(npc.id)} className={`${textLink} min-h-11`}>{tr('Vänta', 'Wait')}</button>
        </div>
      )}
    </div>
  )
}
