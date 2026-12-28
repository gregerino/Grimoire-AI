import { useCallback, useEffect, useState } from 'react'
import { Button } from '@/components/ui/Button'
import { useJournal } from '@/hooks/useJournal'
import { say } from '@/lib/errors'
import { useTr } from '@/lib/i18n'
import { dispositionLabel } from '@/lib/labels'
import { findPossibleDuplicates, resolveMerged } from '@/lib/npc-match'
import { supabase } from '@/lib/supabase'
import type { Npc, NpcReview } from '@/types/database'

interface Props {
  campaignId: string
  npcs: Npc[]
  onChanged: () => void
}

const describe = (npc: Npc) => [npc.name, npc.occupation ?? npc.race ?? npc.location].filter(Boolean).join(', ')

/** Questions about who is who. Nothing is merged unless the player says so. */
export function NpcReviews({ campaignId, npcs, onChanged }: Props) {
  const tr = useTr()
  const [reviews, setReviews] = useState<NpcReview[]>([])
  const [failed, setFailed] = useState(false)
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    // Missing before migration 018, in which case there is nothing to ask.
    const { data } = await supabase.from('npc_reviews').select('*').eq('campaign_id', campaignId).eq('status', 'open').order('created_at')
    setReviews((data ?? []) as NpcReview[])
  }, [campaignId])
  useEffect(() => { void load() }, [load])

  const run = async (work: () => Promise<boolean>) => {
    setBusy(true)
    setFailed(false)
    const worked = await work().catch(() => false)
    setFailed(!worked)
    await load()
    onChanged()
    setBusy(false)
  }

  /** Files the memory with the person the player picked, or with someone new. */
  const answer = (review: NpcReview, picked: Npc | null) => run(async () => {
    // Claiming the question first means a double click cannot file it twice.
    const { data: claimed } = await supabase
      .from('npc_reviews').update({ status: 'resolved' }).eq('id', review.id).eq('status', 'open').select('id')
    if (!claimed?.length) return true
    const reopen = async () => {
      await supabase.from('npc_reviews').update({ status: 'open' }).eq('id', review.id)
      return false
    }

    let npcId = picked?.id
    if (!npcId) {
      const { data } = await supabase.from('npcs').insert({
        campaign_id: campaignId,
        name: review.npc_name,
        race: review.met?.race ?? null,
        description: review.met?.description ?? null,
        disposition: ['friendly', 'neutral', 'hostile'].includes(review.met?.disposition ?? '') ? review.met!.disposition : 'neutral',
        distinct_from: review.candidate_ids,
      }).select('id').single()
      if (!data) return reopen()
      npcId = (data as { id: string }).id
    }
    if (review.interaction?.summary) {
      const { error } = await supabase.from('npc_interaction_logs').insert({
        campaign_id: campaignId,
        npc_id: npcId,
        session_id: review.session_id,
        interaction_type: review.interaction.type ?? 'other',
        summary: review.interaction.summary,
        sentiment: review.interaction.sentiment ?? null,
        created_at: review.created_at,
      })
      if (error) {
        if (!picked) await supabase.from('npcs').delete().eq('id', npcId)
        return reopen()
      }
    }
    return true
  })

  const samePerson = (a: Npc, b: Npc) => run(async () => {
    // The fuller name stays. The other entry is kept and can be separated again.
    const [keep, other] = a.name.length >= b.name.length ? [a, b] : [b, a]
    const { error } = await supabase.from('npcs').update({ merged_into: keep.id }).eq('id', other.id)
    return !error
  })

  const differentPeople = (a: Npc, b: Npc) => run(async () => {
    const { error } = await supabase.from('npcs').update({ distinct_from: [...(a.distinct_from ?? []), b.id] }).eq('id', a.id)
    return !error
  })

  const duplicates = findPossibleDuplicates(npcs)
  if (reviews.length === 0 && duplicates.length === 0) return null

  return (
    <section aria-label={tr('Vem är vem?', 'Who is who?')} className="space-y-4 border-l-2 border-gold pl-4">
      {failed && <p role="alert" className="text-sm text-blood-light">{say('saveFailed')}</p>}

      {reviews.map((review) => {
        const candidates = [...new Map(
          npcs.filter((n) => review.candidate_ids.includes(n.id)).map((n) => resolveMerged(n, npcs)).map((n) => [n.id, n]),
        ).values()]
        const about = review.interaction?.summary ?? review.met?.description
        return (
          <div key={review.id}>
            <p className="text-base text-parchment">{tr(`Vem är ${review.npc_name}?`, `Who is ${review.npc_name}?`)}</p>
            {about && <p className="font-body text-lg leading-snug text-parchment-dark">{about}</p>}
            <div className="mt-2 flex flex-wrap gap-2">
              {candidates.map((npc) => (
                <Button key={npc.id} size="sm" variant="outline" className="h-auto min-h-8 py-1 text-left" disabled={busy} onClick={() => void answer(review, npc)}>{describe(npc)}</Button>
              ))}
              <Button size="sm" variant="ghost" disabled={busy} onClick={() => void answer(review, null)}>{tr('Någon ny', 'Someone new')}</Button>
            </div>
          </div>
        )
      })}

      {duplicates.map(([a, b]) => (
        <div key={`${a.id}:${b.id}`}>
          <p className="text-base text-parchment">
            {tr(`Är ${a.name} och ${b.name} samma person?`, `Are ${a.name} and ${b.name} the same person?`)}
          </p>
          <div className="mt-2 grid gap-3 sm:grid-cols-2">{[a, b].map((n) => <Card key={n.id} npc={n} />)}</div>
          <p className="mt-2 text-sm text-stone">{tr('Om du slår ihop dem visas de som en person. Minnen, anteckningar och uppdrag från båda finns kvar, och du kan dela på dem igen.', 'If you merge them they are shown as one person. Memories, notes and quests from both are kept, and you can separate them again.')}</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <Button size="sm" variant="outline" className="h-10" disabled={busy} onClick={() => void samePerson(a, b)}>{tr('Slå ihop', 'Merge')}</Button>
            <Button size="sm" variant="ghost" className="h-10" disabled={busy} onClick={() => void differentPeople(a, b)}>{tr('Olika personer', 'Different people')}</Button>
          </div>
        </div>
      ))}
    </section>
  )
}

/** What is known about one of the two, to compare. Unknown things are left out. */
function Card({ npc }: { npc: Npc }) {
  const tr = useTr()
  const { entries, quests, places } = useJournal()
  const place = places.find((p) => p.id === npc.location_id)?.name ?? npc.location
  const notes = entries.filter((e) => e.speaker_npc_id === npc.id || e.npc_ids.includes(npc.id)).length
  const facts = [npc.race, npc.occupation, place, dispositionLabel(npc.disposition, tr), npc.is_alive === false && tr('Död', 'Dead')].filter(Boolean)
  const linked = quests.filter((q) => q.source_npc_id === npc.id)
  return (
    <div className="min-w-0 rounded-md border border-navy p-3 [overflow-wrap:anywhere]">
      <p className="font-display text-lg leading-snug text-parchment">{npc.name}</p>
      <p className="text-sm text-stone">{facts.join(' · ')}</p>
      {npc.description && <p className="mt-1 font-body text-base leading-snug text-parchment-dark">{npc.description}</p>}
      {linked.length > 0 && <p className="mt-1 text-sm text-stone">{tr('Uppdrag', 'Quests')}: {linked.map((q) => q.title).join(', ')}</p>}
      {notes > 0 && <p className="mt-1 text-sm text-stone">{tr('Dina anteckningar', 'Your notes')}: {notes}</p>}
    </div>
  )
}
