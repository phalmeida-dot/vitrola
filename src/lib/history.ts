const KEY = 'vitrola-history'

export function readHistory(): string[] {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || '[]') as unknown
    return Array.isArray(raw) ? raw.filter((id): id is string => typeof id === 'string') : []
  } catch {
    return []
  }
}

export function pushHistory(id: string) {
  if (!id) return
  const next = [id, ...readHistory().filter((item) => item !== id)].slice(0, 40)
  try {
    localStorage.setItem(KEY, JSON.stringify(next))
  } catch {
    /* private mode */
  }
}
