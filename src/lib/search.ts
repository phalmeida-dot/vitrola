import { type GroupBy, type SortKey, type Track } from '../types'

export type TrackFilters = {
  query?: string
  genre?: string
  artist?: string
  album?: string
  tag?: string
  favorite?: boolean
  plays?: 'top' | 'never'
  ids?: Iterable<string>
  alsoIds?: Iterable<string>
}

/** Accent- and case-folded, punctuation turned into spaces (so 1920's and 1920s match). */
export function searchKey(value: string): string {
  return value
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/['\u2018\u2019`´]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

export function queryTokens(query: string): string[] {
  return searchKey(query).split(' ').filter(Boolean)
}

/** Short tokens (a, on, me) must be whole words; longer ones may be a partial word, any order. */
function tokenHits(hay: string, token: string): boolean {
  if (token.length >= 3) return hay.includes(token)
  return hay.split(' ').some((word) => word === token)
}

/** Every query word must appear, in any order, in the joined fields. */
export function matchesQuery(query: string, ...parts: Array<string | null | undefined>): boolean {
  const tokens = queryTokens(query)
  if (!tokens.length) return true
  const hay = searchKey(parts.filter((part): part is string => Boolean(part)).join(' '))
  return tokens.every((token) => tokenHits(hay, token))
}

export function filterPlaylists<T extends { name: string }>(playlists: T[], query: string): T[] {
  if (!queryTokens(query).length) return playlists
  return playlists.filter((playlist) => matchesQuery(query, playlist.name))
}


export function trackIdsInNamedPlaylists(playlists: Array<{ name: string; trackIds: string[] }>, query: string): Set<string> {
  const ids = new Set<string>()
  if (!queryTokens(query).length) return ids
  for (const playlist of filterPlaylists(playlists, query)) {
    for (const id of playlist.trackIds) ids.add(id)
  }
  return ids
}

export function filterTracks(tracks: Track[], filters: TrackFilters): Track[] {
  const tokens = queryTokens(filters.query || '')
  const only = filters.ids ? new Set(filters.ids) : null
  const also = filters.alsoIds ? new Set(filters.alsoIds) : null
  return tracks.filter((track) => {
    if (filters.favorite && !track.favorite) return false
    if (filters.plays === 'top' && track.playCount <= 0) return false
    if (filters.plays === 'never' && track.playCount > 0) return false
    if (only && !only.has(track.id)) return false
    if (filters.genre && track.genre !== filters.genre) return false
    if (filters.artist && track.artist !== filters.artist) return false
    if (filters.album && track.album !== filters.album) return false
    if (filters.tag && !track.tags.includes(filters.tag)) return false
    if (!tokens.length) return true
    if (also && also.has(track.id)) return true
    return matchesQuery(
      filters.query || '',
      track.title,
      track.artist,
      track.album,
      track.genre,
      track.tags.join(' '),
      track.youtubeTitle,
      track.youtubeChannel,
    )
  })
}

export function sortTracks(tracks: Track[], sort: SortKey): Track[] {
  const out = tracks.slice()
  const text = (a: string, b: string) => a.localeCompare(b, 'pt-BR', { sensitivity: 'base' })
  out.sort((a, b) => {
    if (sort === 'title') return text(a.title, b.title) || text(a.artist, b.artist)
    if (sort === 'artist') return text(a.artist, b.artist) || text(a.title, b.title)
    if (sort === 'plays') return b.playCount - a.playCount || text(a.title, b.title)
    if (sort === 'recent') return (b.lastPlayedAt ?? 0) - (a.lastPlayedAt ?? 0) || b.addedAt - a.addedAt
    return b.addedAt - a.addedAt
  })
  return out
}

export type Group = { name: string; count: number; cover: string; ids: string[] }

export function groupTracks(tracks: Track[], by: Exclude<GroupBy, 'tracks'>): Group[] {
  const map = new Map<string, Group>()
  for (const track of tracks) {
    const names =
      by === 'tag' ? (track.tags.length ? track.tags : ['Sem tag']) : [valueFor(track, by) || 'Sem nome']
    for (const name of names) {
      const key = name
      const existing = map.get(key)
      if (existing) {
        existing.count += 1
        existing.ids.push(track.id)
      } else {
        map.set(key, { name, count: 1, cover: track.thumbnail, ids: [track.id] })
      }
    }
  }
  return [...map.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'pt-BR'))
}

function valueFor(track: Track, by: Exclude<GroupBy, 'tracks' | 'tag'>): string {
  if (by === 'artist') return track.artist
  if (by === 'album') return track.album
  return track.genre
}

export function uniqueValues(tracks: Track[], key: 'genre' | 'artist'): string[] {
  return [...new Set(tracks.map((track) => track[key]).filter(Boolean))].sort((a, b) =>
    a.localeCompare(b, 'pt-BR'),
  )
}
