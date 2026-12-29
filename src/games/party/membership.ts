// Who travels with the player. Pure functions: nobody is copied, and nothing a
// person owns or remembers is touched when they come or go.
import { RuleError } from '../rule-error'
import type { Agreement, Member, Presence, Role, When } from './types'

export type Members = Record<string, Member>

export const openPeriod = (m: Member | undefined) => { const last = m?.periods.at(-1); return last && !last.end ? last : null }
export const isMember = (m: Member | undefined): m is Member => !!m && !!openPeriod(m) && m.presence !== 'dead'
/** Someone at the player's side: the only ones who can act, see or help here. */
export const isHere = (m: Member | undefined): m is Member => isMember(m) && m.presence === 'here'

const blank = (npcId: string): Member => ({ npcId, presence: 'left', placeId: null, task: null, periods: [], agreements: [] })
const put = (all: Members, m: Member): Members => ({ ...all, [m.npcId]: m })
function known(all: Members, npcId: string): Member {
  const m = all[npcId]
  if (!isMember(m)) throw new RuleError('Personen hör inte till ditt sällskap.', 'That person is not travelling with you.')
  return m
}

/** Both have said yes. A second yes changes nothing. */
export function join(all: Members, input: { npcId: string; role: Role; until?: string | null; placeId: string | null; at: When }): Members {
  const before = all[input.npcId] ?? blank(input.npcId)
  if (before.presence === 'dead') throw new RuleError('Personen är död.', 'That person is dead.')
  const until = input.role === 'ally' ? input.until?.trim() || null : null
  if (input.role === 'ally' && !until) throw new RuleError('En tillfällig allierad behöver ett slutvillkor.', 'A temporary ally needs a condition that ends it.')
  const now = openPeriod(before)
  if (now && now.role === input.role && now.until === until) return before.presence === 'here' ? all : put(all, { ...before, presence: 'here', placeId: input.placeId })
  const periods = now ? [...before.periods.slice(0, -1), { ...now, end: input.at, endReason: 'role' }] : before.periods
  return put(all, { ...before, presence: 'here', placeId: input.placeId, periods: [...periods, { role: input.role, start: input.at, until }] })
}

export function wait(all: Members, npcId: string, placeId: string | null): Members {
  if (!placeId) throw new RuleError('Bestäm en känd plats att vänta på.', 'Decide on a known place to wait.')
  if (!isHere(all[npcId])) throw new RuleError('Personen är inte här.', 'That person is not here.')
  return put(all, { ...known(all, npcId), presence: 'waiting', placeId, task: null })
}
export function separate(all: Members, npcId: string, placeId: string | null): Members {
  const m = known(all, npcId)
  return put(all, { ...m, presence: 'separated', placeId: placeId ?? m.placeId, task: null })
}

/** Back together, with everything as it was. */
export function reunite(all: Members, npcId: string, here: string | null, near: (placeId: string) => boolean = (p) => p === here): Members {
  const m = known(all, npcId)
  if (m.presence === 'here') return all
  if (m.presence === 'waiting' && m.placeId && !near(m.placeId)) throw new RuleError('Personen väntar på en annan plats.', 'That person is waiting somewhere else.')
  return put(all, { ...m, presence: 'here', placeId: here })
}

function finish(all: Members, npcId: string, presence: Presence, at: When, reason: string): Members {
  const m = all[npcId]
  const now = openPeriod(m)
  if (!m || !now) return all
  return put(all, { ...m, presence, task: null, periods: [...m.periods.slice(0, -1), { ...now, end: at, endReason: reason }] })
}
export const part = (all: Members, npcId: string, at: When, reason: string): Members => finish(all, known(all, npcId).npcId, 'left', at, reason)
/** The person, their things and every memory stay. */
export const passAway = (all: Members, npcId: string, at: When): Members => finish(all, npcId, 'dead', at, 'death')

/** Back from the dead, by a rule or a decision the game master has made in the open. */
export function revive(all: Members, npcId: string, placeId: string | null, at: When): Members {
  const m = all[npcId]
  const before = m?.periods.at(-1)
  if (m?.presence !== 'dead' || !before) throw new RuleError('Personen är inte död.', 'That person is not dead.')
  return put(all, { ...m, presence: 'here', placeId, periods: [...m.periods, { role: before.role, start: at, until: before.until }] })
}

export function setTask(all: Members, npcId: string, task: string | null): Members {
  if (!isHere(all[npcId])) throw new RuleError('Personen är inte här.', 'That person is not here.')
  return put(all, { ...all[npcId], task: task?.trim().slice(0, 160) || null })
}

// ── Agreements ─────────────────────────────────────────────
/** A condition is only a proposal until the other one agrees. It can be made before anyone joins. */
export function propose(all: Members, npcId: string, a: { id: string; text: string; by: Agreement['by']; at: When }): Members {
  const m = all[npcId] ?? blank(npcId)
  if (m.agreements.some((x) => x.id === a.id || (x.status === 'proposed' && x.text === a.text))) return all
  return put(all, { ...m, agreements: [...m.agreements, { id: a.id, text: a.text.trim().slice(0, 300), status: 'proposed', by: a.by, made: a.at }] })
}
const NEXT: Record<Agreement['status'], Agreement['status'][]> = { proposed: ['active', 'declined'], active: ['kept', 'broken'], kept: [], broken: [], declined: [] }
export function settle(all: Members, npcId: string, id: string, status: Agreement['status'], at: When): Members {
  const m = all[npcId]
  const found = m?.agreements.find((x) => x.id === id)
  if (!m || !found) throw new RuleError('Överenskommelsen finns inte.', 'There is no such agreement.')
  if (found.status === status) return all
  if (!NEXT[found.status].includes(status)) throw new RuleError('Överenskommelsen är redan avgjord.', 'That agreement is already settled.')
  return put(all, { ...m, agreements: m.agreements.map((x) => (x.id === id ? { ...x, status, ...(status !== 'active' && { settled: at }) } : x)) })
}
