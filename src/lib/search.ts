import { normalize } from './text'
import { needsReview, type GroupBy, type SortKey, type Track } from '../types'

export type TrackFilters = {
  query?: string
  genre?: string
  artist?: string
  album?: string
  tag?: string
  favorite?: boolean
  review?: boolean
  plays?: 'top' | 'never'
  ids?: Iterable<string>
}

export function filterTracks(tracks: Track[], filters: TrackFilters): Track[] {
  const tokens = normalize(filters.query || '')
    .split(/\s+/)
    .filter(Boolean)
  const only = filters.ids ? new Set(filters.ids) : null
  return tracks.filter((track) => {
    if (filters.favorite && !track.favorite) return false
    if (filters.review && !needsReview(track)) return false
    if (filters.plays === 'top' && track.playCount <= 0) return false
    if (filters.plays === 'never' && track.playCount > 0) return false
    if (only && !only.has(track.id)) return false
    if (filters.genre && track.genre !== filters.genre) return false
    if (filters.artist && track.artist !== filters.artist) return false
    if (filters.album && track.album !== filters.album) return false
    if (filters.tag && !track.tags.includes(filters.tag)) return false
    if (!tokens.length) return true
    const hay = normalize(
      [track.title, track.artist, track.album, track.genre, track.tags.join(' '), track.youtubeTitle, track.youtubeChannel].join(
        ' \u0000 ',
      ),
    )
    return tokens.every((token) => hay.includes(token))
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
