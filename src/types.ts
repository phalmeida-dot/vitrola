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

export type Playlist = {
  id: string
  name: string
  trackIds: string[]
  createdAt: number
  updatedAt: number
  sample: boolean
}

export type ThemeChoice = 'system' | 'dark' | 'light'

export type Settings = {
  theme: ThemeChoice
  apiKey: string
  streamBase: string
}

export type SortKey = 'added' | 'title' | 'artist' | 'plays' | 'recent'

export type GroupBy = 'tracks' | 'artist' | 'album' | 'genre' | 'tag'

export const DEFAULT_SETTINGS: Settings = {
  theme: 'dark',
  apiKey: '',
  streamBase: '',
}
