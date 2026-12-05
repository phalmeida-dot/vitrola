import { payloadDuration, pickAudio, type AudioTier } from './payload'

/** Bundled public instances. The live list from api.invidious.io is merged in refreshInstances. */
export const PUBLIC_INSTANCES = [
  'https://eu.yt.chocolatemoo53.com',
  'https://yt.chocolatemoo53.com',
  'https://inv.nadeko.net',
  'https://invidious.nerdvpn.de',
  'https://invidious.tiekoetter.com',
  'https://yewtu.be',
  'https://invidious.fdn.fr',
  'https://inv.tux.pizza',
  'https://invidious.privacyredirect.com',
  'https://vid.puffyan.us',
]

let healthy: string[] | null = null
let pending: Promise<string[]> | null = null

export function knownInstances(): string[] {
  return healthy ?? PUBLIC_INSTANCES
}

export function refreshInstances(): Promise<string[]> {
  if (pending) return pending
  pending = (async () => {
    const listed = await fetchInstanceList()
    const candidates = unique([...listed, ...PUBLIC_INSTANCES])
    const checks = await Promise.all(candidates.map((base) => instanceHealthy(base)))
    candidates.forEach((base, index) => {
      if (!checks[index]) recordInstance(base, 8000, false)
    })
    const ok = candidates.filter((_, index) => checks[index])
    healthy = ok.length ? ok : rankedInstances()
    pending = null
    return healthy
  })()
  return pending
}

function unique(list: string[]): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const item of list) {
    const base = item.replace(/\/$/, '')
    if (!base || seen.has(base)) continue
    seen.add(base)
    out.push(base)
  }
  return out
}

async function fetchInstanceList(): Promise<string[]> {
  try {
    const response = await fetch('https://api.invidious.io/instances.json', { signal: AbortSignal.timeout(4000) })
    if (!response.ok) return []
    const data: unknown = await response.json()
    if (!Array.isArray(data)) return []
    const urls: string[] = []
    for (const row of data) {
      if (!Array.isArray(row) || !row[1] || typeof row[1] !== 'object') continue
      const info = row[1] as { type?: string; api?: boolean; cors?: boolean | null; uri?: string }
      if (info.type !== 'https' || info.api === false || info.cors === false || typeof info.uri !== 'string') continue
      urls.push(info.uri)
    }
    return urls
  } catch {
    return []
  }
}

async function instanceHealthy(base: string): Promise<boolean> {
  try {
    const response = await fetch(`${base.replace(/\/$/, '')}/api/v1/stats`, {
      signal: AbortSignal.timeout(3500),
      headers: { Accept: 'application/json' },
    })
    return response.ok
  } catch {
    return false
  }
}

export type ResolvedAudio = { url: string; mime: string; duration: number | null; base: string }

export function instanceOrder(custom: string, preferred: string[]): string[] {
  const list = [custom.trim().replace(/\/$/, ''), ...preferred, ...knownInstances()]
  const seen = new Set<string>()
  const out: string[] = []
  for (const item of list) {
    if (!item || seen.has(item)) continue
    seen.add(item)
    out.push(item)
  }
  return out
}

const RANK_KEY = 'vitrola-instance-rank'
type RankRow = { ms: number; ok: number; fail: number }

export function recordInstance(base: string, ms: number, ok: boolean) {
  const all = readRank()
  const row = all[base] ?? { ms: 4000, ok: 0, fail: 0 }
  if (ok) {
    row.ok += 1
    row.ms = Math.round(row.ms * 0.4 + ms * 0.6)
    row.fail = Math.max(0, row.fail - 1)
  } else row.fail += 1
  all[base] = row
  try {
    localStorage.setItem(RANK_KEY, JSON.stringify(all))
  } catch {
    /* private mode or tests without storage */
  }
}

export function rankedInstances(custom = ''): string[] {
  const all = readRank()
  const bases = unique([custom, ...knownInstances()])
  return bases
    .filter((base) => (all[base]?.fail ?? 0) < 3 || (all[base]?.ok ?? 0) > (all[base]?.fail ?? 0))
    .sort((a, b) => score(all[a]) - score(all[b]))
}

function score(row?: RankRow): number {
  if (!row) return 5000
  return row.ms + row.fail * 4000 - row.ok * 250
}

function readRank(): Record<string, RankRow> {
  try {
    const raw = JSON.parse(localStorage.getItem(RANK_KEY) || '{}') as Record<string, RankRow>
    return raw && typeof raw === 'object' ? raw : {}
  } catch {
    return {}
  }
}

export function streamExpiry(url: string): number {
  try {
    const expire = Number(new URL(url).searchParams.get('expire'))
    if (expire > 1_000_000_000) return expire * 1000 - 20_000
  } catch {
    /* relative or data url */
  }
  return Date.now() + 30 * 60 * 1000
}

