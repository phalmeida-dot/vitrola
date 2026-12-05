import { openDB, type IDBPDatabase } from 'idb'
import { fetchLyrics } from './lyrics'
import { instanceOrder, resolveAudio } from './streams'

type Row = { id: string; mime: string; blob: Blob; bytes: number; savedAt: number }

type OfflineDB = { files: { key: string; value: Row } }

export type DownloadJob = {
  label: string
  done: number
  total: number
  failed: { id: string; reason: string }[]
  running: boolean
}

type Listener = () => void

let database: IDBPDatabase<OfflineDB> | null = null
const urls = new Map<string, string>()
const ids = new Set<string>()
let bytes = 0
let ready = false
let version = 0
const listeners = new Set<Listener>()
let job: DownloadJob | null = null
let controller: AbortController | null = null

function emit() {
  version += 1
  for (const listener of listeners) listener()
}

export function offlineVersion() {
  return version
}

export function subscribeOffline(listener: Listener) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function offlineSnapshot() {
  return { ids, bytes, ready, job }
}

async function db() {
  if (database) return database
  database = await openDB<OfflineDB>('vitrola-offline', 1, {
    upgrade(store) {
      store.createObjectStore('files', { keyPath: 'id' })
    },
  })
  return database
}

export async function loadOffline() {
  const store = await db()
  const rows = await store.getAll('files')
  ids.clear()
  bytes = 0
  for (const row of rows) {
    ids.add(row.id)
    bytes += row.bytes
  }
  ready = true
  emit()
  void navigator.storage?.persist?.()
}

export async function localPlayUrl(id: string): Promise<string | null> {
  const cached = urls.get(id)
  if (cached) return cached
  if (!ids.has(id) && ready) return null
  const store = await db()
  const row = await store.get('files', id)
  if (!row) return null
  const url = URL.createObjectURL(row.blob)
  urls.set(id, url)
  ids.add(id)
  return url
}

async function putFile(id: string, blob: Blob) {
  const store = await db()
  const previous = await store.get('files', id)
  const row: Row = { id, mime: blob.type || 'application/octet-stream', blob, bytes: blob.size, savedAt: Date.now() }
  await store.put('files', row)
  if (previous) bytes -= previous.bytes
  if (!ids.has(id)) ids.add(id)
  bytes += row.bytes
  const old = urls.get(id)
  if (old) URL.revokeObjectURL(old)
  urls.set(id, URL.createObjectURL(blob))
  emit()
}

export async function deleteOffline(id: string) {
  const store = await db()
  const previous = await store.get('files', id)
  await store.delete('files', id)
  if (previous) bytes -= previous.bytes
  ids.delete(id)
  const old = urls.get(id)
  if (old) URL.revokeObjectURL(old)
  urls.delete(id)
  emit()
}

export async function deleteAllOffline() {
  const store = await db()
  await store.clear('files')
  for (const url of urls.values()) URL.revokeObjectURL(url)
  urls.clear()
  ids.clear()
  bytes = 0
  emit()
}

export function formatBytes(value: number): string {
  if (value < 1024) return `${value} B`
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(0)} KB`
  return `${(value / (1024 * 1024)).toFixed(1)} MB`
}

export async function storageLine(): Promise<string> {
  const estimate = await navigator.storage?.estimate?.()
  const used = formatBytes(bytes)
  if (!estimate?.quota) return `${used} neste aparelho`
  return `${used} de áudio · cota ${formatBytes(estimate.quota)}`
}

export type DownloadResult = { ok: true; mime: string } | { ok: false; reason: string }

export async function downloadOne(
  id: string,
  signal?: AbortSignal,
  lyric?: { title: string; artist: string; duration: number | null },
): Promise<DownloadResult> {
  const found = await resolveAudio(id, 'max', instanceOrder('', []), signal)
  if (!found) return { ok: false, reason: 'Nenhuma instância entregou o áudio.' }
  let response: Response
  try {
    response = await fetch(found.url, { signal, credentials: 'omit' })
  } catch {
    if (signal?.aborted) return { ok: false, reason: 'Cancelado.' }
    return { ok: false, reason: 'O servidor não deixa baixar este arquivo (CORS ou rede).' }
  }
  if (!response.ok) return { ok: false, reason: `O áudio respondeu ${response.status}.` }
  const blob = await response.blob()
  if (!blob.size) return { ok: false, reason: 'O arquivo veio vazio.' }
  const typed = blob.type ? blob : new Blob([blob], { type: found.mime })
  await putFile(id, typed)
  if (lyric) void fetchLyrics(lyric.artist, lyric.title, lyric.duration)
  return { ok: true, mime: typed.type }
}

export async function downloadMany(
  label: string,
  items: { id: string; title: string; artist: string; duration: number | null }[],
) {
  if (controller) controller.abort()
  controller = new AbortController()
  const signal = controller.signal
  job = { label, done: 0, total: items.length, failed: [], running: true }
  emit()
  void navigator.storage?.persist?.()
  for (const item of items) {
    if (signal.aborted) break
    if (ids.has(item.id)) {
      job.done += 1
      emit()
      continue
    }
    const result = await downloadOne(item.id, signal, item)
    if (!job) return
    job.done += 1
    if (!result.ok && result.reason !== 'Cancelado.') job.failed.push({ id: item.id, reason: result.reason })
    emit()
  }
  if (job) job.running = false
  controller = null
  emit()
}

export function cancelDownload() {
  controller?.abort()
  if (job) job.running = false
  emit()
}

export async function fileFor(id: string, title: string): Promise<{ name: string; blob: Blob } | null> {
  const store = await db()
  const row = await store.get('files', id)
  if (!row) return null
  const ext = /webm/i.test(row.mime) ? 'webm' : /mp4|m4a|aac/i.test(row.mime) ? 'm4a' : 'audio'
  const safe = title.replace(/[^\p{L}\p{N}\s._-]+/gu, '').trim() || id
  return { name: `${safe}.${ext}`, blob: row.blob }
}
