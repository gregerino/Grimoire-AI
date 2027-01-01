import { useCallback, useEffect, useRef, useState } from 'react'
import type { Action, RollInput } from '@/games/last-standing/engine'
import type { GameView } from '@/games/last-standing/view'
import { ApiError, gameAct, gameLeave, gameRoll, getGame, type RuleNote } from '@/lib/api'
import { toFantasyError } from '@/lib/errors'
import { tr } from '@/lib/i18n'
import { useDiceStore, type Cast } from '@/stores/diceStore'

/** The rolls that are new since the last state this page had. Each one keeps the id it was saved under. */
export function newCasts(before: GameView | null, after: GameView): Cast[] {
  if (!before) return []
  const known = new Set(before.log.map((e) => e.id))
  return after.log.filter((e) => !known.has(e.id)).flatMap((e) =>
    [...(e.outcome?.cast ? [e.outcome.cast] : []), ...e.facts.flatMap((f) => f.throws ?? [])].map((t, i) => ({ ...t, id: `${e.id}:${i}` })))
}

/** The saved state of a game whose rules the server calculates. */
export function useGame(campaignId: string, enabled: boolean, reload: unknown) {
  const [game, setGame] = useState<GameView | null>(null)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<RuleNote | null>(null)
  const working = useRef(false)
  /** Kept after a lost connection, so trying again cannot do the thing twice. */
  const unsure = useRef<{ key: string; id: string } | null>(null)

  /** Answers can arrive in another order than they were sent. */
  const latest = useRef<GameView | null>(null)
  const receive = useCallback((next: GameView) => {
    if (latest.current && latest.current.version > next.version) return
    latest.current = next
    setGame(next)
  }, [])
  /** For answers to something the player just did. The dice go first, so that nothing else tells the result. */
  const arrive = useCallback((next: GameView) => {
    if (!latest.current || latest.current.version <= next.version) useDiceStore.getState().present(campaignId, newCasts(latest.current, next))
    receive(next)
  }, [campaignId, receive])
  const say = (sv: string, en: string) => setNotice({ text: [sv, en], page: null })

  const load = useCallback(async () => {
    try {
      receive((await getGame(campaignId)).game)
    } catch (err) {
      const text = err instanceof ApiError && err.code === 'needs_migration' ? tr('Databasen saknar migration 019.', 'The database lacks migration 019.') : toFantasyError(err)
      setNotice({ text: [text, text], page: null })
    }
  }, [campaignId, receive])
  useEffect(() => { if (enabled) void load() }, [enabled, load, reload])

  const step = async (kind: string, body: object, send: (id: string) => Promise<{ game: GameView }>): Promise<GameView | null> => {
    if (!game || working.current) return null
    working.current = true
    setBusy(true)
    setNotice(null)
    const key = JSON.stringify([kind, body, game.version])
    const id = unsure.current?.key === key ? unsure.current.id : crypto.randomUUID()
    try {
      const { game: next } = await send(id)
      unsure.current = null
      arrive(next)
      return next
    } catch (err) {
      unsure.current = null
      if (err instanceof ApiError && err.rule) setNotice(err.rule)
      else if (err instanceof ApiError && err.code === 'stale') {
        if (err.body.game) receive(err.body.game as GameView)
        say('Spelet ändrades i ett annat fönster. Här är det senaste läget.', 'The game was changed in another window. This is the latest state.')
      } else {
        unsure.current = { key, id }
        const text = toFantasyError(err)
        say(text, text)
      }
      return null
    } finally {
      working.current = false
      setBusy(false)
    }
  }

  return {
    game, busy, notice, receive: arrive, reload: load,
    note: setNotice,
    dismiss: () => setNotice(null),
    act: (action: Action) => step('act', action, (actionId) => gameAct(campaignId, { actionId, expectedVersion: game!.version, action })),
    roll: (input: RollInput & { rollId: string }) => step('roll', input, (actionId) => gameRoll(campaignId, { ...input, actionId, expectedVersion: game!.version })),
    leave: () => step('leave', {}, () => gameLeave(campaignId, { expectedVersion: game!.version })),
  }
}

/**
 * Whether the story should continue on its own after a step. In a fight it does
 * when the player's attack is settled, and again when the enemies have had their
 * turn. Steps without dice, such as drawing a weapon, are told with the next one.
 */
export function shouldTell(before: GameView, after: GameView): boolean {
  if (!after.untold || after.pending) return false
  const now = after.survivor.encounter
  if (!now || now.awareness !== 'detected' || after.survivor.dead) return true
  // The player has to answer an attack first.
  if (now.phase !== 'player') return false
  const then = before.survivor.encounter
  if (!then || then.id !== now.id || then.round !== now.round) return true
  // Several shots in one attack are told together.
  return !now.attack?.left && after.log.some((e) => !e.told && e.outcome)
}

/** The player's line in the story for what they have just done. */
export function whatHappened(game: GameView) {
  const untold = game.log.filter((e) => !e.told)
  const actions = untold.filter((e) => !e.outcome)
  return (actions.length > 0 ? actions : untold.slice(-1)).map((e) => e.title)
}
