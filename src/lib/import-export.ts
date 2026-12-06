import { isPlaylistUrl, isVideoId, normalizeThumbnail, parsePlaylistId, parseVideoId, watchUrl } from './ids'
import { readSpotifyDump, type SpotifyLibrary } from './spotify'
import type { Playlist, Track } from '../types'

export type LooseTrack = {
  id: string
  url?: string
  title?: string
  artist?: string
  album?: string
  genre?: string
  tags?: string[]
  thumbnail?: string
  favorite?: boolean
  durationSec?: number | null
}

export type LoosePlaylist = {
  id?: string
  name: string
  trackIds: string[]
}

export type ImportPlan =
  | { kind: 'empty' }
  | { kind: 'playlist'; playlistId: string }
  | { kind: 'videos'; ids: string[] }
  | { kind: 'bundle'; tracks: LooseTrack[]; playlists: LoosePlaylist[] }
  | ({ kind: 'spotify' } & SpotifyLibrary)

export function parseImport(text: string): ImportPlan {
  const trimmed = text.replace(/^\uFEFF/, '').trim()
  if (!trimmed) return { kind: 'empty' }
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    try {
      const parsed = JSON.parse(trimmed) as unknown
      const spotify = readSpotifyDump(parsed)
      if (spotify) return { kind: 'spotify', ...spotify }
      return parseJson(parsed)
    } catch {
      /* a URL list can still be tried below */
    }
  }
  if (looksLikeCsv(trimmed)) return parseCsv(trimmed)
  return classifyLines(trimmed)
}

export function toJson(tracks: Track[], playlists: Playlist[]): string {
  const packed = tracks.map((track) => ({
    ...track,
    url: track.url || watchUrl(track.id),
    thumbnail: normalizeThumbnail(track.id, track.thumbnail),
  }))
  return JSON.stringify(
    {
      app: 'vitrola',
      version: 2,
      exportedAt: new Date().toISOString(),
      tracks: packed,
      playlists,
    },
    null,
    2,
  )
}

export function toCsv(tracks: Track[]): string {
  const header = ['url', 'title', 'artist', 'album', 'genre', 'tags', 'favorite']
  const lines = tracks.map((track) =>
    [
      track.url,
      track.title,
      track.artist,
      track.album,
      track.genre,
      track.tags.join('|'),
      track.favorite ? 'sim' : 'nao',
    ]
      .map(csvCell)
      .join(','),
  )
  return [header.join(','), ...lines].join('\n')
}

export function toUrlList(tracks: Track[]): string {
  return tracks.map((track) => track.url || watchUrl(track.id)).join('\n')
}

export function downloadText(filename: string, content: string, type = 'text/plain'): void {
  const blob = new Blob([content], { type })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  URL.revokeObjectURL(url)
}

function classifyLines(text: string): ImportPlan {
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith('#'))
  if (!lines.length) return { kind: 'empty' }
  if (lines.length === 1) {
    const only = lines[0]!
    const playlistId = parsePlaylistId(only)
    const videoId = parseVideoId(only)
    if (playlistId && (!videoId || /\/playlist\?/i.test(only))) return { kind: 'playlist', playlistId }
  }
  const ids: string[] = []
  const seen = new Set<string>()
  for (const line of lines) {
    const pieces = line.split(/\s+/)
    const candidates = pieces.length > 1 ? pieces : [line]
    for (const piece of candidates) {
      const id = parseVideoId(piece)
      if (id && !seen.has(id)) {
        seen.add(id)
        ids.push(id)
      }
    }
  }
  if (ids.length) return { kind: 'videos', ids }
  if (lines.length === 1 && isPlaylistUrl(lines[0]!)) {
    const playlistId = parsePlaylistId(lines[0]!)
    if (playlistId) return { kind: 'playlist', playlistId }
  }
  return { kind: 'empty' }
}

function looksLikeCsv(text: string): boolean {
  const first = text.split(/\r?\n/, 1)[0]?.toLowerCase() ?? ''
  return first.includes(',') && (first.includes('url') || (first.includes('title') && first.includes('artist')))
}

