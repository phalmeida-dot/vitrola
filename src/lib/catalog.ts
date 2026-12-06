import type { Playlist, Track } from '../types'
import { thumbnail, watchUrl } from './ids'
import { mergePlaylistIds, playlistIdFor } from './spotify'

export const CATALOG_REVISION = 3

export type CatalogTrack = {
  id: string
  title: string
  artist: string
  album?: string
  durationSec?: number | null
  spotifyUrl?: string
  youtubeTitle?: string
  youtubeChannel?: string
  officialChannel?: boolean
}

export type CatalogPlaylist = {
  id?: string
  name: string
  trackIds: string[]
}

export type Catalog = {
  revision: number
  tracks: CatalogTrack[]
  playlists: CatalogPlaylist[]
}

export type CatalogMerge = {
  tracks: Track[]
  playlists: Playlist[]
  addedTracks: number
  addedPlaylistSongs: number
  applied: boolean
}

export function trackFromCatalog(row: CatalogTrack, addedAt: number): Track {
  return {
    id: row.id,
    url: watchUrl(row.id),
    title: row.title.trim() || 'Sem título',
    artist: row.artist.trim() || 'Artista desconhecido',
    album: row.album?.trim() || '',
    genre: '',
    tags: [],
    thumbnail: thumbnail(row.id),
    durationSec: typeof row.durationSec === 'number' ? row.durationSec : null,
    favorite: false,
    playCount: 0,
    lastPlayedAt: null,
    addedAt,
    unavailable: false,
    needsMeta: false,
    sample: false,
    confidence: 'alta',
    alternative: null,
    youtubeTitle: row.youtubeTitle?.trim() || '',
    youtubeChannel: row.youtubeChannel?.trim() || '',
    youtubeDurationSec: typeof row.durationSec === 'number' ? row.durationSec : null,
    officialChannel: Boolean(row.officialChannel),
    spotifyUrl: row.spotifyUrl || '',
    reviewed: true,
  }
}

/** Add catalog tracks and playlist entries that this device does not already have. Never overwrites a local edit. */
export function mergeCatalog(
  tracks: Track[],
  playlists: Playlist[],
  catalog: Catalog,
  currentRevision = 0,
  skipIds?: Iterable<string>,
): CatalogMerge {
  if (!catalog?.tracks?.length) {
    return { tracks, playlists, addedTracks: 0, addedPlaylistSongs: 0, applied: false }
  }
  const now = Date.now()
  const have = new Set(tracks.map((track) => track.id))
  const skip = new Set(skipIds ?? [])
  const nextTracks = tracks.slice()
  let addedTracks = 0
  for (const row of catalog.tracks) {
    if (!row.id || have.has(row.id) || skip.has(row.id)) continue
    nextTracks.push(trackFromCatalog(row, now))
    have.add(row.id)
    addedTracks += 1
  }

  const nextPlaylists = playlists.slice()
  let addedPlaylistSongs = 0
  for (const group of catalog.playlists) {
    const name = group.name.trim()
    if (!name) continue
    const incoming = group.trackIds.filter((id) => have.has(id))
    if (!incoming.length) continue
    const id = group.id || playlistIdFor(name)
    const index = nextPlaylists.findIndex((item) => item.id === id || item.name === name)
    if (index < 0) {
      nextPlaylists.push({
        id,
        name,
        trackIds: incoming,
        createdAt: now,
        updatedAt: now,
        sample: false,
      })
      addedPlaylistSongs += incoming.length
      continue
    }
    const current = nextPlaylists[index]!
    const merged = mergePlaylistIds(current.trackIds, incoming)
    const gained = merged.length - current.trackIds.length
    if (gained > 0 || current.name !== name) {
      nextPlaylists[index] = {
        ...current,
        name,
        trackIds: merged,
        updatedAt: now,
        sample: false,
      }
      addedPlaylistSongs += Math.max(0, gained)
    }
  }

  return {
    tracks: nextTracks,
    playlists: nextPlaylists,
    addedTracks,
    addedPlaylistSongs,
    applied: addedTracks > 0 || addedPlaylistSongs > 0 || currentRevision < catalog.revision,
  }
}
