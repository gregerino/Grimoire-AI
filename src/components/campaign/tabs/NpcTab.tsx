import { useState } from 'react'
import { NpcDetailModal } from '@/components/campaign/NpcDetailModal'
import { NpcList } from '@/components/campaign/NpcList'
import { NpcReviews } from '@/components/campaign/NpcReviews'
import { useJournal } from '@/hooks/useJournal'
import { useRealtimeTable } from '@/hooks/useRealtimeTable'
import { resolveMerged } from '@/lib/npc-match'
import type { NpcInteractionLog } from '@/types/database'

interface Props {
  campaignId: string
  /** Opens this person straight away. */
  focusId?: string | null
  onOpenChapter?: (sessionId: string) => void
}

/** The people on the campaign page. In play they are shown in the side panel. */
export function NpcTab({ campaignId, focusId = null, onOpenChapter }: Props) {
  // The same rows as the notes and quests that link to people.
  const { rows: all, refetch } = useJournal().npcTable
  const { rows: logs } = useRealtimeTable<NpcInteractionLog>({ table: 'npc_interaction_logs', campaignId })
  const [selectedId, setSelectedId] = useState<string | null>(focusId)
  const row = all.find((n) => n.id === selectedId)
  const selected = row ? resolveMerged(row, all) : null

  return (
    <div className="space-y-5">
      <NpcReviews campaignId={campaignId} npcs={all} onChanged={() => void refetch()} />
      <NpcList campaignId={campaignId} logs={logs} onOpen={setSelectedId} />
      {selected && (
        <NpcDetailModal
          key={selected.id} npc={selected} logs={logs} onClose={() => setSelectedId(null)}
          onOpenChapter={onOpenChapter && ((sessionId) => { setSelectedId(null); onOpenChapter(sessionId) })}
        />
      )}
    </div>
  )
}