function parseCsv(text: string): ImportPlan {
  const rows = text.split(/\r?\n/).filter((line) => line.trim())
  if (rows.length < 2) return { kind: 'empty' }
  const header = parseCsvLine(rows[0]!).map((cell) => cell.toLowerCase())
  const index = (name: string) => header.indexOf(name)
  const tracks: LooseTrack[] = []
  for (const row of rows.slice(1)) {
    const cells = parseCsvLine(row)
    const url = cell(cells, index('url'))
    const id = parseVideoId(url) || parseVideoId(cell(cells, index('id')))
    if (!id) continue
    const tags = cell(cells, index('tags'))
    const favorite = cell(cells, index('favorite')).toLowerCase()
    tracks.push({
      id,
      url: url || watchUrl(id),
      title: cell(cells, index('title')),
      artist: cell(cells, index('artist')),
      album: cell(cells, index('album')),
      genre: cell(cells, index('genre')),
      tags: tags ? tags.split(/[|;]/).map((tag) => tag.trim()).filter(Boolean) : [],
      thumbnail: normalizeThumbnail(id, cell(cells, index('thumbnail')) || cell(cells, index('cover'))),
      favorite: favorite === 'sim' || favorite === '1' || favorite === 'true' || favorite === 'yes',
    })
  }
  return tracks.length ? { kind: 'bundle', tracks, playlists: [] } : { kind: 'empty' }
}

function parseJson(data: unknown): ImportPlan {
  if (Array.isArray(data)) {
    if (data.every((item) => typeof item === 'string')) {
      const ids = data.map((item) => parseVideoId(item)).filter((id): id is string => Boolean(id))
      return ids.length ? { kind: 'videos', ids } : { kind: 'empty' }
    }
    const tracks = data.map(asTrack).filter((track): track is LooseTrack => Boolean(track))
    return tracks.length ? { kind: 'bundle', tracks, playlists: [] } : { kind: 'empty' }
  }
  if (!data || typeof data !== 'object') return { kind: 'empty' }
  const record = data as Record<string, unknown>
  const tracks = Array.isArray(record.tracks)
    ? record.tracks.map(asTrack).filter((track): track is LooseTrack => Boolean(track))
    : []
  const playlists = Array.isArray(record.playlists)
    ? record.playlists.map(asPlaylist).filter((playlist): playlist is LoosePlaylist => Boolean(playlist))
    : []
  if (!tracks.length && !playlists.length) return { kind: 'empty' }
  return { kind: 'bundle', tracks, playlists }
}

function asTrack(value: unknown): LooseTrack | null {
  if (!value || typeof value !== 'object') return null
  const record = value as Record<string, unknown>
  const url =
    (typeof record.url === 'string' && record.url) ||
    (typeof record.youtubeUrl === 'string' && record.youtubeUrl) ||
    ''
  const rawId =
    (typeof record.id === 'string' && record.id) ||
    (typeof record.youtubeId === 'string' && record.youtubeId) ||
    ''
  const id = (isVideoId(rawId) ? rawId : null) || parseVideoId(url) || parseVideoId(rawId)
  if (!id) return null
  const tags = Array.isArray(record.tags) ? record.tags.filter((tag): tag is string => typeof tag === 'string') : []
  const rawThumb = typeof record.thumbnail === 'string' ? record.thumbnail : typeof record.cover === 'string' ? record.cover : ''
  return {
    id,
    url: url || watchUrl(id),
    title: typeof record.title === 'string' ? record.title : typeof record.youtubeTitulo === 'string' ? record.youtubeTitulo : '',
    artist: typeof record.artist === 'string' ? record.artist : typeof record.youtubeCanal === 'string' ? record.youtubeCanal : '',
    album: typeof record.album === 'string' ? record.album : '',
    genre: typeof record.genre === 'string' ? record.genre : '',
    tags,
    thumbnail: normalizeThumbnail(id, rawThumb),
    favorite: Boolean(record.favorite),
    durationSec: typeof record.durationSec === 'number' ? record.durationSec : null,
  }
}

function asPlaylist(value: unknown): LoosePlaylist | null {
  if (!value || typeof value !== 'object') return null
  const record = value as Record<string, unknown>
  const name = typeof record.name === 'string' ? record.name.trim() : ''
  if (!name) return null
  const trackIds = Array.isArray(record.trackIds)
    ? record.trackIds.filter((id): id is string => typeof id === 'string' && isVideoId(id))
    : []
  return {
    id: typeof record.id === 'string' ? record.id : undefined,
    name,
    trackIds,
  }
}

function parseCsvLine(line: string): string[] {
  const out: string[] = []
  let current = ''
  let quoted = false
  for (let i = 0; i < line.length; i++) {
    const char = line[i]!
    if (quoted) {
      if (char === '"') {
        if (line[i + 1] === '"') {
          current += '"'
          i++
        } else quoted = false
      } else current += char
    } else if (char === '"') quoted = true
    else if (char === ',') {
      out.push(current.trim())
      current = ''
    } else current += char
  }
  out.push(current.trim())
  return out
}

function cell(cells: string[], index: number): string {
  if (index < 0) return ''
  return cells[index] ?? ''
}

function csvCell(value: string): string {
  if (/[",\n]/.test(value)) return `"${value.replace(/"/g, '""')}"`
  return value
}
