import { useCallback, useState } from 'react'
import { readLocal, writeLocal } from '@/lib/local'
import { useAuthStore } from '@/stores/authStore'

type Update<T> = (next: T | ((prev: T) => T)) => void

/** State that this browser remembers for the signed-in player. */
export function useLocal<T>(key: string, fallback: T): [T, Update<T>] {
  const userId = useAuthStore((s) => s.user?.id ?? '')
  const [value, setValue] = useState<T>(() => readLocal(userId, key, fallback))
  const update = useCallback<Update<T>>((next) => {
    setValue((prev) => {
      const now = typeof next === 'function' ? (next as (prev: T) => T)(prev) : next
      writeLocal(userId, key, now === '' ? null : now)
      return now
    })
  }, [userId, key])
  return [value, update]
}
