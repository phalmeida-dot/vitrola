import { openDB, type DBSchema, type IDBPDatabase } from 'idb'
import { DEFAULT_SETTINGS, normalizeSettings, type Playlist, type Settings, type Track } from '../types'

export type PlayerPersist = {
  queue: string[]
  index: number
  shuffle: boolean
  repeat: 'off' | 'all' | 'one'
  speed: number
  position: number
  orderBeforeShuffle: string[] | null
  trackId: string | null
  videoOpen: boolean
  handoff?: {
    active: boolean
    index: number
    openedAt: number
    chunkStart: number
    chunkEnd: number
    total: number
  } | null
}

type KvValue = Settings | PlayerPersist | boolean | number | string[]

interface VitrolaSchema extends DBSchema {
  tracks: { key: string; value: Track }
  playlists: { key: string; value: Playlist }
  kv: { key: string; value: KvValue }
}

export type LibrarySnapshot = {
  tracks: Track[]
  playlists: Playlist[]
  settings: Settings
  player: PlayerPersist | null
  catalogRevision: number
  droppedIds: string[]
  persisted: boolean
}

type Memory = {
  tracks: Map<string, Track>
  playlists: Map<string, Playlist>
  kv: Map<string, KvValue>
}

let database: IDBPDatabase<VitrolaSchema> | null = null
let memory: Memory | null = null
let persisted = true

async function store(): Promise<void> {
  if (database || memory) return
  try {
    database = await openDB<VitrolaSchema>('vitrola', 1, {
      upgrade(db) {
        db.createObjectStore('tracks', { keyPath: 'id' })
        db.createObjectStore('playlists', { keyPath: 'id' })
        db.createObjectStore('kv')
      },
    })
  } catch {
    persisted = false
    memory = { tracks: new Map(), playlists: new Map(), kv: new Map() }
  }
}

export async function loadLibrary(): Promise<LibrarySnapshot> {
  await store()
  if (memory) return snapshotFromMemory()
  const db = database!
  const [tracks, playlists, settings, player, catalogRevision, droppedIds] = await Promise.all([
    db.getAll('tracks'),
    db.getAll('playlists'),
    db.get('kv', 'settings'),
    db.get('kv', 'player'),
    db.get('kv', 'catalogRevision'),
    db.get('kv', 'droppedIds'),
  ])
  return {
    tracks,
    playlists,
    settings: isSettings(settings) ? normalizeSettings(settings) : DEFAULT_SETTINGS,
    player: isPlayer(player) ? player : null,
    catalogRevision: typeof catalogRevision === 'number' ? catalogRevision : 0,
    droppedIds: isIdList(droppedIds) ? droppedIds : [],
    persisted,
  }
}

export async function saveTrack(track: Track): Promise<void> {
  await store()
  if (memory) {
    memory.tracks.set(track.id, track)
    return
  }
  await database!.put('tracks', track)
}

export async function removeTrackRow(id: string): Promise<void> {
  await store()
  if (memory) {
    memory.tracks.delete(id)
    return
  }
  await database!.delete('tracks', id)
}

export async function savePlaylist(playlist: Playlist): Promise<void> {
  await store()
  if (memory) {
    memory.playlists.set(playlist.id, playlist)
    return
  }
  await database!.put('playlists', playlist)
}

export async function removePlaylistRow(id: string): Promise<void> {
  await store()
  if (memory) {
    memory.playlists.delete(id)
    return
  }
  await database!.delete('playlists', id)
}

export async function saveDroppedIds(ids: string[]): Promise<void> {
  await store()
  const unique = [...new Set(ids.filter(Boolean))]
  if (memory) {
    memory.kv.set('droppedIds', unique)
    return
  }
  await database!.put('kv', unique, 'droppedIds')
}

export async function saveCatalogRevision(revision: number): Promise<void> {
  await store()
  if (memory) {
    memory.kv.set('catalogRevision', revision)
    return
  }
  await database!.put('kv', revision, 'catalogRevision')
}

export async function saveSettings(settings: Settings): Promise<void> {
  await store()
  if (memory) {
    memory.kv.set('settings', settings)
    return
  }
  await database!.put('kv', settings, 'settings')
}

export async function savePlayer(player: PlayerPersist): Promise<void> {
  await store()
  if (memory) {
    memory.kv.set('player', player)
    return
  }
  await database!.put('kv', player, 'player')
}

export async function clearLibrary(): Promise<void> {
  await store()
  if (memory) {
    memory.tracks.clear()
    memory.playlists.clear()
    memory.kv.set('seeded', true)
    memory.kv.delete('player')
    memory.kv.delete('droppedIds')
    return
  }
  const db = database!
  const tx = db.transaction(['tracks', 'playlists', 'kv'], 'readwrite')
  await tx.objectStore('tracks').clear()
  await tx.objectStore('playlists').clear()
  await tx.objectStore('kv').delete('player')
  await tx.objectStore('kv').delete('droppedIds')
  await tx.objectStore('kv').put(true, 'seeded')
  await tx.done
}

function snapshotFromMemory(): LibrarySnapshot {
  const revision = memory!.kv.get('catalogRevision')
  return {
    tracks: [...memory!.tracks.values()],
    playlists: [...memory!.playlists.values()],
    settings: isSettings(memory!.kv.get('settings'))
      ? normalizeSettings(memory!.kv.get('settings') as Settings)
      : DEFAULT_SETTINGS,
    player: isPlayer(memory!.kv.get('player')) ? (memory!.kv.get('player') as PlayerPersist) : null,
    catalogRevision: typeof revision === 'number' ? revision : 0,
    droppedIds: isIdList(memory!.kv.get('droppedIds')) ? (memory!.kv.get('droppedIds') as string[]) : [],
    persisted,
  }
}

function isIdList(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string')
}

function isSettings(value: unknown): value is Settings {
  return Boolean(value && typeof value === 'object' && 'theme' in value)
}

function isPlayer(value: unknown): value is PlayerPersist {
  return Boolean(value && typeof value === 'object' && 'queue' in value)
}
