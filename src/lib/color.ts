const PALETTE = ['#ff4d3c', '#ff8a3d', '#e2a93b', '#2faf86', '#2f9fbe', '#6d8dff', '#c86bff', '#ff5d8f']

export function accentFromId(id: string): string {
  let hash = 0
  for (let i = 0; i < id.length; i++) hash = (hash * 31 + id.charCodeAt(i)) >>> 0
  return PALETTE[hash % PALETTE.length]!
}

export function accentFromPixels(data: Uint8ClampedArray): string | null {
  const scored: { r: number; g: number; b: number; score: number }[] = []
  for (let i = 0; i < data.length; i += 4) {
    const alpha = data[i + 3] ?? 0
    if (alpha < 200) continue
    const r = data[i] ?? 0
    const g = data[i + 1] ?? 0
    const b = data[i + 2] ?? 0
    const { s, l } = rgbToHsl(r, g, b)
    if (l < 0.08 || l > 0.92 || s < 0.18) continue
    scored.push({ r, g, b, score: s * (1 - Math.abs(l - 0.45)) })
  }
  if (!scored.length) return null
  scored.sort((a, b) => b.score - a.score)
  const take = scored.slice(0, Math.max(1, Math.ceil(scored.length * 0.35)))
  let r = 0
  let g = 0
  let b = 0
  for (const pixel of take) {
    r += pixel.r
    g += pixel.g
    b += pixel.b
  }
  return tuneAccent(r / take.length, g / take.length, b / take.length)
}

export function inkFor(hex: string): string {
  const rgb = hexToRgb(hex)
  if (!rgb) return '#fff8f5'
  const lum = relativeLuminance(rgb.r, rgb.g, rgb.b)
  return lum > 0.62 ? '#2a100c' : '#fff8f5'
}

export async function accentFromImage(url: string): Promise<string | null> {
  if (typeof document === 'undefined') return null
  try {
    const image = await loadImage(url)
    const canvas = document.createElement('canvas')
    const size = 24
    canvas.width = size
    canvas.height = size
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    if (!ctx) return null
    ctx.drawImage(image, 0, 0, size, size)
    const pixels = ctx.getImageData(0, 0, size, size).data
    return accentFromPixels(pixels)
  } catch {
    return null
  }
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image()
    image.crossOrigin = 'anonymous'
    image.onload = () => resolve(image)
    image.onerror = () => reject(new Error('image'))
    image.src = url
  })
}

function tuneAccent(r: number, g: number, b: number): string {
  const { h, s, l } = rgbToHsl(r, g, b)
  return hslToHex(h, clamp(s, 0.45, 0.82), clamp(l, 0.46, 0.58))
}

function rgbToHsl(r: number, g: number, b: number): { h: number; s: number; l: number } {
  const rn = r / 255
  const gn = g / 255
  const bn = b / 255
  const max = Math.max(rn, gn, bn)
  const min = Math.min(rn, gn, bn)
  const l = (max + min) / 2
  if (max === min) return { h: 0, s: 0, l }
  const d = max - min
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min)
  let h = 0
  if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0)
  else if (max === gn) h = (bn - rn) / d + 2
  else h = (rn - gn) / d + 4
  return { h: h / 6, s, l }
}

function hslToHex(h: number, s: number, l: number): string {
  const hue = (p: number, q: number, t: number) => {
    let tt = t
    if (tt < 0) tt += 1
    if (tt > 1) tt -= 1
    if (tt < 1 / 6) return p + (q - p) * 6 * tt
    if (tt < 1 / 2) return q
    if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6
    return p
  }
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s
  const p = 2 * l - q
  const r = Math.round(hue(p, q, h + 1 / 3) * 255)
  const g = Math.round(hue(p, q, h) * 255)
  const b = Math.round(hue(p, q, h - 1 / 3) * 255)
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`
}

function hexToRgb(hex: string): { r: number; g: number; b: number } | null {
  const match = /^#?([0-9a-f]{6})$/i.exec(hex.trim())
  if (!match) return null
  const n = parseInt(match[1]!, 16)
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 }
}

function relativeLuminance(r: number, g: number, b: number): number {
  const lin = (c: number) => {
    const s = c / 255
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b)
}

function toHex(n: number): string {
  return n.toString(16).padStart(2, '0')
}

function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n))
}
