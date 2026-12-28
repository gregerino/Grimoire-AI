// Decides where a returning player belongs. The start page and the play view
// both call resolveMoment, so they can never disagree about "where was I?".
// Reading a moment has no side effects: nothing is created, advanced or sent.
import type { Campaign, Session } from '../types/database'
import { closingExcerpt } from './narrative'

export type MomentKind = 'new' | 'ongoing' | 'returning' | 'partial'

export interface LatestMessage {
  session_id: string
  role: 'user' | 'assistant'
  content: string
  created_at: string
}

export interface MomentPlace {
  name: string
  parentName: string | null
  imageUrl: string | null
}

export interface Moment {
  kind: MomentKind
  /** When something last happened in the story. Null if it has not started. */
  lastPlayedAt: string | null
  /** Session to reopen. Only set while a session is in progress. */
  resumeSessionId: string | null
  /** Latest diary entry that can be read. */
  diarySessionId: string | null
  recap: string | null
  /** True when the recap was written as one, not cut from the end of a reply. */
  written: boolean
  /** What the player was doing: the main quest under way, or their own goal. */
  aim: string | null
  openQuestion: string | null
  place: MomentPlace | null
  time: { day: number; hour: number } | null
}

export interface MomentInput {
  campaign: Pick<Campaign, 'world_day' | 'world_hour'>
  sessions: Session[]
  /** Newest first. Only the latest few messages are needed. */
  latestMessages: LatestMessage[]
  place?: MomentPlace | null
  aim?: string | null
}

const ms = (iso: string | null | undefined) => (iso ? new Date(iso).getTime() : 0)

export function resolveMoment({ campaign, sessions, latestMessages, place = null, aim = null }: MomentInput): Moment {
  const newest = latestMessages[0] ?? null
  // Sessions that were opened but never played are not story events.
  const ended = sessions
    .filter((s) => s.ended_at)
    .sort((a, b) => ms(b.ended_at) - ms(a.ended_at))
  const latestEnded = ended[0] ?? null
  const diarySessionId = ended.find((s) => s.summary)?.id ?? latestEnded?.id ?? null

  if (!newest && !latestEnded) {
    return {
      kind: 'new',
      lastPlayedAt: null,
      resumeSessionId: null,
      diarySessionId: null,
      recap: null, written: false,
      openQuestion: null,
      place, aim,
      time: null,
    }
  }

  const time = { day: campaign.world_day ?? 1, hour: campaign.world_hour ?? 8 }
  const newestSession = newest ? sessions.find((s) => s.id === newest.session_id) ?? null : null
  // A session is in progress when it was never ended, or was picked up again
  // after it ended.
  const inProgress =
    !!newest &&
    !!newestSession &&
    (!newestSession.ended_at || ms(newest.created_at) > ms(newestSession.ended_at)) &&
    ms(newest.created_at) >= ms(latestEnded && latestEnded.id !== newestSession.id ? latestEnded.ended_at : null)

  if (inProgress) {
    const lastReply = latestMessages.find((m) => m.role === 'assistant' && m.session_id === newest.session_id)
    return {
      kind: 'ongoing',
      lastPlayedAt: newest.created_at,
      resumeSessionId: newest.session_id,
      diarySessionId,
      recap: closingExcerpt(lastReply?.content), written: false,
      openQuestion: null,
      place, aim,
      time,
    }
  }

  const lastPlayedAt =
    ms(newest?.created_at) > ms(latestEnded?.ended_at)
      ? newest!.created_at
      : latestEnded?.ended_at ?? newest?.created_at ?? null

  if (latestEnded?.recap || latestEnded?.summary) {
    return {
      kind: 'returning',
      lastPlayedAt,
      resumeSessionId: null,
      diarySessionId: latestEnded.summary ? latestEnded.id : diarySessionId,
      recap: latestEnded.recap || closingExcerpt(latestEnded.summary), written: !!latestEnded.recap,
      openQuestion: latestEnded.open_question || null,
      place, aim,
      time,
    }
  }

  // Older campaigns: show what is known and leave the rest out. Day 1, 08:00
  // is the column default, so it says nothing about when the story stopped.
  const untouchedClock = time.day === 1 && time.hour === 8
  const lastReply = latestMessages.find((m) => m.role === 'assistant')
  return {
    kind: 'partial',
    lastPlayedAt,
    resumeSessionId: null,
    diarySessionId,
    recap: closingExcerpt(lastReply?.content) ?? closingExcerpt(ended.find((s) => s.summary)?.summary), written: false,
    openQuestion: null,
    place, aim,
    time: untouchedClock ? null : time,
  }
}

/** One line for a campaign card. A place and an aim say more than a stray closing line. */
export const knownSituation = (m: Moment): string | null =>
  !m.written && m.aim ? [m.place?.name, m.aim].filter(Boolean).join(' · ') : null

/** Newest story event first. Campaigns that never started come last. */
export function byLastPlayed<T extends { moment: Moment; campaign: Pick<Campaign, 'created_at'> }>(a: T, b: T): number {
  const played = ms(b.moment.lastPlayedAt) - ms(a.moment.lastPlayedAt)
  return played !== 0 ? played : ms(b.campaign.created_at) - ms(a.campaign.created_at)
}
