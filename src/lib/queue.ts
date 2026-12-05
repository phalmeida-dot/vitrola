import type { RepeatMode } from '../types'

/** When a track finishes. Repeat one replays it. Repeat all wraps. Off stops after the last. */
export function indexAfterEnd(index: number, length: number, repeat: RepeatMode): number | null {
  if (length <= 0 || index < 0) return null
  if (repeat === 'one') return index
  if (index + 1 < length) return index + 1
  if (repeat === 'all') return 0
  return null
}

/** The next button. Repeat one does not trap it. */
export function indexAfterNext(index: number, length: number, repeat: RepeatMode): number | null {
  if (length <= 0 || index < 0) return null
  if (index + 1 < length) return index + 1
  if (repeat === 'all') return 0
  return null
}

export function indexAfterPrev(
  index: number,
  length: number,
  repeat: RepeatMode,
  positionSec: number,
): { index: number; restart: boolean } {
  if (length <= 0) return { index: 0, restart: true }
  if (positionSec > 3) return { index, restart: true }
  if (index > 0) return { index: index - 1, restart: false }
  if (repeat === 'all') return { index: length - 1, restart: false }
  return { index, restart: true }
}

export function shuffledAround(ids: string[], currentIndex: number, rng: () => number = Math.random): string[] {
  if (ids.length <= 1) return ids.slice()
  const current = ids[currentIndex]
  const rest = ids.filter((_, i) => i !== currentIndex)
  for (let i = rest.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    const swap = rest[i]!
    rest[i] = rest[j]!
    rest[j] = swap
  }
  return current === undefined ? rest : [current, ...rest]
}

export function moveItem<T>(list: T[], from: number, to: number): T[] {
  if (from === to || from < 0 || to < 0 || from >= list.length || to >= list.length) return list.slice()
  const next = list.slice()
  const [item] = next.splice(from, 1)
  next.splice(to, 0, item as T)
  return next
}

export function dedupe(ids: string[]): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const id of ids) {
    if (seen.has(id)) continue
    seen.add(id)
    out.push(id)
  }
  return out
}
