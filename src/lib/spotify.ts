import { thumbnail, watchUrl } from './ids'
import type { Confidence, Playlist, Track, VideoAlt } from '../types'

export type SpotifyGroup = { name: string; trackIds: string[] }

export type SpotifyLibrary = { tracks: Track[]; groups: SpotifyGroup[] }

const ADDED = Date.UTC(2026, 11, 5)

export function readSpotifyDump(data: unknown): SpotifyLibrary | null {
  if (!Array.isArray(data) || data.length === 0) return null
  if (!data.every(isSpotifyRow)) return null
  const ranked = data.map((row, index) => ({ row: row as SpotifyRow, index }))
  ranked.sort((a, b) => (a.row.posicaoNaPlaylist ?? a.index + 1) - (b.row.posicaoNaPlaylist ?? b.index + 1) || a.index - b.index)

  const tracks = new Map<string, Track>()
  const groups = new Map<string, string[]>()
  let stamp = 0
  for (const { row } of ranked) {
    const id = row.youtubeId.trim()
    const name = (row.playlist || 'Sem playlist').trim() || 'Sem playlist'
    const list = groups.get(name) ?? []
    list.push(id)
    groups.set(name, list)
    const existing = tracks.get(id)
    const confidence = normalizeConfidence(row.confianca)
    if (!existing) {
      tracks.set(id, rowToTrack(row, id, confidence, ADDED + stamp))
      stamp += 1
      continue
    }
    if (rank(confidence) < rank(existing.confidence)) {
      tracks.set(id, { ...existing, confidence, alternative: alternativeOf(row) ?? existing.alternative })
    } else if (!existing.alternative && alternativeOf(row)) {
      tracks.set(id, { ...existing, alternative: alternativeOf(row) })
    }
  }
  return {
    tracks: [...tracks.values()],
    groups: [...groups.entries()].map(([name, trackIds]) => ({ name, trackIds })),
  }
}

export function playlistIdFor(name: string): string {
  const slug = name
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
  return `playlist-${slug || 'sem-nome'}`
}

export function mergePlaylistIds(existing: string[], incoming: string[]): string[] {
  const left = new Map<string, number>()
  for (const id of existing) left.set(id, (left.get(id) ?? 0) + 1)
  const out = existing.slice()
  for (const id of incoming) {
    const have = left.get(id) ?? 0
    if (have > 0) left.set(id, have - 1)
    else out.push(id)
  }
  return out
}

export function sortPlaylists<T extends { name: string }>(playlists: T[]): T[] {
  const rank = (name: string) => (name === 'Audiofilia' ? 0 : name === 'Aline' ? 1 : 2)
  return playlists.slice().sort((a, b) => rank(a.name) - rank(b.name) || a.name.localeCompare(b.name, 'pt-BR'))
}

export function spotifyPlaylists(groups: SpotifyGroup[], now = ADDED): Playlist[] {
  return groups.map((group) => ({
    id: playlistIdFor(group.name),
    name: group.name,
    trackIds: group.trackIds,
    createdAt: now,
    updatedAt: now,
    sample: false,
  }))
}

type SpotifyAlt = {
  youtubeId?: string
  youtubeUrl?: string
  titulo?: string
  canal?: string
  durSec?: number | null
}

type SpotifyRow = {
  title?: string
  artist?: string
  album?: string
  durationSec?: number | null
  youtubeId: string
  youtubeUrl?: string
  playlist?: string
  spotifyTrack?: string
  confianca?: string
  alternativa?: SpotifyAlt | null
  youtubeTitulo?: string
  youtubeCanal?: string
  youtubeDurSec?: number | null
  canalOficial?: boolean
  posicaoNaPlaylist?: number
}

function isSpotifyRow(value: unknown): boolean {
  if (!value || typeof value !== 'object') return false
  const row = value as { youtubeId?: unknown }
  return typeof row.youtubeId === 'string' && /^[a-zA-Z0-9_-]{11}$/.test(row.youtubeId)
}

function rowToTrack(row: SpotifyRow, id: string, confidence: Confidence, addedAt: number): Track {
  const youtubeDuration = numberOrNull(row.youtubeDurSec)
  return {
    id,
    url: row.youtubeUrl || watchUrl(id),
    title: (row.title || row.youtubeTitulo || 'Sem título').trim(),
    artist: (row.artist || row.youtubeCanal || 'Artista desconhecido').trim(),
    album: (row.album || '').trim(),
    genre: '',
    tags: [],
    thumbnail: thumbnail(id),
    durationSec: youtubeDuration ?? numberOrNull(row.durationSec),
    favorite: false,
    playCount: 0,
    lastPlayedAt: null,
    addedAt,
    unavailable: false,
    needsMeta: false,
    sample: false,
    confidence,
    alternative: alternativeOf(row),
    youtubeTitle: (row.youtubeTitulo || row.title || '').trim(),
    youtubeChannel: (row.youtubeCanal || '').trim(),
    youtubeDurationSec: youtubeDuration,
    officialChannel: Boolean(row.canalOficial),
    spotifyUrl: typeof row.spotifyTrack === 'string' ? row.spotifyTrack : '',
    reviewed: false,
  }
}

function alternativeOf(row: SpotifyRow): VideoAlt | null {
  const alt = row.alternativa
  if (!alt || typeof alt.youtubeId !== 'string' || !/^[a-zA-Z0-9_-]{11}$/.test(alt.youtubeId)) return null
  return {
    id: alt.youtubeId,
    url: alt.youtubeUrl || watchUrl(alt.youtubeId),
    title: (alt.titulo || 'Versão alternativa').trim(),
    channel: (alt.canal || '').trim(),
    durationSec: numberOrNull(alt.durSec),
  }
}

export function normalizeConfidence(value: unknown): Confidence {
  const text = String(value ?? '')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
  if (text.startsWith('baix')) return 'baixa'
  if (text.startsWith('med')) return 'media'
  return 'alta'
}

function rank(confidence: Confidence): number {
  if (confidence === 'baixa') return 0
  if (confidence === 'media') return 1
  return 2
}

function numberOrNull(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}
