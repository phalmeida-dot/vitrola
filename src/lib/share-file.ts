import { downloadText } from './import-export'

export function libraryFilename(date = new Date()): string {
  const pad = (value: number) => String(value).padStart(2, '0')
  return `vitrola-biblioteca-${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}.json`
}

export async function shareOrDownload(filename: string, content: string): Promise<'shared' | 'downloaded'> {
  const file = new File([content], filename, { type: 'application/json' })
  const nav = navigator as Navigator & { canShare?: (data: ShareData) => boolean }
  if (typeof navigator.share === 'function' && nav.canShare?.({ files: [file] })) {
    await navigator.share({ files: [file], title: 'Vitrola', text: 'Minha biblioteca do Vitrola' })
    return 'shared'
  }
  downloadText(filename, content, 'application/json')
  return 'downloaded'
}
