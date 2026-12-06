import type { Track } from '../types'

export const PLAYS_KEY = 'vitrola-plays'

export type PlayEntry = { count: number; lastPlayedAt: number }
export type PlayStore = { getItem(key: string): string | null; setItem(key: string, value: string): void }

const memory = new Map<string, string>()
const memoryStore: PlayStore = {
  getItem: (key) => memory.get(key) ?? null,
  setItem: (key, value) => {
    memory.set(key, value)
  },
}

export function defaultPlayStore(): PlayStore {
  try {
    if (typeof localStorage !== 'undefined') return localStorage
  } catch {
    /* node tests, private mode */
  }
  return memoryStore
}

function isEntry(value: unknown): value is PlayEntry {
  if (!value || typeof value !== 'object') return false
  const row = value as PlayEntry
  return Number.isFinite(row.count) && Number.isFinite(row.lastPlayedAt)
}

export function readPlays(store: PlayStore = defaultPlayStore()): Record<string, PlayEntry> {
  try {
    const raw = JSON.parse(store.getItem(PLAYS_KEY) || '{}') as unknown
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {}
    const out: Record<string, PlayEntry> = {}
    for (const [id, value] of Object.entries(raw as Record<string, unknown>)) {
      if (!id || !isEntry(value) || value.count <= 0) continue
      out[id] = { count: Math.max(0, Math.floor(value.count)), lastPlayedAt: Math.max(0, Math.floor(value.lastPlayedAt)) }
    }
    return out
  } catch {
    return {}
  }
}

export function writePlays(plays: Record<string, PlayEntry>, store: PlayStore = defaultPlayStore()): void {
  const compact: Record<string, PlayEntry> = {}
  for (const [id, entry] of Object.entries(plays)) {
    if (entry.count > 0) compact[id] = entry
  }
  store.setItem(PLAYS_KEY, JSON.stringify(compact))
}

/** Bring IndexedDB and localStorage into agreement, keeping the higher counts. */
export function migratePlays(tracks: Track[], store: PlayStore = defaultPlayStore()): { tracks: Track[]; patched: Track[] } {
  const stored = readPlays(store)
  const next: Record<string, PlayEntry> = { ...stored }
  const patched: Track[] = []
  const tracksOut = tracks.map((track) => {
    const saved = stored[track.id]
    const count = Math.max(track.playCount || 0, saved?.count || 0)
    const lastPlayedAt = Math.max(track.lastPlayedAt || 0, saved?.lastPlayedAt || 0) || null
    if (count > 0) next[track.id] = { count, lastPlayedAt: lastPlayedAt || 0 }
    else delete next[track.id]
    if (count === track.playCount && lastPlayedAt === track.lastPlayedAt) return track
    const updated = { ...track, playCount: count, lastPlayedAt }
    patched.push(updated)
    return updated
  })
  writePlays(next, store)
  return { tracks: tracksOut, patched }
}

export function forgetPlay(id: string, store: PlayStore = defaultPlayStore()): void {
  const plays = readPlays(store)
  if (!(id in plays)) return
  delete plays[id]
  writePlays(plays, store)
}

export function recordPlay(id: string, count: number, lastPlayedAt: number, store: PlayStore = defaultPlayStore()): void {
  const plays = readPlays(store)
  if (count > 0) plays[id] = { count, lastPlayedAt }
  else delete plays[id]
  writePlays(plays, store)
}

export function playlistPlayScore(trackIds: string[], tracks: Track[]): number {
  const counts = new Map(tracks.map((track) => [track.id, track.playCount] as const))
  let total = 0
  const seen = new Set<string>()
  for (const id of trackIds) {
    if (seen.has(id)) continue
    seen.add(id)
    total += counts.get(id) ?? 0
  }
  return total
}

/** The 3 most played playlists on this device; if nothing has been played, Audiofilia, Aline and the next largest. */
export function topHomePlaylists<T extends { name: string; trackIds: string[] }>(playlists: T[], tracks: Track[], limit = 3): T[] {
  if (playlists.length <= limit) return playlists.slice()
  const scored = playlists.map((playlist) => ({
    playlist,
    plays: playlistPlayScore(playlist.trackIds, tracks),
    size: playlist.trackIds.length,
  }))
  if (scored.some((row) => row.plays > 0)) {
    return scored
      .sort((a, b) => b.plays - a.plays || b.size - a.size || a.playlist.name.localeCompare(b.playlist.name, 'pt-BR'))
      .slice(0, limit)
      .map((row) => row.playlist)
  }
  const picked: T[] = []
  for (const name of ['Audiofilia', 'Aline']) {
    const hit = playlists.find((playlist) => playlist.name === name)
    if (hit) picked.push(hit)
  }
  const rest = playlists
    .filter((playlist) => !picked.includes(playlist))
    .sort((a, b) => b.trackIds.length - a.trackIds.length || a.name.localeCompare(b.name, 'pt-BR'))
  for (const playlist of rest) {
    if (picked.length >= limit) break
    picked.push(playlist)
  }
  return picked.slice(0, limit)
}
