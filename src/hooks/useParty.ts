import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import type { PartyView } from '@/games/party/types'
import type { Bilingual } from '@/games/types'
import { ApiError, choosePartyRules, getParty } from '@/lib/api'
import type { SideView } from '@/lib/side-panel'
import { useCombatStore } from '@/stores/combatStore'

/** Someone new gets their numbers a moment after they have joined. */
const POLL_MS = 4000
const POLLS = 15

/** Who travels with the player, as the server has it. */
export function useParty(campaignId: string, systemId: string | null, reload: unknown) {
  const [view, setView] = useState<PartyView | null>(null)
  /** missing: migration 022 has not been run. */
  const [status, setStatus] = useState<'loading' | 'ready' | 'missing' | 'failed'>('loading')
  const alive = useRef(true)
  useEffect(() => {
    alive.current = true
    return () => { alive.current = false }
  }, [])

  const receive = useCallback((next: PartyView) => {
    if (!alive.current) return
    setStatus('ready')
    // Answers can arrive in another order than they were asked for.
    setView((now) => (now && now.version > next.version ? now : next))
  }, [])
  const load = useCallback(async () => {
    try { receive((await getParty(campaignId)).party) } catch (err) {
      if (alive.current) setStatus((now) => (err instanceof ApiError && err.code === 'needs_migration' ? 'missing' : now === 'ready' ? now : 'failed'))
    }
  }, [campaignId, receive])
  useEffect(() => { if (systemId) void load() }, [systemId, load, reload])

  const waiting = !!view?.members.some((m) => m.presence === 'here' && !m.card)
  useEffect(() => {
    if (!waiting) return
    let left = POLLS
    const timer = setInterval(() => { if (left-- > 0) void load(); else clearInterval(timer) }, POLL_MS)
    return () => clearInterval(timer)
  }, [waiting, load])

  const choose = async (rules: PartyView['choices'][number]) => { receive((await choosePartyRules(campaignId, rules, systemId!)).party) }
  return { view, status, receive, load, choose, waiting }
}

/** Companions in the tracker of a D&D fight follow the group. */
export function useAllies(view: PartyView | null, names: Map<string, string>, pick: (text: Bilingual) => string) {
  const inCombat = useCombatStore((s) => s.inCombat)
  useEffect(() => {
    if (!inCombat || !view?.initiative) return
    useCombatStore.getState().setAllies(view.members.flatMap((m) => (m.presence === 'here' && m.card?.rules === 'dnd-2024' && view.initiative![m.npcId] !== undefined ? [{
      id: m.npcId, name: names.get(m.npcId) ?? '?', initiative: view.initiative![m.npcId], hp: m.card.health ?? { current: 1, max: 1 }, ac: m.card.ac ?? 0, isPlayer: false,
      ...(!m.card.health && { look: pick(m.card.look ?? ['Okända värden', 'Unknown numbers']) }), conditions: m.card.conditions as never[],
    }] : [])))
  }, [inCombat, view, names, pick])
}

export interface PartyTools {
  view: PartyView | null
  status: 'loading' | 'ready' | 'missing' | 'failed'
  load: () => Promise<void>
  choose: (rules: PartyView['choices'][number]) => Promise<void>
  /** Puts something to say in the player's field. Nothing happens until they send it. */
  suggest: (line: Bilingual) => void
  /** The line put there last, while it can still be taken back. */
  suggested: string | null
  takeBack: () => void
  /** The cursor in the field, on every screen size. */
  toField: () => void
  show: (view: SideView) => void
  names: { own: Bilingual; group: Bilingual }
  inFight: boolean
  kits: number
}
export const PartyContext = createContext<PartyTools | null>(null)
/** Null on pages where there is no story to say anything in. */
export const usePartyTools = () => useContext(PartyContext)
