import { useState } from 'react'
import { readLocal, takeOld, writeLocal } from '@/lib/local'
import { useAuthStore } from '@/stores/authStore'
import { useLocal } from './useLocal'

/** Text the player is writing. Survives a reload and stays with its player and campaign. */
export function useDraft(key: string): [string, (next: string | ((prev: string) => string)) => void] {
  const userId = useAuthStore((s) => s.user?.id ?? '')
  // Only the owner can open the campaign, so an older draft for it is theirs.
  useState(() => {
    const old = takeOld(`grimoire-draft:${key}`)
    if (old && !readLocal(userId, `draft:${key}`, '')) writeLocal(userId, `draft:${key}`, old)
  })
  return useLocal(`draft:${key}`, '')
}
