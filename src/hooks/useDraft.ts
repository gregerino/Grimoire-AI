import { useCallback, useState } from 'react'

/** Text the player is writing. Survives a reload and stays with its campaign. */
export function useDraft(key: string): [string, (next: string | ((prev: string) => string)) => void] {
  const storageKey = `grimoire-draft:${key}`
  const [value, setValue] = useState(() => {
    try {
      return localStorage.getItem(storageKey) ?? ''
    } catch {
      return ''
    }
  })

  const update = useCallback(
    (next: string | ((prev: string) => string)) => {
      setValue((prev) => {
        const text = typeof next === 'function' ? next(prev) : next
        try {
          if (text) localStorage.setItem(storageKey, text)
          else localStorage.removeItem(storageKey)
        } catch { /* storage blocked: the draft lives until reload */ }
        return text
      })
    },
    [storageKey],
  )
  return [value, update]
}
