import { openDB, type DBSchema, type IDBPDatabase } from 'idb'
import biblioteca from '../data/biblioteca.json'
import { readSpotifyDump, spotifyPlaylists } from './spotify'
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

type KvValue = Settings | PlayerPersist | boolean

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
  if (memory) {
    if (memory.kv.get('seeded') !== true) seedMemory()
    return snapshotFromMemory()
  }
  const db = database!
  const seeded = await db.get('kv', 'seeded')
  if (seeded !== true) {
    const library = librarySeed()
    const tx = db.transaction(['tracks', 'playlists', 'kv'], 'readwrite')
    for (const track of library.tracks) await tx.objectStore('tracks').put(track)
    for (const playlist of library.playlists) await tx.objectStore('playlists').put(playlist)
    await tx.objectStore('kv').put(true, 'seeded')
    await tx.objectStore('kv').put(DEFAULT_SETTINGS, 'settings')
    await tx.done
  }
  const [tracks, playlists, settings, player] = await Promise.all([
    db.getAll('tracks'),
    db.getAll('playlists'),
    db.get('kv', 'settings'),
    db.get('kv', 'player'),
  ])
  return {
    tracks,
    playlists,
    settings: isSettings(settings) ? normalizeSettings(settings) : DEFAULT_SETTINGS,
    player: isPlayer(player) ? player : null,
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
    return
  }
  const db = database!
  const tx = db.transaction(['tracks', 'playlists', 'kv'], 'readwrite')
  await tx.objectStore('tracks').clear()
  await tx.objectStore('playlists').clear()
  await tx.objectStore('kv').delete('player')
  await tx.objectStore('kv').put(true, 'seeded')
  await tx.done
}

function librarySeed(): { tracks: Track[]; playlists: Playlist[] } {
  const dump = readSpotifyDump(biblioteca)
  if (!dump) return { tracks: [], playlists: [] }
  return { tracks: dump.tracks, playlists: spotifyPlaylists(dump.groups) }
}

function seedMemory(): void {
  if (!memory) return
  const library = librarySeed()
  for (const track of library.tracks) memory.tracks.set(track.id, track)
  for (const playlist of library.playlists) memory.playlists.set(playlist.id, playlist)
  memory.kv.set('seeded', true)
  memory.kv.set('settings', DEFAULT_SETTINGS)
}

function snapshotFromMemory(): LibrarySnapshot {
  return {
    tracks: [...memory!.tracks.values()],
    playlists: [...memory!.playlists.values()],
    settings: isSettings(memory!.kv.get('settings'))
      ? normalizeSettings(memory!.kv.get('settings') as Settings)
      : DEFAULT_SETTINGS,
    player: isPlayer(memory!.kv.get('player')) ? (memory!.kv.get('player') as PlayerPersist) : null,
    persisted,
  }
}

function isSettings(value: unknown): value is Settings {
  return Boolean(value && typeof value === 'object' && 'theme' in value)
}

function isPlayer(value: unknown): value is PlayerPersist {
  return Boolean(value && typeof value === 'object' && 'queue' in value)
}
