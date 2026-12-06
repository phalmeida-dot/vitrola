export type RepeatMode = 'off' | 'all' | 'one'

export type Confidence = 'alta' | 'media' | 'baixa'

export type VideoAlt = {
  id: string
  url: string
  title: string
  channel: string
  durationSec: number | null
}

export type Track = {
  id: string
  url: string
  title: string
  artist: string
  album: string
  genre: string
  tags: string[]
  thumbnail: string
  durationSec: number | null
  favorite: boolean
  playCount: number
  lastPlayedAt: number | null
  addedAt: number
  unavailable: boolean
  needsMeta: boolean
  sample: boolean
  confidence: Confidence
  alternative: VideoAlt | null
  youtubeTitle: string
  youtubeChannel: string
  youtubeDurationSec: number | null
  officialChannel: boolean
  spotifyUrl: string
  reviewed: boolean
}

export function needsReview(track: Track): boolean {
  return !track.reviewed && (track.confidence === 'media' || track.confidence === 'baixa')
}

/** Wipe leftover "para rever" flags from an older library on this device. */
export function clearReviewFlags(tracks: Track[]): { tracks: Track[]; patched: Track[] } {
  const patched: Track[] = []
  const tracksOut = tracks.map((track) => {
    if (track.confidence !== 'media' && track.confidence !== 'baixa') return track
    const next = { ...track, reviewed: true, confidence: 'alta' as const }
    patched.push(next)
    return next
  })
  return { tracks: tracksOut, patched }
}

/** Unique videos still marked for review. A repeated video, such as Lanterna dos Afogados, counts once. */
export function reviewIds(tracks: Track[], only?: Iterable<string>): string[] {
  const byId = new Map(tracks.map((track) => [track.id, track]))
  const list = only ? [...only].flatMap((id) => {
    const track = byId.get(id)
    return track ? [track] : []
  }) : tracks
  const seen = new Set<string>()
  const ids: string[] = []
  for (const track of list) {
    if (!needsReview(track) || seen.has(track.id)) continue
    seen.add(track.id)
    ids.push(track.id)
  }
  return ids
}

export type Playlist = {
  id: string
  name: string
  trackIds: string[]
  createdAt: number
  updatedAt: number
  sample: boolean
}

export type ThemeChoice = 'system' | 'dark' | 'light'

export type AudioQuality = 'max' | 'high' | 'eco'

export type Settings = {
  theme: ThemeChoice
  apiKey: string
  streamBase: string
  quality: AudioQuality
  saveData: boolean
}

export type SortKey = 'added' | 'title' | 'artist' | 'plays' | 'recent'

export type GroupBy = 'tracks' | 'artist' | 'album' | 'genre' | 'tag'

export const DEFAULT_SETTINGS: Settings = {
  theme: 'dark',
  apiKey: '',
  streamBase: '',
  quality: 'max',
  saveData: false,
}

export function normalizeSettings(value: Partial<Settings> | null | undefined): Settings {
  const quality = value?.quality === 'high' || value?.quality === 'eco' ? value.quality : 'max'
  return {
    ...DEFAULT_SETTINGS,
    ...value,
    quality,
    saveData: value?.saveData === true,
  }
}

export function qualityName(settings: Pick<Settings, 'quality' | 'saveData'>): string {
  if (settings.saveData) return 'economia de dados'
  if (settings.quality === 'high') return 'alta'
  if (settings.quality === 'eco') return 'econômica'
  return 'máxima'
}
