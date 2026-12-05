import { payloadDuration, pickAudio, type AudioTier } from './payload'

/** Public instances checked on 5 Dec 2026. Only the first answered the API with CORS. */
export const PUBLIC_INSTANCES = ['https://eu.yt.chocolatemoo53.com', 'https://yt.chocolatemoo53.com']

export type ResolvedAudio = { url: string; mime: string; duration: number | null; base: string }

export function instanceOrder(custom: string, healthy: string[]): string[] {
  const list = [custom.trim().replace(/\/$/, ''), ...healthy, ...PUBLIC_INSTANCES]
  const seen = new Set<string>()
  const out: string[] = []
  for (const item of list) {
    if (!item || seen.has(item)) continue
    seen.add(item)
    out.push(item)
  }
  return out
}

export async function resolveAudio(
  videoId: string,
  tier: AudioTier,
  bases: string[],
  signal?: AbortSignal,
): Promise<ResolvedAudio | null> {
  for (const base of bases) {
    if (signal?.aborted) return null
    const found = await fromBase(base, videoId, tier, signal)
    if (found) return found
  }
  return null
}

async function fromBase(
  base: string,
  videoId: string,
  tier: AudioTier,
  signal?: AbortSignal,
): Promise<ResolvedAudio | null> {
  const root = base.replace(/\/$/, '')
  const paths = [
    `${root}/api/v1/videos/${videoId}?local=true`,
    `${root}/streams/${videoId}`,
    `${root}/api/v1/videos/${videoId}`,
  ]
  for (const url of paths) {
    try {
      const response = await fetch(url, {
        signal,
        headers: { Accept: 'application/json' },
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
      })
      if (!response.ok) continue
      const data: unknown = await response.json()
      const audio = pickAudio(data, tier)
      if (!audio) continue
      return { url: audio.url, mime: audio.mime, duration: payloadDuration(data), base: root }
    } catch {
      continue
    }
  }
  return null
}