/** Race the best few instances, then the rest. Each request dies after ~3s. */
export async function resolveAudio(
  videoId: string,
  tier: AudioTier,
  bases: string[],
  signal?: AbortSignal,
  skip: ReadonlySet<string> = new Set(),
): Promise<ResolvedAudio | null> {
  const ordered = bases.filter(Boolean)
  const waves = [ordered.slice(0, 3), ordered.slice(3, 8)]
  for (const wave of waves) {
    if (signal?.aborted) return null
    const found = await raceWave(wave, videoId, tier, signal, skip)
    if (found) return found
  }
  return null
}

async function raceWave(
  bases: string[],
  videoId: string,
  tier: AudioTier,
  signal: AbortSignal | undefined,
  skip: ReadonlySet<string>,
): Promise<ResolvedAudio | null> {
  if (!bases.length) return null
  const stops = bases.map(() => new AbortController())
  const onAbort = () => stops.forEach((stop) => stop.abort())
  signal?.addEventListener('abort', onAbort)
  try {
    return await Promise.any(
      bases.map((base, index) =>
        fromBase(base, videoId, tier, mergeSignals([stops[index]!.signal, AbortSignal.timeout(3000)])).then((found) => {
          if (!found || skip.has(found.url)) throw new Error('miss')
          stops.forEach((stop, other) => {
            if (other !== index) stop.abort()
          })
          return found
        }),
      ),
    )
  } catch {
    return null
  } finally {
    signal?.removeEventListener('abort', onAbort)
  }
}

export async function resolvePicture(
  videoId: string,
  tier: AudioTier,
  bases: string[],
  signal?: AbortSignal,
): Promise<ResolvedAudio | null> {
  for (const base of bases) {
    if (signal?.aborted) return null
    const found = await pictureFromBase(base, videoId, tier, signal)
    if (found) return found
  }
  return null
}

async function pictureFromBase(
  base: string,
  videoId: string,
  tier: AudioTier,
  signal?: AbortSignal,
): Promise<ResolvedAudio | null> {
  const root = base.replace(/\/$/, '')
  try {
    const response = await fetch(`${root}/api/v1/videos/${videoId}?local=true`, {
      signal,
      headers: { Accept: 'application/json' },
      credentials: 'omit',
    })
    if (!response.ok) return null
    const data: unknown = await response.json()
    const video = pickPicture(data, tier)
    if (!video) return null
    return { ...video, duration: payloadDuration(data), base: root }
  } catch {
    return null
  }
}

function pickPicture(data: unknown, tier: AudioTier): { url: string; mime: string } | null {
  if (!data || typeof data !== 'object') return null
  const record = data as Record<string, unknown>
  const list = Array.isArray(record.formatStreams) ? record.formatStreams : []
  const videos = list.flatMap((item) => {
    if (!item || typeof item !== 'object') return []
    const stream = item as Record<string, unknown>
    const type = String(stream.type || stream.mimeType || '')
    const url = stream.url
    if (!type.startsWith('video') || typeof url !== 'string' || !url.startsWith('http')) return []
    const quality = String(stream.quality || stream.qualityLabel || '')
    const height = Number(String(quality).replace(/\D/g, '')) || 0
    return [{ url, mime: type, height }]
  })
  if (!videos.length) return null
  videos.sort((a, b) => a.height - b.height)
  const pick = tier === 'eco' ? videos[0] : tier === 'high' ? videos[Math.min(videos.length - 1, 1)] : videos[videos.length - 1]
  return pick ? { url: pick.url, mime: pick.mime } : null
}

function mergeSignals(signals: AbortSignal[]): AbortSignal {
  const controller = new AbortController()
  for (const signal of signals) {
    if (signal.aborted) controller.abort()
    else signal.addEventListener('abort', () => controller.abort(), { once: true })
  }
  return controller.signal
}

async function fromBase(
  base: string,
  videoId: string,
  tier: AudioTier,
  signal?: AbortSignal,
): Promise<ResolvedAudio | null> {
  const root = base.replace(/\/$/, '')
  const started = Date.now()
  const paths = [
    `${root}/api/v1/videos/${videoId}?local=true`,
    `${root}/streams/${videoId}`,
    `${root}/api/v1/videos/${videoId}`,
  ]
  for (const url of paths) {
    if (signal?.aborted) return null
    try {
      const response = await fetch(url, {
        signal,
        headers: { Accept: 'application/json' },
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
      })
      if (!response.ok) {
        if (response.status === 403 || response.status === 401) recordInstance(root, 8000, false)
        continue
      }
      const data: unknown = await response.json()
      const audio = pickAudio(data, tier)
      if (!audio) continue
      recordInstance(root, Date.now() - started, true)
      return { url: audio.url, mime: audio.mime, duration: payloadDuration(data), base: root }
    } catch {
      continue
    }
  }
  return null
}
