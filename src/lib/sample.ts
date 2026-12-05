import { thumbnail, watchUrl } from './ids'
import type { Playlist, Track } from '../types'

type Seed = {
  id: string
  title: string
  artist: string
  album: string
  genre: string
  year: string
  durationSec: number
}

const SEEDS: Seed[] = [
  { id: 'djV11Xbc914', title: 'Take On Me', artist: 'a-ha', album: 'Hunting High and Low', genre: 'New wave', year: '1985', durationSec: 226 },
  { id: 'aGCdLKXNF3w', title: 'Everybody Wants to Rule the World', artist: 'Tears for Fears', album: 'Songs from the Big Chair', genre: 'New wave', year: '1985', durationSec: 251 },
  { id: 'qeMFqkcPYcg', title: 'Sweet Dreams (Are Made of This)', artist: 'Eurythmics', album: 'Sweet Dreams (Are Made of This)', genre: 'Synth-pop', year: '1983', durationSec: 216 },
  { id: 'oOg5VxrRTi0', title: 'Hungry Like the Wolf', artist: 'Duran Duran', album: 'Rio', genre: 'New wave', year: '1982', durationSec: 221 },
  { id: '5IsSpAOD6K8', title: 'Once in a Lifetime', artist: 'Talking Heads', album: 'Remain in Light', genre: 'New wave', year: '1981', durationSec: 252 },
  { id: 'n3nPiBai66M', title: 'Just Like Heaven', artist: 'The Cure', album: 'Kiss Me, Kiss Me, Kiss Me', genre: 'New wave', year: '1987', durationSec: 213 },
  { id: 'OMOGaugKpzs', title: 'Every Breath You Take', artist: 'The Police', album: 'Synchronicity', genre: 'Rock', year: '1983', durationSec: 253 },
  { id: 'SwYN7mTi6HM', title: 'Jump', artist: 'Van Halen', album: '1984', genre: 'Rock', year: '1984', durationSec: 242 },
  { id: 'lDK9QqIzhwk', title: "Livin' on a Prayer", artist: 'Bon Jovi', album: 'Slippery When Wet', genre: 'Rock', year: '1986', durationSec: 249 },
  { id: '9jK-NcRmVcw', title: 'The Final Countdown', artist: 'Europe', album: 'The Final Countdown', genre: 'Rock', year: '1986', durationSec: 310 },
]

const ADDED = Date.UTC(2026, 11, 1)

export const SAMPLE_PLAYLIST_ID = 'playlist-anos-80'

export function sampleTracks(): Track[] {
  return SEEDS.map((seed, index) => ({
    id: seed.id,
    url: watchUrl(seed.id),
    title: seed.title,
    artist: seed.artist,
    album: seed.album,
    genre: seed.genre,
    tags: ['anos 80', seed.year, 'clipe'],
    thumbnail: thumbnail(seed.id),
    durationSec: seed.durationSec,
    favorite: index < 3,
    playCount: 0,
    lastPlayedAt: null,
    addedAt: ADDED + index * 1000,
    unavailable: false,
    needsMeta: false,
    sample: true,
    confidence: 'alta',
    alternative: null,
    youtubeTitle: seed.title,
    youtubeChannel: seed.artist,
    youtubeDurationSec: seed.durationSec,
    officialChannel: true,
    spotifyUrl: '',
    reviewed: false,
  }))
}

export function samplePlaylist(): Playlist {
  return {
    id: SAMPLE_PLAYLIST_ID,
    name: 'Anos 80',
    trackIds: SEEDS.map((seed) => seed.id),
    createdAt: ADDED,
    updatedAt: ADDED,
    sample: true,
  }
}
