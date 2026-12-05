import { parseVideoId, watchUrl, thumbnail } from './ids'
import { payloadDuration, pickAudio, pickTracksFromPlaylistPayload, type AudioTier, type RemoteTrack } from './payload'
import { splitTitle } from './text'

export type OEmbedOk = { ok: true; title: string; artist: string; thumbnail: string }
export type OEmbedFail = { ok: false; unavailable: boolean }

export async function fetchOEmbed(videoId: string, signal?: AbortSignal): Promise<OEmbedOk | OEmbedFail> {
  const endpoint = `https://www.youtube.com/oembed?url=${encodeURIComponent(watchUrl(videoId))}&format=json`
  try {
    const response = await fetch(endpoint, {
      signal,
      referrerPolicy: 'no-referrer',
      credentials: 'omit',
    })
    if (response.status === 400 || response.status === 401 || response.status === 403 || response.status === 404) {
      return { ok: false, unavailable: true }
    }
    if (!response.ok) return { ok: false, unavailable: false }
    const data = (await response.json()) as { title?: string; author_name?: string }
    const cleaned = splitTitle(data.title || '', data.author_name || '')
    return { ok: true, title: cleaned.title, artist: cleaned.artist, thumbnail: thumbnail(videoId) }
  } catch {
    return { ok: false, unavailable: false }
  }
}

export async function fetchPlaylistByApi(
  playlistId: string,
  apiKey: string,
  signal?: AbortSignal,
): Promise<RemoteTrack[] | { error: string }> {
  const out: RemoteTrack[] = []
  let page = ''
  try {
    for (let i = 0; i < 10; i++) {
      const url = new URL('https://www.googleapis.com/youtube/v3/playlistItems')
      url.searchParams.set('part', 'snippet')
      url.searchParams.set('maxResults', '50')
      url.searchParams.set('playlistId', playlistId)
      url.searchParams.set('key', apiKey)
      if (page) url.searchParams.set('pageToken', page)
      const response = await fetch(url, { signal, referrerPolicy: 'no-referrer', credentials: 'omit' })
      const body = (await response.json().catch(() => null)) as {
        error?: { message?: string }
        nextPageToken?: string
        items?: {
          snippet?: {
            title?: string
            videoOwnerChannelTitle?: string
            channelTitle?: string
            resourceId?: { videoId?: string }
          }
        }[]
      } | null
      if (!response.ok) {
        return { error: body?.error?.message || `A API respondeu ${response.status}.` }
      }
      for (const item of body?.items ?? []) {
        const id = item.snippet?.resourceId?.videoId
        if (!id || !parseVideoId(id)) continue
        const rawTitle = item.snippet?.title || ''
        if (rawTitle === 'Private video' || rawTitle === 'Deleted video') continue
        const cleaned = splitTitle(rawTitle, item.snippet?.videoOwnerChannelTitle || item.snippet?.channelTitle || '')
        out.push({ id, title: cleaned.title, artist: cleaned.artist })
      }
      page = body?.nextPageToken || ''
      if (!page) break
    }
  } catch {
    return { error: 'Sem rede para falar com a API do YouTube.' }
  }
  return out
}

export async function fetchPlaylistByInstance(
  playlistId: string,
  base: string,
  signal?: AbortSignal,
): Promise<RemoteTrack[] | null> {
  const root = base.replace(/\/$/, '')
  const candidates = [`${root}/playlists/${playlistId}`, `${root}/api/v1/playlists/${playlistId}`]
  for (const url of candidates) {
    try {
      const response = await fetch(url, {
        signal,
        headers: { Accept: 'application/json' },
        referrerPolicy: 'no-referrer',
        credentials: 'omit',
      })
      if (!response.ok) continue
      const data: unknown = await response.json()
      const tracks = pickTracksFromPlaylistPayload(data)
      if (tracks.length) return tracks
    } catch {
      continue
    }
  }
  return null
}

export async function fetchAudioFromInstance(
  videoId: string,
  base: string,
  signal?: AbortSignal,
  tier: AudioTier = 'max',
): Promise<{ url: string; mime: string; duration: number | null } | null> {
  const root = base.replace(/\/$/, '')
  const candidates = [`${root}/streams/${videoId}`, `${root}/api/v1/videos/${videoId}`]
  for (const url of candidates) {
    try {
      const response = await fetch(url, {
        signal,
        headers: { Accept: 'application/json' },
        referrerPolicy: 'no-referrer',
        credentials: 'omit',
      })
      if (!response.ok) continue
      const data: unknown = await response.json()
      const audio = pickAudio(data, tier)
      if (!audio) continue
      return { url: audio.url, mime: audio.mime, duration: payloadDuration(data) }
    } catch {
      continue
    }
  }
  return null
}
