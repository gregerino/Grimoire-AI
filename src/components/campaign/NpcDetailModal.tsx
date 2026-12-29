import { PersonCard } from '@/components/side/PersonCard'
import { Modal } from '@/components/ui/Modal'
import type { Npc, NpcInteractionLog } from '@/types/database'

interface Props {
  npc: Npc
  logs: NpcInteractionLog[]
  onClose: () => void
  onOpenChapter?: (sessionId: string) => void
}

/** The person's card over the campaign page. */
export function NpcDetailModal({ npc, logs, onClose, onOpenChapter }: Props) {
  return (
    <Modal open onClose={onClose} title={npc.name} size="lg">
      <PersonCard npc={npc} logs={logs} whole onGone={onClose} onLeave={onClose} onOpenChapter={onOpenChapter} />
    </Modal>
  )
}
