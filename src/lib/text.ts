const JUNK =
  /\s*(?:\((?:[^)]*\b(?:official|oficial|audio|lyric|lyrics|video|videoclipe|hd|4k|remaster(?:ed)?|visuali[sz]er|clipe)\b[^)]*)\)|\[(?:[^\]]*\b(?:official|oficial|hd|4k|remaster(?:ed)?)\b[^\]]*)\])\s*/gi

export function normalize(value: string): string {
  return value
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .trim()
}

export function stripJunk(title: string): string {
  let out = title.replace(/\s+/g, ' ').trim()
  for (let i = 0; i < 4; i++) {
    const next = out.replace(JUNK, ' ').replace(/\s+/g, ' ').trim()
    if (next === out) break
    out = next
  }
  return out
}

export function cleanChannel(name: string): string {
  return name
    .replace(/\s*-\s*topic$/i, '')
    .replace(/vevo$/i, '')
    .replace(/\s*official$/i, '')
    .replace(/[_]+/g, ' ')
    .trim()
}

function channelIsGeneric(rawAuthor: string): boolean {
  return /vevo|official|topic|emimusic|\brecords\b|\bmusic\b/i.test(rawAuthor)
}

export function splitTitle(rawTitle: string, rawAuthor: string): { title: string; artist: string } {
  const cleaned = stripJunk(rawTitle)
  const author = cleanChannel(rawAuthor)
  const match = cleaned.match(/^(.+?)\s+[-–—]\s+(.+)$/)
  if (match) {
    const left = match[1]!.trim()
    const right = match[2]!.trim()
    let artist = left
    if (author && !channelIsGeneric(rawAuthor)) {
      const same = normalize(author) === normalize(left) || normalize(left).startsWith(normalize(author))
      if (same) artist = author
    }
    return {
      title: right || cleaned || 'Sem título',
      artist: artist || 'Artista desconhecido',
    }
  }
  return {
    title: cleaned || 'Sem título',
    artist: author || 'Artista desconhecido',
  }
}

/** Conservative cleanup for deduping: remaster / official video / lyric / HD tags only. */
const TRAILING_JUNK =
  /(?:\s*[-–—:,]+\s*|\s+)(?:\(\s*)?(?:\d{2,4}\s+)?(?:remaster(?:ed)?(?:\s*\d{2,4})?|official(?:\s+music)?\s+video|official\s+audio|official\s+lyric\s+video|lyric(?:s)?(?:\s+video)?|visuali[sz]er|video\s+oficial|clipe\s+oficial|a?udio\s+oficial|(?:official\s+)?(?:4k|1080p|720p|hd|hq))\b(?:\s*\))?$/i

export function canonicalTitle(title: string): string {
  let out = stripJunk(title)
  for (let i = 0; i < 4; i++) {
    const next = out.replace(TRAILING_JUNK, '').replace(/\s+/g, ' ').trim().replace(/[-–—:,.(]+$/g, '').trim()
    if (next === out) break
    out = next
  }
  return out
}
