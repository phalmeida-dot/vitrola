const VIDEO_ID = /^[a-zA-Z0-9_-]{11}$/
const PLAYLIST_ID = /^[a-zA-Z0-9_-]{12,}$/

export function isVideoId(value: string): boolean {
  return VIDEO_ID.test(value)
}

export function watchUrl(id: string): string {
  return `https://www.youtube.com/watch?v=${id}`
}

const THUMB_HOST = 'https://i.ytimg.com/vi/'
const THUMB_FILES = ['hqdefault.jpg', 'mqdefault.jpg', 'sddefault.jpg', 'default.jpg'] as const

export function thumbnail(id: string, size: 'mq' | 'hq' = 'hq'): string {
  return `${THUMB_HOST}${id}/${size === 'mq' ? 'mqdefault.jpg' : 'hqdefault.jpg'}`
}

/** hq → mq → sd → default, plus a usable URL already stored in an old file. */
export function coverCandidates(id: string, given?: string | null): string[] {
  const derived = THUMB_FILES.map((file) => `${THUMB_HOST}${id}/${file}`)
  const out: string[] = []
  const trimmed = given?.trim() ?? ''
  if (trimmed && isUsableCover(trimmed, id) && !derived.includes(trimmed)) out.push(trimmed)
  out.push(...derived)
  return out
}

export function isUsableCover(url: string, id?: string): boolean {
  if (!url || url.startsWith('blob:') || url.startsWith('data:')) return false
  try {
    const parsed = new URL(url)
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false
    if (id && /ytimg\.com$/i.test(parsed.hostname) && !parsed.pathname.includes(`/${id}/`)) return false
    return true
  } catch {
    return false
  }
}

export function normalizeThumbnail(id: string, given?: string | null): string {
  return coverCandidates(id, given)[0] ?? thumbnail(id)
}

export function parseVideoId(input: string): string | null {
  const text = input.trim()
  if (!text) return null
  if (VIDEO_ID.test(text)) return text
  const embedded = text.match(
    /(?:youtu\.be\/|youtube(?:-nocookie)?\.com\/(?:watch\?(?:[^#\s]*&)?v=|embed\/|shorts\/|live\/|v\/)|music\.youtube\.com\/watch\?(?:[^#\s]*&)?v=)([a-zA-Z0-9_-]{11})/,
  )
  if (embedded?.[1]) return embedded[1]
  try {
    const url = new URL(text)
    const host = url.hostname.replace(/^www\./, '').replace(/^m\./, '')
    if (host === 'youtu.be') {
      const id = url.pathname.split('/').filter(Boolean)[0] ?? ''
      return VIDEO_ID.test(id) ? id : null
    }
    if (host === 'youtube.com' || host === 'music.youtube.com' || host === 'youtube-nocookie.com') {
      const v = url.searchParams.get('v')
      if (v && VIDEO_ID.test(v)) return v
      const parts = url.pathname.split('/').filter(Boolean)
      const head = parts[0]
      const id = parts[1] ?? ''
      if ((head === 'embed' || head === 'shorts' || head === 'live' || head === 'v') && VIDEO_ID.test(id)) return id
    }
  } catch {
    return null
  }
  return null
}

export function parsePlaylistId(input: string): string | null {
  const text = input.trim()
  const match = text.match(/[?&]list=([a-zA-Z0-9_-]+)/)
  const fromQuery = match?.[1]
  if (fromQuery && PLAYLIST_ID.test(fromQuery)) return fromQuery
  try {
    const url = new URL(text)
    const list = url.searchParams.get('list')
    if (list && PLAYLIST_ID.test(list)) return list
  } catch {
    return null
  }
  return null
}

export function isPlaylistUrl(input: string): boolean {
  return /\/playlist\?/i.test(input) || /[?&]list=/.test(input)
}
