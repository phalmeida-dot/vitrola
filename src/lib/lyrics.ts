const CACHE = 'vitrola-lyrics'

export function lyricQuery(title: string, artist: string): { title: string; artist: string } {
  const clean = (value: string) =>
    value
      .replace(/\s*[\(\[][^)\]]*(?:remaster(?:ed)?|live|ao vivo|feat\.?|ft\.?|bonus|mono|stereo|deluxe|version|versão|edit|radio|official|oficial)[^)\]]*[\)\]]/gi, ' ')
      .replace(/\s+[-–—]\s+(?:live|ao vivo|remaster(?:ed)?.*|feat\.?.*)$/gi, ' ')
      .replace(/\s+(?:feat\.?|ft\.?|featuring)\s+.+$/i, ' ')
      .replace(/\s+/g, ' ')
      .trim()
  return { title: clean(title), artist: clean(artist) }
}

export type LyricResult =
  | { state: 'found'; text: string; instrumental: boolean }
  | { state: 'missing' }
  | { state: 'error' }

type Cached = { state: 'found' | 'missing'; text: string; instrumental: boolean }

function keyFor(artist: string, title: string): string {
  return `${artist.toLowerCase()}|${title.toLowerCase()}`
}

export function readLyricCache(artist: string, title: string): Cached | null {
  try {
    const all = JSON.parse(localStorage.getItem(CACHE) || '{}') as Record<string, Cached>
    return all[keyFor(artist, title)] ?? null
  } catch {
    return null
  }
}

function writeLyricCache(artist: string, title: string, value: Cached) {
  try {
    const all = JSON.parse(localStorage.getItem(CACHE) || '{}') as Record<string, Cached>
    all[keyFor(artist, title)] = value
    localStorage.setItem(CACHE, JSON.stringify(all))
  } catch {
    /* private mode */
  }
}

export async function fetchLyrics(artist: string, title: string, duration: number | null, signal?: AbortSignal): Promise<LyricResult> {
  const query = lyricQuery(title, artist)
  const cached = readLyricCache(query.artist, query.title)
  if (cached) return cached.state === 'found' ? { state: 'found', text: cached.text, instrumental: cached.instrumental } : { state: 'missing' }
  const params = new URLSearchParams({ artist_name: query.artist, track_name: query.title })
  if (duration && duration > 0) params.set('duration', String(Math.round(duration)))
  try {
    const exact = await fetch(`https://lrclib.net/api/get?${params}`, { signal, headers: { Accept: 'application/json' } })
    if (exact.ok) {
      const saved = savePayload(query.artist, query.title, await exact.json())
      if (saved) return saved
    }
    const search = await fetch(`https://lrclib.net/api/search?q=${encodeURIComponent(`${query.artist} ${query.title}`)}`, {
      signal,
      headers: { Accept: 'application/json' },
    })
    if (!search.ok) return { state: 'error' }
    const rows = (await search.json()) as unknown
    if (!Array.isArray(rows) || !rows.length) {
      writeLyricCache(query.artist, query.title, { state: 'missing', text: '', instrumental: false })
      return { state: 'missing' }
    }
    const saved = savePayload(query.artist, query.title, rows[0])
    if (saved) return saved
    writeLyricCache(query.artist, query.title, { state: 'missing', text: '', instrumental: false })
    return { state: 'missing' }
  } catch {
    return { state: 'error' }
  }
}

function savePayload(artist: string, title: string, data: unknown): LyricResult | null {
  if (!data || typeof data !== 'object') return null
  const record = data as { plainLyrics?: string; instrumental?: boolean }
  const text = (record.plainLyrics || '').trim()
  if (!text && !record.instrumental) return null
  const value = { state: 'found' as const, text, instrumental: Boolean(record.instrumental) }
  writeLyricCache(artist, title, value)
  return value
}
