import { useState } from 'react'

/** The value from before the dice were thrown, until they lie still. */
export function useHeld<T>(value: T, held: boolean): T {
  const [shown, setShown] = useState<{ value: T }>({ value })
  if (!held && shown.value !== value) setShown({ value })
  return held ? shown.value : value
}
