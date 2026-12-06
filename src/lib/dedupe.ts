import { searchKey } from './search'
import { canonicalTitle } from './text'

export type DedupeTrack = {
  id: string
  title: string
  artist: string
  officialChannel?: boolean
  favorite?: boolean
  playCount?: number
  lastPlayedAt?: number | null
  album?: string
  spotifyUrl?: string
  youtubeChannel?: string
}

export function dedupeKey(artist: string, title: string): string {
  const who = searchKey(artist)
  const song = searchKey(canonicalTitle(title))
  if (!who || !song) return ''
  return `${who}\u0000${song}`
}

function playlistCount(id: string, playlists: Array<{ trackIds: string[] }>): number {
  let total = 0
  for (const playlist of playlists) {
    if (playlist.trackIds.includes(id)) total += 1
  }
  return total
}

function hasUserData(track: DedupeTrack): boolean {
  return (track.playCount || 0) > 0 || Boolean(track.favorite)
}

function officialLook(track: DedupeTrack): number {
  if (track.officialChannel) return 2
  if (/\bvevo\b|\btopic\b/i.test(track.youtubeChannel || '')) return 1
  return 0
}

function prefer(a: DedupeTrack, b: DedupeTrack, playlists: Array<{ trackIds: string[] }>): number {
  const userA = hasUserData(a) ? 1 : 0
  const userB = hasUserData(b) ? 1 : 0
  if (userA !== userB) return userB - userA
  const plays = (b.playCount || 0) - (a.playCount || 0)
  if (plays) return plays
  if (Boolean(a.favorite) !== Boolean(b.favorite)) return Number(b.favorite) - Number(a.favorite)
  const official = officialLook(b) - officialLook(a)
  if (official) return official
  const listed = playlistCount(b.id, playlists) - playlistCount(a.id, playlists)
  if (listed) return listed
  return a.id.localeCompare(b.id)
}

function remapIds(ids: string[], aliases: Map<string, string>): string[] {
  const out: string[] = []
  const seen = new Set<string>()
  for (const id of ids) {
    const next = aliases.get(id) ?? id
    if (seen.has(next)) continue
    seen.add(next)
    out.push(next)
  }
  return out
}

function absorb<T extends DedupeTrack>(winner: T, losers: T[]): T {
  let playCount = winner.playCount || 0
  let lastPlayedAt = winner.lastPlayedAt ?? 0
  let favorite = Boolean(winner.favorite)
  let album = winner.album || ''
  let spotifyUrl = winner.spotifyUrl || ''
  for (const loser of losers) {
    playCount += loser.playCount || 0
    lastPlayedAt = Math.max(lastPlayedAt, loser.lastPlayedAt ?? 0)
    favorite = favorite || Boolean(loser.favorite)
    if (!album && loser.album) album = loser.album
    if (!spotifyUrl && loser.spotifyUrl) spotifyUrl = loser.spotifyUrl
  }
  return {
    ...winner,
    playCount,
    lastPlayedAt: lastPlayedAt || winner.lastPlayedAt || null,
    favorite,
    album: album || winner.album,
    spotifyUrl: spotifyUrl || winner.spotifyUrl,
  }
}

export type DedupeResult<T extends DedupeTrack, P extends { trackIds: string[] }> = {
  tracks: T[]
  playlists: P[]
  droppedIds: string[]
  alias: Map<string, string>
  mergedGroups: number
  mergedTracks: number
}

/** Collapse copies of the same song (normalized artist + title) into one library entry. */
export function mergeDuplicates<T extends DedupeTrack, P extends { trackIds: string[] }>(
  tracks: T[],
  playlists: P[],
): DedupeResult<T, P> {
  const groups = new Map<string, T[]>()
  for (const track of tracks) {
    const key = dedupeKey(track.artist, track.title)
    if (!key) continue
    const list = groups.get(key)
    if (list) list.push(track)
    else groups.set(key, [track])
  }

  const alias = new Map<string, string>()
  const replacements = new Map<string, T>()
  const droppedIds: string[] = []
  let mergedGroups = 0

  for (const group of groups.values()) {
    if (group.length < 2) continue
    const ranked = group.slice().sort((a, b) => prefer(a, b, playlists))
    const winner = ranked[0]!
    const losers = ranked.slice(1)
    const kept = absorb(winner, losers)
    replacements.set(winner.id, kept)
    for (const loser of losers) {
      alias.set(loser.id, winner.id)
      droppedIds.push(loser.id)
    }
    mergedGroups += 1
  }

  if (!droppedIds.length) {
    return { tracks, playlists, droppedIds, alias, mergedGroups: 0, mergedTracks: 0 }
  }

  const drop = new Set(droppedIds)
  const nextTracks = tracks
    .filter((track) => !drop.has(track.id))
    .map((track) => replacements.get(track.id) ?? track)
  const nextPlaylists = playlists.map((playlist) => {
    const trackIds = remapIds(playlist.trackIds, alias)
    return trackIds === playlist.trackIds || sameIds(trackIds, playlist.trackIds)
      ? playlist
      : { ...playlist, trackIds }
  })

  return {
    tracks: nextTracks,
    playlists: nextPlaylists,
    droppedIds,
    alias,
    mergedGroups,
    mergedTracks: droppedIds.length,
  }
}

function sameIds(a: string[], b: string[]): boolean {
  return a.length === b.length && a.every((id, index) => id === b[index])
}

export function remapPlayerIds<T extends { queue: string[]; trackId: string | null; orderBeforeShuffle: string[] | null }>(
  player: T,
  alias: Map<string, string>,
): T {
  if (!alias.size) return player
  const swap = (id: string) => alias.get(id) ?? id
  return {
    ...player,
    queue: remapIds(player.queue, alias),
    trackId: player.trackId ? swap(player.trackId) : null,
    orderBeforeShuffle: player.orderBeforeShuffle ? remapIds(player.orderBeforeShuffle, alias) : player.orderBeforeShuffle,
  }
}
