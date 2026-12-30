import { useCallback, useEffect, useRef, useState } from 'react'
import type { PartyView } from '@/games/party/types'
import type { GameView, LogEntry } from '@/games/last-standing/view'
import { ApiError, createSession, getCharacterSheet, getMessages, saveMessage, sendChatMessage, summarizeSession, updateSession } from '@/lib/api'
import type { GameState, RuleNote } from '@/lib/api'
import { toFantasyError } from '@/lib/errors'
import { tr } from '@/lib/i18n'
import type { Change } from '@/lib/journal'
import type { Moment } from '@/lib/moment'
import { loadMoment } from '@/lib/moments'
import { cleanNarrative, toModelMessage } from '@/lib/narrative'
import { supabase } from '@/lib/supabase'
import { useCombatStore } from '@/stores/combatStore'
import { newCast, useDiceStore, type Cast } from '@/stores/diceStore'
import { useInventoryStore } from '@/stores/inventoryStore'
import { useTimeStore } from '@/stores/timeStore'
import type { AiProvider, Campaign, Session } from '@/types/database'
import type { Condition } from '@/types/combat'

export interface PlayMessage {
  id: string
  role: 'user' | 'assistant'
  content: string
  /** Shared by the player's line and its answer. Missing on old messages. */
  turnId?: string
  mechanics?: LogEntry[] | null
  /** What the turn changed, from saved data. */
  changes?: Change[] | null
  /** False while the reply is on its way: it cannot be quoted yet. */
  saved?: boolean
  /** Keeps its place on the page when the reply gets its saved id. */
  key?: string
}

interface StoredMessage extends Omit<PlayMessage, 'turnId'> {
  turn_id?: string | null
  created_at: string
  suggested_actions?: string[] | null
}

interface Options {
  campaignId: string
  ttsLanguage: string
  onStoryChunk: (chunk: string) => void
  onStoryDone: () => void
  onGameState: (state: GameState) => void
  onGame: (game: GameView) => void
  onRuleNote: (note: RuleNote) => void
  onParty: (party: PartyView) => void
  onThrows: (casts: Cast[]) => void
  /** The turn does not fit. The text goes back to the player. */
  onTooLong: (text: string) => void
}

/** A reply may still be on its way if the page was reloaded while it streamed. */
const LATE_REPLY_MS = 60_000
const LATE_REPLY_POLL_MS = 4_000

const toMessages = (stored: StoredMessage[]): PlayMessage[] =>
  stored.map(({ id, role, content, turn_id, mechanics, changes }) => ({ id, role, content: role === 'assistant' ? cleanNarrative(content) : content, turnId: turn_id ?? undefined, mechanics, changes, saved: true }))

/**
 * Everything about where the story is and what was said. Opening the page only
 * reads. A session is created when the player sends the first message.
 */
