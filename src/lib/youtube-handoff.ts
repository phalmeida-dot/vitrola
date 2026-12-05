/** YouTube accepts about 50 ids on watch_videos before the URL gets awkward. */
export const WATCH_CHUNK = 50

export type YoutubeHandoff = {
  active: boolean
  index: number
  openedAt: number
  chunkStart: number
  chunkEnd: number
  total: number
}

export type WatchChunk = {
  ids: string[]
  start: number
  end: number
  total: number
  url: string | null
}

export function watchChunk(ids: string[], startIndex: number, size = WATCH_CHUNK): WatchChunk {
  const clean = ids.filter(Boolean)
  const total = clean.length
  if (!total) return { ids: [], start: 0, end: 0, total: 0, url: null }
  const start = Math.min(Math.max(0, startIndex), total - 1)
  const slice = clean.slice(start, start + size)
  return {
    ids: slice,
    start,
    end: start + slice.length,
    total,
    // No vq or quality flag: YouTube drops unknown params and ignores vq.
    // The opened tab follows the account and the network, not this setting.
    url: `https://www.youtube.com/watch_videos?video_ids=${slice.join(',')}`,
  }
}

/** Prompt only after the YouTube tab has actually taken the screen, then the Vitrola is visible again. */
export function shouldPromptHandoff(active: boolean, sawHidden: boolean, visible: boolean): boolean {
  return active && sawHidden && visible
}
