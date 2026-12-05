import { parseVideoId } from './ids'
import { splitTitle } from './text'

export type AudioTier = 'max' | 'high' | 'eco'
export type AudioPick = { url: string; mime: string; bitrate: number }

export function audioKbps(bitrate: number): number {
  if (!Number.isFinite(bitrate) || bitrate <= 0) return 0
  return bitrate > 2000 ? bitrate / 1000 : bitrate
}
export type RemoteTrack = { id: string; title: string; artist: string }

export function pickAudio(data: unknown, tier: AudioTier = 'max'): AudioPick | null {
  if (!data || typeof data !== 'object') return null
  const record = data as Record<string, unknown>
  const candidates: AudioPick[] = []
  const push = (url: unknown, mime: unknown, bitrate: unknown) => {
    if (typeof url !== 'string' || !url.startsWith('https://')) return
    const type = typeof mime === 'string' ? mime : ''
    if (type && !type.startsWith('audio')) return
    candidates.push({
      url,
      mime: type || 'audio/mp4',
      bitrate: typeof bitrate === 'number' ? bitrate : Number(bitrate) || 0,
    })
  }
  if (Array.isArray(record.audioStreams)) {
    for (const item of record.audioStreams) {
      if (!item || typeof item !== 'object') continue
      const stream = item as Record<string, unknown>
      push(stream.url, stream.mimeType, stream.bitrate)
    }
  }
  if (Array.isArray(record.adaptiveFormats)) {
    for (const item of record.adaptiveFormats) {
      if (!item || typeof item !== 'object') continue
      const stream = item as Record<string, unknown>
      const type = String(stream.type || stream.mimeType || '')
      if (!type.startsWith('audio')) continue
      push(stream.url, type, stream.bitrate)
    }
  }
  if (!candidates.length) return null
  const ranked = candidates.slice().sort((a, b) => audioKbps(b.bitrate) - audioKbps(a.bitrate) || preferCodec(b.mime) - preferCodec(a.mime))
  if (tier === 'max') return ranked[0] ?? null
  if (tier === 'eco') {
    const light = [...ranked].reverse().find((item) => audioKbps(item.bitrate) >= 48)
    return light ?? ranked[ranked.length - 1] ?? null
  }
  return ranked.reduce((best, item) => {
    const distance = Math.abs(audioKbps(item.bitrate) - 128)
    const bestDistance = Math.abs(audioKbps(best.bitrate) - 128)
    return distance < bestDistance ? item : best
  })
}

function preferCodec(mime: string): number {
  if (/opus|webm/i.test(mime)) return 2
  if (/mp4|aac|m4a/i.test(mime)) return 1
  return 0
}

export function payloadDuration(data: unknown): number | null {
  if (!data || typeof data !== 'object') return null
  const record = data as Record<string, unknown>
  const value = record.duration ?? record.lengthSeconds
  return typeof value === 'number' && value > 0 ? value : null
}

export function pickTracksFromPlaylistPayload(data: unknown): RemoteTrack[] {
  if (!data || typeof data !== 'object') return []
  const record = data as Record<string, unknown>
  const list = Array.isArray(record.videos)
    ? record.videos
    : Array.isArray(record.relatedStreams)
      ? record.relatedStreams
      : []
  const out: RemoteTrack[] = []
  for (const item of list) {
    if (!item || typeof item !== 'object') continue
    const entry = item as Record<string, unknown>
    const fromUrl = typeof entry.url === 'string' ? parseVideoId(entry.url) : null
    const id = typeof entry.videoId === 'string' && entry.videoId ? entry.videoId : fromUrl
    if (!id) continue
    const cleaned = splitTitle(
      String(entry.title || ''),
      String(entry.author || entry.uploaderName || entry.uploader || ''),
    )
    out.push({ id, title: cleaned.title, artist: cleaned.artist })
  }
  return out
}