export function usePlaySession({ campaignId, ttsLanguage, onStoryChunk, onStoryDone, onGameState, onGame, onRuleNote, onParty, onThrows, onTooLong }: Options) {
  const [campaign, setCampaign] = useState<Campaign | null>(null)
  const [moment, setMoment] = useState<Moment | null>(null)
  const [sessions, setSessions] = useState<Session[]>([])
  const [session, setSession] = useState<Session | null>(null)
  const [messages, setMessages] = useState<PlayMessage[]>([])
  const [suggestions, setSuggestions] = useState<string[]>([])
  const [loading, setLoading] = useState(true)
  const [loadFailed, setLoadFailed] = useState(false)
  const [streaming, setStreaming] = useState(false)
  const [ending, setEnding] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [waitingForLateReply, setWaitingForLateReply] = useState(false)
  // Blocks a second send before React has re-rendered with streaming = true.
  const busy = useRef(false)
  /** The id of a turn that may not have been saved, or did not fit. */
  const reusable = useRef<string | null>(null)
  // A late answer must not change shared state after the player has moved on.
  const alive = useRef(true)
  useEffect(() => {
    alive.current = true
    return () => { alive.current = false }
  }, [])

  /** Reads the saved state. Pass resume = false to stay on the current screen. */
  const refresh = useCallback(async (resume: boolean) => {
    const { data, error: campaignError } = await supabase.from('campaigns').select('*').eq('id', campaignId).single()
    if (campaignError || !data) throw new Error(campaignError?.message ?? 'Campaign not found')
    const current = data as Campaign
    const loaded = await loadMoment(current)
    if (!alive.current) return
    setCampaign(current)
    setSessions(loaded.sessions)
    setMoment(loaded.moment)
    void useTimeStore.getState().fetchTime(campaignId)

    if (!resume || !loaded.moment.resumeSessionId) return
    const { messages: stored } = (await getMessages(loaded.moment.resumeSessionId)) as { messages: StoredMessage[] }
    const last = stored[stored.length - 1]
    setSession(loaded.sessions.find((s) => s.id === loaded.moment.resumeSessionId) ?? null)
    setMessages(toMessages(stored))
    setSuggestions(last?.role === 'assistant' ? last.suggested_actions ?? [] : [])
    setWaitingForLateReply(last?.role === 'user' && Date.now() - new Date(last.created_at).getTime() < LATE_REPLY_MS)
  }, [campaignId])

  const open = useCallback(async () => {
    setLoading(true)
    setLoadFailed(false)
    try {
      await refresh(true)
    } catch {
      setLoadFailed(true)
    }
    setLoading(false)
  }, [refresh])

  useEffect(() => {
    useCombatStore.getState().openCampaign(campaignId)
    void open()
  }, [campaignId, open])

  /** Picks up a reply the server finished after this page was reloaded. */
  const fetchLateReply = useCallback(async (sessionId: string): Promise<boolean> => {
    const { messages: stored } = (await getMessages(sessionId)) as { messages: StoredMessage[] }
    const last = stored[stored.length - 1]
    if (last?.role !== 'assistant') return false
    setMessages(toMessages(stored))
    setSuggestions(last.suggested_actions ?? [])
    return true
  }, [])

  useEffect(() => {
    if (!waitingForLateReply || !session) return
    let tries = 0
    const timer = setInterval(async () => {
      tries++
      const arrived = await fetchLateReply(session.id).catch(() => false)
      if (arrived || tries * LATE_REPLY_POLL_MS >= LATE_REPLY_MS) setWaitingForLateReply(false)
    }, LATE_REPLY_POLL_MS)
    return () => clearInterval(timer)
  }, [waitingForLateReply, session, fetchLateReply])

  const applyCombat = useCallback(async (state: GameState) => {
    const combat = useCombatStore.getState()
    if (state.combatStart) {
      const sheet = await getCharacterSheet(campaignId).then((r) => r.character).catch(() => null) as {
        name?: string; hp?: { current: number; max: number }; ac?: number; stats?: Record<string, number>; activeConditions?: Condition[]
      } | null
      const dexMod = Math.floor(((sheet?.stats?.DEX ?? 10) - 10) / 2)
      let initiative = state.combatStart.playerInitiative
      if (initiative === undefined || initiative === null) {
        const rolled = Math.floor(Math.random() * 20) + 1
        initiative = sheet ? rolled + dexMod : 10
        if (sheet) useDiceStore.getState().present(campaignId, [newCast('initiative', {
          title: ['Initiativ', 'Initiative'], dice: [{ sides: 20, value: rolled, counts: true }], bonus: dexMod ? [{ label: ['Smidighet', 'Dexterity'], value: dexMod }] : [],
          total: initiative, success: null, crit: null, auto: true,
        })])
      }
      combat.startCombat(state.combatStart.enemies, {
        name: sheet?.name || campaign?.character_name || tr('Du', 'You'),
        initiative,
        hp: { current: sheet?.hp?.current ?? campaign?.current_hp ?? 20, max: sheet?.hp?.max ?? campaign?.max_hp ?? 20 },
        ac: sheet?.ac ?? 10,
        conditions: sheet?.activeConditions ?? [],
      })
    }
    for (const d of state.combatDamage ?? []) combat.applyDamage(d.target, d.amount)
    for (const h of state.combatHealing ?? []) combat.applyHealing(h.target, h.amount)
    for (const c of state.conditionsApplied ?? []) combat.addCondition(c.target, c.condition as Condition)
    for (const c of state.conditionsLifted ?? []) combat.removeCondition(c.target, c.condition as Condition)
    if (state.deathSaveResult) {
      const player = useCombatStore.getState().initiativeOrder.find((c) => c.isPlayer)
      if (player?.hp.current === 0) combat.rollDeathSave(state.deathSaveResult.roll)
    }
    if (state.combatEnd) combat.endCombat()
  }, [campaignId, campaign])

  const requestReply = useCallback(async (sessionId: string, modelText: string, history: PlayMessage[], turnId?: string) => {
    setStreaming(true)
    setSuggestions([])
    setError(null)
    const key = crypto.randomUUID()
    const change = (more: Partial<PlayMessage>) => setMessages((prev) => prev.map((m) => (m.key === key ? { ...m, ...more } : m)))
    let raw = ''
    let shown = 0

    await sendChatMessage(
      {
        message: modelText,
        campaignId,
        sessionId,
        history: history.map(({ role, content }) => ({ role, content })),
        provider: campaign?.ai_provider,
        ttsLanguage,
        turnId,
        systemId: campaign?.system_id ?? undefined,
      },
      {
        onChunk: (chunk) => {
          if (!alive.current) return
          raw += chunk
          const content = cleanNarrative(raw)
          if (content.length > shown) {
            onStoryChunk(content.slice(shown))
            shown = content.length
          }
          setMessages((prev) => [...prev.filter((m) => m.key !== key), { id: key, key, role: 'assistant', content }])
        },
        onSuggestions: setSuggestions,
        onMechanics: (mechanics) => change({ mechanics }),
        onSaved: (id) => change({ id, saved: true }),
        onChanges: (changes) => change({ changes }),
        onGame: (game) => { if (alive.current) onGame(game) },
        onRuleNote: (note) => { if (alive.current) onRuleNote(note) },
        onThrows: (casts) => { if (alive.current) onThrows(casts) },
        onParty: (party) => { if (alive.current) onParty(party) },
        onSaveFailed: () => setError(tr(
          'Svaret kunde inte sparas. Kopiera det om du vill behålla det, och ladda sedan om sidan.',
          'The reply could not be saved. Copy it if you want to keep it, then reload the page.',
        )),
        onGameState: (state) => {
          if (!alive.current) return
          void applyCombat(state)
          onGameState(state)
        },
        onDone: () => {
          if (!alive.current) return
          onStoryDone()
          // The server has stored time, place, coins and health by now.
          void refresh(false).catch(() => {})
          void useInventoryStore.getState().fetchCurrency(campaignId)
        },
        onError: (err) => {
          if (!alive.current) return
          // A half reply is not saved, so it is not shown either.
          setMessages((prev) => prev.filter((m) => m.key !== key))
          if (err instanceof ApiError && err.code === 'too_long') {
            // Never cut short in silence. The same turn is used for the shorter text.
            reusable.current = turnId ?? null
            setMessages((prev) => prev.slice(0, history.length))
            onTooLong(modelText)
            setError(tr('Meddelandet är för långt för den valda nivån. Korta det, eller välj en högre nivå under Inställningar.', 'The message is too long for the chosen level. Shorten it, or choose a higher level in Settings.'))
            return
          }
          setError(toFantasyError(err))
        },
      },
    )
    setStreaming(false)
  }, [campaignId, campaign?.ai_provider, campaign?.system_id, ttsLanguage, onStoryChunk, onStoryDone, onGameState, onGame, onRuleNote, onParty, onThrows, onTooLong, applyCombat, refresh])

  /**
   * Sends one turn. Resolves to false if it could not be saved, in which case
   * the player's text must stay in the field.
   */
  const send = useCallback(async (displayed: string, modelText = toModelMessage(displayed)): Promise<boolean> => {
    if (busy.current || !displayed.trim()) return false
    busy.current = true
    setStreaming(true)
    setError(null)
    try {
      let active = session
      if (!active) {
        active = ((await createSession(campaignId)) as { session: Session }).session
        setSession(active)
      }
      const turnId = (reusable.current ??= crypto.randomUUID())
      const { message } = (await saveMessage(active.id, campaignId, 'user', displayed, turnId)) as { message: { id: string } }
      reusable.current = null
      setMessages((prev) => [...prev, { id: message.id, role: 'user', content: displayed, turnId, saved: true }])
      void requestReply(active.id, modelText, messages, turnId).finally(() => { busy.current = false })
      return true
    } catch (err) {
      busy.current = false
      setStreaming(false)
      setError(toFantasyError(err))
      return false
    }
  }, [session, campaignId, messages, requestReply])

  /** Asks for the reply to a turn that is saved but was never answered. */
  const retry = useCallback(async () => {
    const last = messages[messages.length - 1]
    if (busy.current || !session || last?.role !== 'user') return
    busy.current = true
    setWaitingForLateReply(false)
    try {
      if (await fetchLateReply(session.id)) {
        setError(null)
        return
      }
      await requestReply(session.id, toModelMessage(last.content), messages.slice(0, -1), last.turnId)
    } catch (err) {
      setError(toFantasyError(err))
    } finally {
      busy.current = false
    }
  }, [messages, session, fetchLateReply, requestReply])

  /** Ends the session and returns it with its diary entry. */
  const end = useCallback(async (): Promise<Session | null> => {
    if (!session || busy.current) return null
    busy.current = true
    setEnding(true)
    setError(null)
    try {
      await summarizeSession(session.id, campaignId, campaign?.character_name ?? undefined)
        .catch(() => updateSession(session.id, { ended_at: new Date().toISOString() }))
      const ended = session.id
      setSession(null)
      setMessages([])
      setSuggestions([])
      await refresh(false)
      const { data } = await supabase.from('sessions').select('*').eq('id', ended).single()
      return (data as Session | null) ?? null
    } catch (err) {
      setError(toFantasyError(err))
      return null
    } finally {
      busy.current = false
      setEnding(false)
    }
  }, [session, campaignId, campaign?.character_name, refresh])

  const setProvider = useCallback(async (provider: AiProvider) => {
    setCampaign((prev) => prev && { ...prev, ai_provider: provider })
    await supabase.from('campaigns').update({ ai_provider: provider }).eq('id', campaignId)
  }, [campaignId])

  const last = messages[messages.length - 1]
  return {
    campaign, moment, sessions, session, messages, suggestions, loading, loadFailed, streaming, ending, error,
    waitingForLateReply,
    unanswered: !streaming && !waitingForLateReply && last?.role === 'user',
    open, send, retry, end, setProvider, refresh,
    dismissError: () => setError(null),
  }
}
