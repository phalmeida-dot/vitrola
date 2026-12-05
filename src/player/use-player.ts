import { useSyncExternalStore } from 'react'
import { engine, type PlayerSnapshot } from './engine'

export function usePlayerField<K extends keyof PlayerSnapshot>(key: K): PlayerSnapshot[K] {
  return useSyncExternalStore(
    engine.subscribe,
    () => engine.snap[key],
    () => engine.snap[key],
  )
}
