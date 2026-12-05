import { parseVideoId } from './ids'
import { splitTitle } from './text'

export type AudioPick = { url: string; mime: string; bitrate: number }
export type RemoteTrack = { id: string; title: string; artist: string }

export function pickAudio(data: unknown): AudioPick | null {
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
      bitrate: typeof bitrate === 'number' ? bitrate : 0,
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
  candidates.sort((a, b) => {
    const aMp4 = /mp4|m4a|aac/i.test(a.mime)
    const bMp4 = /mp4|m4a|aac/i.test(b.mime)
    if (aMp4 !== bMp4) {
      if (aMp4 && a.bitrate >= b.bitrate * 0.8) return -1
      if (bMp4 && b.bitrate >= a.bitrate * 0.8) return 1
    }
    return b.bitrate - a.bitrate
  })
  return candidates[0] ?? null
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
