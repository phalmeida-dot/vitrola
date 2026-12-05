import { normalize } from './text'
import type { Track } from '../types'

const STATION = 50

export type RadioStation = {
  ids: string[]
  artist: string
}

/** A station of about 50 tracks: same artist, related names, playlist and genre neighbors, then favorites. The current track stays first. */
export function radioQueue(
  tracks: Track[],
  currentId: string,
  relatedArtists: string[] = [],
  playlistIds: string[] = [],
): RadioStation {
  const current = tracks.find((track) => track.id === currentId)
  if (!current) return { ids: currentId ? [currentId] : [], artist: '' }
  const artist = displayArtist(current.artist)
  const mine = new Set(artistKeys(current.artist))
  const related = new Set(relatedArtists.flatMap(artistKeys))
  const playlist = new Set(playlistIds)
  const genre = normalize(current.genre || '')
  const used = new Set<string>([currentId])

  const take = (pool: Track[]) => {
    const fresh = pool.filter((track) => !used.has(track.id))
    const ids = lightMix(rank(fresh), `${currentId}:${fresh.length}`)
    for (const id of ids) used.add(id)
    return ids
  }

  const same = take(tracks.filter((track) => sharesArtist(track.artist, mine)))
  const close = take(tracks.filter((track) => sharesArtist(track.artist, related)))
  const neighbors = take(tracks.filter((track) => playlist.has(track.id)))
  const genreMates = genre ? take(tracks.filter((track) => normalize(track.genre) === genre)) : []
  const similar = new Set<string>([...mine, ...related])
  const loved = take(
    tracks.filter((track) => (track.favorite || track.playCount > 0) && sharesArtist(track.artist, similar)),
  )
  let ids = [currentId, ...same, ...close, ...neighbors, ...genreMates, ...loved]
  if (ids.length < 2) {
    const favorites = take(tracks.filter((track) => track.favorite || track.playCount > 0))
    const filler = favorites.length ? favorites : take(tracks)
    ids = [...ids, ...filler].slice(0, 25)
  }
  return { ids: ids.slice(0, STATION), artist }
}

export function displayArtist(artist: string): string {
  const primary = artist.split(',')[0]?.trim()
  return primary || artist.trim() || 'esta faixa'
}

function artistKeys(name: string): string[] {
  const whole = normalize(name)
  const parts = name
    .split(/,| feat\.?| ft\.?| & /i)
    .map((part) => normalize(part))
    .filter((part) => part.length > 1)
  return [...new Set([whole, ...parts].filter(Boolean))]
}

function sharesArtist(name: string, keys: Set<string>): boolean {
  if (!keys.size) return false
  return artistKeys(name).some((key) => keys.has(key))
}

function rank(list: Track[]): Track[] {
  return [...list].sort(
    (a, b) => b.playCount - a.playCount || Number(b.favorite) - Number(a.favorite) || a.title.localeCompare(b.title, 'pt-BR'),
  )
}

function lightMix(list: Track[], seed: string): string[] {
  const arr = [...list]
  let state = hash(seed) || 1
  const rand = () => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0
    return state / 4294967296
  }
  for (let i = arr.length - 1; i > 0; i--) {
    const span = Math.min(3, i)
    const j = i - Math.floor(rand() * (span + 1))
    const swap = arr[i]!
    arr[i] = arr[j]!
    arr[j] = swap
  }
  return arr.map((track) => track.id)
}

function hash(value: string): number {
  let h = 2166136261
  for (let i = 0; i < value.length; i++) h = Math.imul(h ^ value.charCodeAt(i), 16777619)
  return h >>> 0
}
