import { useEffect, useRef, useState } from 'react'
import { searchJournal } from '@/lib/api'
import { SEARCH_GROUPS, type SearchHit } from '@/lib/journal'
import { useJournal } from './useJournal'

interface Result { query: string; hits: SearchHit[]; failed?: boolean }
const SEARCH_MIN = 2

/** Asks the server, which decides what the player knows. Answers are kept, so the way back is at once. */
export function useCampaignSearch(query: string) {
  const { campaignId } = useJournal()
  const wanted = query.trim()
  const kept = useRef(new Map<string, Result>())
  const [result, setResult] = useState<Result | null>(null)
  const [attempt, retry] = useState(0)

  useEffect(() => {
    if (wanted.length < SEARCH_MIN) return
    let current = true
    const before = kept.current.get(wanted)
    if (before) setResult(before)
    // Asked again even then: something may have been written or renamed since.
    const timer = setTimeout(() => {
      searchJournal(campaignId, wanted)
        .then((hits) => { const next = { query: wanted, hits }; kept.current.set(wanted, next); if (current) setResult(next) })
        .catch(() => { if (current && !before) setResult({ query: wanted, hits: [], failed: true }) })
    }, before ? 0 : 180)
    return () => { current = false; clearTimeout(timer) }
  }, [campaignId, wanted, attempt])

  const ready = wanted.length >= SEARCH_MIN && result ? result : null
  return {
    wanted, ready, waiting: wanted.length >= SEARCH_MIN && ready?.query !== wanted, retry: () => retry((n) => n + 1),
    hits: ready ? SEARCH_GROUPS.flatMap((g) => ready.hits.filter((h) => h.group === g)) : [],
  }
}
export type CampaignSearch = ReturnType<typeof useCampaignSearch>
