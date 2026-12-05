import { accentFromId } from './color'

export type PlaylistPaint = { a: string; b: string }

const NAMED: Record<string, PlaylistPaint> = {
  Audiofilia: { a: '#6d5efc', b: '#22d3c5' },
  Aline: { a: '#ff4d6d', b: '#ffb703' },
}

export function playlistPaint(name: string): PlaylistPaint {
  return NAMED[name] ?? { a: accentFromId(name), b: '#ff7a59' }
}
