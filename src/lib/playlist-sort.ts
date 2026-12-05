import type { Track } from '../types'

export type PlaylistSort = 'original' | 'title' | 'artist' | 'album' | 'added' | 'plays'
export type SortDir = 'asc' | 'desc'

export function sortPlaylist(tracks: Track[], key: PlaylistSort, dir: SortDir): Track[] {
  if (key === 'original') return dir === 'desc' ? [...tracks].reverse() : tracks.slice()
  const text = (a: string, b: string) => a.localeCompare(b, 'pt-BR', { sensitivity: 'base' })
  const sorted = tracks.slice().sort((a, b) => {
    if (key === 'title') return text(a.title, b.title) || text(a.artist, b.artist)
    if (key === 'artist') return text(a.artist, b.artist) || text(a.title, b.title)
    if (key === 'album') return text(a.album, b.album) || text(a.title, b.title)
    if (key === 'plays') return a.playCount - b.playCount || text(a.title, b.title)
    return a.addedAt - b.addedAt || text(a.title, b.title)
  })
  return dir === 'desc' ? sorted.reverse() : sorted
}

const memory = new Map<string, { key: PlaylistSort; dir: SortDir }>()

export function readPlaylistSort(id: string): { key: PlaylistSort; dir: SortDir } {
  const cached = memory.get(id)
  if (cached) return cached
  try {
    const raw = JSON.parse(localStorage.getItem(`vitrola-pl-sort:${id}`) || '') as { key?: PlaylistSort; dir?: SortDir }
    const key = raw.key && ['original', 'title', 'artist', 'album', 'added', 'plays'].includes(raw.key) ? raw.key : 'original'
    const dir: SortDir = raw.dir === 'desc' ? 'desc' : 'asc'
    const value = { key, dir }
    memory.set(id, value)
    return value
  } catch {
    return { key: 'original', dir: 'asc' }
  }
}

export function writePlaylistSort(id: string, value: { key: PlaylistSort; dir: SortDir }) {
  memory.set(id, value)
  try {
    localStorage.setItem(`vitrola-pl-sort:${id}`, JSON.stringify(value))
  } catch {
    /* private mode */
  }
}

export function readHeaderOpen(id: string): boolean {
  try {
    return localStorage.getItem(`vitrola-pl-head:${id}`) === 'open'
  } catch {
    return false
  }
}

export function writeHeaderOpen(id: string, open: boolean) {
  try {
    localStorage.setItem(`vitrola-pl-head:${id}`, open ? 'open' : 'shut')
  } catch {
    /* private mode */
  }
}
