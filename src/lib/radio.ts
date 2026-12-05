import { normalize } from './text'
import type { Track } from '../types'

export function radioQueue(tracks: Track[], currentId: string, relatedArtists: string[] = []): string[] {
  const current = tracks.find((track) => track.id === currentId)
  if (!current) return currentId ? [currentId] : []
  const artist = normalize(current.artist)
  const related = new Set(relatedArtists.map((name) => normalize(name)).filter(Boolean))
  const same: Track[] = []
  const close: Track[] = []
  for (const track of tracks) {
    if (track.id === currentId) continue
    const name = normalize(track.artist)
    if (name && name === artist) same.push(track)
    else if (name && related.has(name)) close.push(track)
  }
  const rank = (list: Track[]) => list.sort((a, b) => b.playCount - a.playCount || a.title.localeCompare(b.title, 'pt-BR'))
  const ids = [...rank(same), ...rank(close)].map((track) => track.id)
  return [currentId, ...ids].slice(0, 80)
}
