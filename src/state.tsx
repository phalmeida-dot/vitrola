import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import {
  clearLibrary,
  loadLibrary,
  saveCatalogRevision,
  saveDroppedIds,
  removePlaylistRow,
  removeTrackRow,
  savePlayer,
  savePlaylist,
  saveSettings,
  saveTrack,
} from './lib/db'
import { downloadText, parseImport, toCsv, toJson, toUrlList, type LooseTrack } from './lib/import-export'
import { libraryFilename, shareOrDownload } from './lib/share-file'
import { CATALOG_REVISION, mergeCatalog, type Catalog } from './lib/catalog'
import { mergeDuplicates, remapPlayerIds } from './lib/dedupe'
import { forgetPlay, migratePlays, recordPlay } from './lib/plays'
import { normalizeThumbnail, parseVideoId, thumbnail, watchUrl } from './lib/ids'
import { mergePlaylistIds, playlistIdFor, type SpotifyGroup } from './lib/spotify'
import { fetchOEmbed, fetchPlaylistByApi, fetchPlaylistByInstance } from './lib/youtube'
import { engine, type PlayerPersist } from './player/engine'
import { pushToast } from './ui/bus'
import { clearReviewFlags, DEFAULT_SETTINGS, type Playlist, type Settings, type Track, type VideoAlt } from './types'

export type ImportResult = {
  added: number
  duplicate: number
  unavailable: number
  pending: number
  message?: string
  playlistName?: string
}

type LibraryValue = {
  ready: boolean
  persisted: boolean
  tracks: Track[]
  playlists: Playlist[]
  settings: Settings
  launch: { colar: boolean; favoritas: boolean; capture: string }
  clearLaunch: () => void
  setTheme: (theme: Settings['theme']) => void
  setApiKey: (apiKey: string) => void
  setStreamBase: (streamBase: string) => void
  setQuality: (quality: Settings['quality']) => void
  setSaveData: (saveData: boolean) => void
  importText: (text: string, mode?: 'merge' | 'replace') => Promise<ImportResult>
  downloadLibrary: () => Promise<void>
  addSavedTrack: (input: { id: string; title: string; artist: string }) => boolean
  updateTrack: (id: string, patch: Partial<Track>) => void
  removeTrack: (id: string) => void
  removeSamples: () => void
  toggleFavorite: (id: string) => void
  swapAlternative: (id: string) => void
  createPlaylist: (name: string) => string | null
  renamePlaylist: (id: string, name: string) => void
  deletePlaylist: (id: string) => void
  addToPlaylist: (playlistId: string, trackId: string) => void
  removeFromPlaylist: (playlistId: string, trackId: string) => void
  verifyAll: (onProgress: (done: number, total: number) => void) => Promise<number>
  exportJson: () => void
  exportCsv: () => void
  exportUrls: () => void
  resetAll: () => Promise<void>
}

const LibraryContext = createContext<LibraryValue | null>(null)


async function loadBuiltinCatalog(): Promise<Catalog | null> {
  try {
    const response = await fetch(new URL('catalog.json', document.baseURI))
    if (!response.ok) return null
    const data = (await response.json()) as Catalog
    if (!data || !Array.isArray(data.tracks) || !Array.isArray(data.playlists)) return null
    return data
  } catch {
    return null
  }
}

export function LibraryProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false)
  const [persisted, setPersisted] = useState(true)
  const [tracks, setTracks] = useState<Track[]>([])
  const [playlists, setPlaylists] = useState<Playlist[]>([])
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS)
  const [launch, setLaunch] = useState({ colar: false, favoritas: false, capture: '' })
  const tracksRef = useRef(tracks)
  const playlistsRef = useRef(playlists)
  const settingsRef = useRef(settings)
  tracksRef.current = tracks
  playlistsRef.current = playlists
  settingsRef.current = settings

  useEffect(() => {
    let gone = false
    void (async () => {
      const loaded = await loadLibrary()
      if (gone) return
      const migrated = loaded.tracks.map((track) => {
        const thumbnailUrl = normalizeThumbnail(track.id, track.thumbnail)
        return thumbnailUrl === track.thumbnail ? track : { ...track, thumbnail: thumbnailUrl }
      })
      const dirty = migrated.filter((track, index) => track !== loaded.tracks[index])
      const builtin = await loadBuiltinCatalog()
      const merged = builtin
        ? mergeCatalog(migrated, loaded.playlists, builtin, loaded.catalogRevision, loaded.droppedIds)
        : { tracks: migrated, playlists: loaded.playlists, addedTracks: 0, addedPlaylistSongs: 0, applied: false }
      const afterPlays = migratePlays(merged.tracks)
      const afterReview = clearReviewFlags(afterPlays.tracks)
      const deduped = mergeDuplicates(afterReview.tracks, merged.playlists)
      const tracks = deduped.tracks
      const playlists = deduped.playlists
      const freshIds = new Set([
        ...dirty.map((track) => track.id),
        ...afterPlays.patched.map((track) => track.id),
        ...afterReview.patched.map((track) => track.id),
        ...tracks.filter((track) => !loaded.tracks.some((item) => item.id === track.id)).map((track) => track.id),
        ...tracks.filter((track) => deduped.alias.size && afterReview.tracks.some((item) => item.id === track.id && item !== track)).map((track) => track.id),
      ])
      const tracksToSave = tracks.filter((track) => freshIds.has(track.id))
      const playlistsChanged = deduped.mergedTracks > 0 || merged.addedTracks || merged.addedPlaylistSongs
      if (tracksToSave.length || playlistsChanged || deduped.droppedIds.length) {
        await Promise.all([
          ...tracksToSave.map((track) => saveTrack(track)),
          ...(playlistsChanged ? playlists.map((playlist) => savePlaylist(playlist)) : []),
          ...deduped.droppedIds.map((id) => removeTrackRow(id)),
        ])
      }
      if (deduped.droppedIds.length) {
        const dropped = [...new Set([...loaded.droppedIds, ...deduped.droppedIds])]
        await saveDroppedIds(dropped)
        for (const [loser, winner] of deduped.alias) {
          const kept = tracks.find((track) => track.id === winner)
          if (kept && (kept.playCount || 0) > 0) recordPlay(winner, kept.playCount, kept.lastPlayedAt || Date.now())
          forgetPlay(loser)
        }
        if (loaded.player) {
          const remapped = remapPlayerIds(loaded.player, deduped.alias)
          if (remapped !== loaded.player) {
            loaded.player = remapped
            await savePlayer(remapped)
          }
        }
      }
      if (merged.applied) await saveCatalogRevision(CATALOG_REVISION)
      tracksRef.current = tracks
      playlistsRef.current = playlists
      settingsRef.current = loaded.settings
      setTracks(tracks)
      setPlaylists(playlists)
      setSettings(loaded.settings)
      setPersisted(loaded.persisted)
      const params = new URLSearchParams(location.search)
      const sharedLink = [params.get('url'), params.get('text')].find((value) => value && parseVideoId(value)) || ''
      setLaunch({ colar: params.get('colar') === '1', favoritas: params.get('ver') === 'favoritas', capture: sharedLink })
      if ([...params.keys()].length) history.replaceState(null, '', location.pathname)
      engine.setHooks({
        track: (id) => tracksRef.current.find((track) => track.id === id),
        onCountedPlay: (id) => notePlay(id),
        onUnavailable: (id) => patchTrack(id, { unavailable: true }),
        onDuration: (id, sec) => patchTrack(id, { durationSec: sec }),
        onPersist: (snap) => void savePlayer(snap as PlayerPersist),
        onToast: pushToast,
      })
      engine.setStreamBase(loaded.settings.streamBase)
      engine.restore(loaded.player)
      engine.warmup()
      engine.prime(loaded.player?.trackId ?? null)
      if (!loaded.persisted) pushToast('Não consegui gravar a discoteca neste navegador. Ela some se você fechar a aba.')
      setReady(true)
    })()
    return () => {
      gone = true
    }
    // The boot runs once. Helpers close over refs, not the first render's state.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    const dark =
      settings.theme === 'dark' ||
      (settings.theme === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches)
    document.documentElement.dataset.theme = dark ? 'dark' : 'light'
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#14110f' : '#f3eee7')
    try {
      localStorage.setItem('vitrola-theme', settings.theme)
    } catch {
      /* private mode can block it */
    }
    const media = window.matchMedia('(prefers-color-scheme: dark)')
    const onChange = () => {
      if (settingsRef.current.theme !== 'system') return
      const next = media.matches ? 'dark' : 'light'
      document.documentElement.dataset.theme = next
    }
    media.addEventListener('change', onChange)
    return () => media.removeEventListener('change', onChange)
  }, [settings.theme])

  useEffect(() => {
    engine.setStreamBase(settings.streamBase)
    engine.setListenPrefs(settings.quality, settings.saveData)
  }, [settings.streamBase, settings.quality, settings.saveData])

  function putTrack(track: Track) {
    const next = tracksRef.current.some((item) => item.id === track.id)
      ? tracksRef.current.map((item) => (item.id === track.id ? track : item))
      : [...tracksRef.current, track]
    tracksRef.current = next
    setTracks(next)
    void saveTrack(track)
  }

  function patchTrack(id: string, patch: Partial<Track>) {
    const current = tracksRef.current.find((track) => track.id === id)
    if (!current) return
    putTrack({ ...current, ...patch })
  }

  function notePlay(id: string) {
    const current = tracksRef.current.find((track) => track.id === id)
    if (!current) return
    const playCount = current.playCount + 1
    const lastPlayedAt = Date.now()
    recordPlay(id, playCount, lastPlayedAt)
    putTrack({ ...current, playCount, lastPlayedAt, unavailable: false })
  }

  function putPlaylist(playlist: Playlist) {
    const next = playlistsRef.current.some((item) => item.id === playlist.id)
      ? playlistsRef.current.map((item) => (item.id === playlist.id ? playlist : item))
      : [...playlistsRef.current, playlist]
    playlistsRef.current = next
    setPlaylists(next)
    void savePlaylist(playlist)
  }

  function writeSettings(next: Settings) {
    settingsRef.current = next
    setSettings(next)
    void saveSettings(next)
  }

  async function addRemote(items: { id: string; title?: string; artist?: string; album?: string; genre?: string; tags?: string[]; favorite?: boolean; thumbnail?: string }[], enrich: boolean): Promise<ImportResult> {
    const result: ImportResult = { added: 0, duplicate: 0, unavailable: 0, pending: 0 }
    const queue = items.filter((item) => item.id)
    let cursor = 0
    const worker = async () => {
      while (cursor < queue.length) {
        const item = queue[cursor++]!
        const existing = tracksRef.current.find((track) => track.id === item.id)
        if (!enrich) {
          if (existing) {
            result.duplicate += 1
            continue
          }
          result.added += 1
          putTrack(makeTrack(item.id, { title: item.title, artist: item.artist, album: item.album, genre: item.genre, tags: item.tags, favorite: item.favorite, thumbnail: item.thumbnail || thumbnail(item.id), needsMeta: !item.title }))
          continue
        }
        const meta = await fetchOEmbed(item.id)
        const again = tracksRef.current.find((track) => track.id === item.id)
        if (again) {
          result.duplicate += 1
          if (meta.ok && (again.needsMeta || again.title === 'Sem título' || again.title === 'Link indisponível')) {
            putTrack({ ...again, title: meta.title, artist: meta.artist, thumbnail: meta.thumbnail, needsMeta: false, unavailable: false })
          }
          continue
        }
        if (meta.ok) {
          result.added += 1
          putTrack(makeTrack(item.id, { title: item.title || meta.title, artist: item.artist || meta.artist, album: item.album, genre: item.genre, tags: item.tags, favorite: item.favorite, thumbnail: meta.thumbnail, needsMeta: false }))
        } else if (meta.unavailable) {
          result.unavailable += 1
          putTrack(makeTrack(item.id, { title: item.title || 'Link indisponível', artist: item.artist, unavailable: true, needsMeta: false }))
        } else {
          result.pending += 1
          putTrack(makeTrack(item.id, { title: item.title, artist: item.artist, needsMeta: !item.title }))
        }
      }
    }
    await Promise.all(Array.from({ length: Math.min(4, queue.length) }, () => worker()))
    return result
  }

  async function importRaw(text: string): Promise<ImportResult> {
    const plan = parseImport(text)
    if (plan.kind === 'empty') {
      return { added: 0, duplicate: 0, unavailable: 0, pending: 0, message: 'Não encontrei nenhum link do YouTube nesse texto.' }
    }
    if (plan.kind === 'videos') return addRemote(plan.ids.map((id) => ({ id })), true)
    if (plan.kind === 'playlist') return importPlaylist(plan.playlistId)
    if (plan.kind === 'spotify') return mergeSpotify(plan.tracks, plan.groups)
    const loose = plan.tracks
    const enriched = loose.filter((track) => !track.title)
    const ready = loose.filter((track) => track.title)
    const direct = await addRemote(ready.map(looseToInput), false)
    const fetched = enriched.length ? await addRemote(enriched.map(looseToInput), true) : emptyResult()
    for (const playlist of plan.playlists) {
      const id = playlist.id || crypto.randomUUID()
      const existing = playlistsRef.current.find((item) => item.id === id)
      putPlaylist({
        id,
        name: playlist.name,
        trackIds: playlist.trackIds,
        createdAt: existing?.createdAt ?? Date.now(),
        updatedAt: Date.now(),
        sample: false,
      })
    }
    return {
      added: direct.added + fetched.added,
      duplicate: direct.duplicate + fetched.duplicate,
      unavailable: direct.unavailable + fetched.unavailable,
      pending: direct.pending + fetched.pending,
      playlistName: plan.playlists[0]?.name,
    }
  }

  async function importPlaylist(playlistId: string): Promise<ImportResult> {
    const key = settingsRef.current.apiKey.trim()
    const base = settingsRef.current.streamBase.trim()
    if (key) {
      const remote = await fetchPlaylistByApi(playlistId, key)
      if (!Array.isArray(remote)) {
        return { ...emptyResult(), message: `A API do YouTube recusou: ${remote.error}` }
      }
      return finishPlaylist(remote, 'Playlist importada')
    }
    if (base) {
      const remote = await fetchPlaylistByInstance(playlistId, base)
      if (remote?.length) return finishPlaylist(remote, 'Playlist importada')
    }
    return {
      ...emptyResult(),
      message:
        'Não deu para ler essa playlist daqui. O YouTube não entrega a lista para uma página estática sem uma chave opcional da API, gravada só neste aparelho, ou uma instância Invidious/Piped. Cole os links, um por linha.',
    }
  }

  async function finishPlaylist(remote: { id: string; title: string; artist: string }[], name: string): Promise<ImportResult> {
    const result = await addRemote(
      remote.map((item) => ({ id: item.id, title: item.title, artist: item.artist })),
      false,
    )
    const id = crypto.randomUUID()
    putPlaylist({
      id,
      name,
      trackIds: remote.map((item) => item.id),
      createdAt: Date.now(),
      updatedAt: Date.now(),
      sample: false,
    })
    result.playlistName = name
    return result
  }

  function mergeSpotify(incoming: Track[], groups: SpotifyGroup[]): ImportResult {
    const result = emptyResult()
    const idMap = new Map<string, string>()
    for (const track of incoming) {
      const bySpotify = track.spotifyUrl
        ? tracksRef.current.find((item) => item.spotifyUrl && item.spotifyUrl === track.spotifyUrl)
        : undefined
      const byId = tracksRef.current.find((item) => item.id === track.id)
      const existing = bySpotify || byId
      if (existing) {
        result.duplicate += 1
        idMap.set(track.id, existing.id)
        continue
      }
      result.added += 1
      putTrack(track)
      idMap.set(track.id, track.id)
    }
    const names: string[] = []
    for (const group of groups) {
      const trackIds = group.trackIds.map((id) => idMap.get(id) ?? id)
      const id = playlistIdFor(group.name)
      const existing = playlistsRef.current.find((playlist) => playlist.id === id || playlist.name === group.name)
      if (!existing) {
        putPlaylist({
          id,
          name: group.name,
          trackIds,
          createdAt: Date.now(),
          updatedAt: Date.now(),
          sample: false,
        })
      } else {
        const merged = mergePlaylistIds(existing.trackIds, trackIds)
        const changed = merged.length !== existing.trackIds.length || merged.some((item, index) => item !== existing.trackIds[index])
        if (changed || existing.name !== group.name) {
          putPlaylist({ ...existing, name: group.name, trackIds: merged, updatedAt: Date.now() })
        }
      }
      names.push(group.name)
    }
    result.playlistName = names.join(' e ')
    return result
  }

  function swapAlternative(id: string) {
    const track = tracksRef.current.find((item) => item.id === id)
    if (!track?.alternative) {
      pushToast('Não há outra versão guardada para esta faixa.')
      return
    }
    const alt = track.alternative
    if (tracksRef.current.some((item) => item.id === alt.id)) {
      pushToast('Essa alternativa já está na discoteca.')
      return
    }
    const previous: VideoAlt = {
      id: track.id,
      url: track.url,
      title: track.youtubeTitle || track.title,
      channel: track.youtubeChannel,
      durationSec: track.youtubeDurationSec,
    }
    const next: Track = {
      ...track,
      id: alt.id,
      url: alt.url || watchUrl(alt.id),
      thumbnail: thumbnail(alt.id),
      durationSec: alt.durationSec ?? track.durationSec,
      youtubeTitle: alt.title,
      youtubeChannel: alt.channel,
      youtubeDurationSec: alt.durationSec,
      officialChannel: false,
      alternative: previous,
      reviewed: !track.reviewed,
      unavailable: false,
    }
    tracksRef.current = [...tracksRef.current.filter((item) => item.id !== id), next]
    setTracks(tracksRef.current)
    void removeTrackRow(id)
    void saveTrack(next)
    const nextPlaylists = playlistsRef.current.map((playlist) =>
      playlist.trackIds.includes(id)
        ? { ...playlist, trackIds: playlist.trackIds.map((trackId) => (trackId === id ? next.id : trackId)), updatedAt: Date.now() }
        : playlist,
    )
    playlistsRef.current = nextPlaylists
    setPlaylists(nextPlaylists)
    for (const playlist of nextPlaylists) {
      if (playlist.trackIds.includes(next.id)) void savePlaylist(playlist)
    }
    engine.replaceId(id, next.id)
    pushToast(next.reviewed ? 'Vídeo trocado. Toque de novo para desfazer.' : 'Voltei ao vídeo anterior.')
  }

  const api: LibraryValue = {
    ready,
    persisted,
    tracks,
    playlists,
    settings,
    launch,
    clearLaunch: () => setLaunch({ colar: false, favoritas: false, capture: '' }),
    setTheme: (theme) => writeSettings({ ...settingsRef.current, theme }),
    setApiKey: (apiKey) => writeSettings({ ...settingsRef.current, apiKey }),
    setStreamBase: (streamBase) => writeSettings({ ...settingsRef.current, streamBase }),
    setQuality: (quality) => writeSettings({ ...settingsRef.current, quality }),
    setSaveData: (saveData) => writeSettings({ ...settingsRef.current, saveData }),
    importText: async (text, mode = 'merge') => {
      if (mode === 'replace') {
        await clearLibrary()
        tracksRef.current = []
        playlistsRef.current = []
        setTracks([])
        setPlaylists([])
      }
      const result = await importRaw(text)
      await Promise.all([
        ...tracksRef.current.map((track) => saveTrack(track)),
        ...playlistsRef.current.map((playlist) => savePlaylist(playlist)),
      ])
      return result
    },
    downloadLibrary: async () => {
      const json = toJson(tracksRef.current, playlistsRef.current)
      const how = await shareOrDownload(libraryFilename(), json)
      pushToast(how === 'shared' ? 'Biblioteca pronta para enviar.' : 'Arquivo da biblioteca baixado.')
    },
    addSavedTrack: ({ id, title, artist }) => {
      if (tracksRef.current.some((track) => track.id === id)) return false
      putTrack(makeTrack(id, { title, artist, needsMeta: false }))
      return true
    },
    updateTrack: (id, patch) => patchTrack(id, patch),
    removeTrack: (id) => {
      tracksRef.current = tracksRef.current.filter((track) => track.id !== id)
      setTracks(tracksRef.current)
      void removeTrackRow(id)
      const nextPlaylists = playlistsRef.current.map((playlist) => ({
        ...playlist,
        trackIds: playlist.trackIds.filter((trackId) => trackId !== id),
      }))
      playlistsRef.current = nextPlaylists
      setPlaylists(nextPlaylists)
      for (const playlist of nextPlaylists) void savePlaylist(playlist)
      const queue = engine.snap.queue.slice()
      for (let index = queue.length - 1; index >= 0; index--) {
        if (queue[index] === id) engine.removeAt(index)
      }
    },
    removeSamples: () => {
      const ids = new Set(tracksRef.current.filter((track) => track.sample).map((track) => track.id))
      for (const id of ids) {
        void removeTrackRow(id)
      }
      tracksRef.current = tracksRef.current.filter((track) => !track.sample)
      setTracks(tracksRef.current)
      const next = playlistsRef.current.flatMap((playlist) => {
        const trackIds = playlist.trackIds.filter((id) => !ids.has(id))
        if (playlist.sample && trackIds.length === 0) {
          void removePlaylistRow(playlist.id)
          return []
        }
        const updated = { ...playlist, trackIds, sample: false, updatedAt: Date.now() }
        void savePlaylist(updated)
        return [updated]
      })
      playlistsRef.current = next
      setPlaylists(next)
    },
    toggleFavorite: (id) => {
      const current = tracksRef.current.find((track) => track.id === id)
      if (!current) return
      const favorite = !current.favorite
      putTrack({ ...current, favorite })
      const existing = playlistsRef.current.find((playlist) => playlist.id === 'playlist-favoritas')
      const trackIds = favorite
        ? [...(existing?.trackIds ?? []).filter((item) => item !== id), id]
        : (existing?.trackIds ?? []).filter((item) => item !== id)
      putPlaylist({
        id: 'playlist-favoritas',
        name: 'Favoritas',
        trackIds,
        createdAt: existing?.createdAt ?? Date.now(),
        updatedAt: Date.now(),
        sample: false,
      })
    },
    swapAlternative: (id) => swapAlternative(id),
    createPlaylist: (name) => {
      const trimmed = name.trim()
      if (!trimmed) return null
      const playlist: Playlist = {
        id: crypto.randomUUID(),
        name: trimmed,
        trackIds: [],
        createdAt: Date.now(),
        updatedAt: Date.now(),
        sample: false,
      }
      putPlaylist(playlist)
      return playlist.id
    },
    renamePlaylist: (id, name) => {
      const current = playlistsRef.current.find((playlist) => playlist.id === id)
      if (!current || !name.trim()) return
      putPlaylist({ ...current, name: name.trim(), updatedAt: Date.now(), sample: false })
    },
    deletePlaylist: (id) => {
      playlistsRef.current = playlistsRef.current.filter((playlist) => playlist.id !== id)
      setPlaylists(playlistsRef.current)
      void removePlaylistRow(id)
    },
    addToPlaylist: (playlistId, trackId) => {
      const current = playlistsRef.current.find((playlist) => playlist.id === playlistId)
      if (!current) return
      if (current.trackIds.includes(trackId)) {
        pushToast('Essa faixa já está na playlist.')
        return
      }
      putPlaylist({ ...current, trackIds: [...current.trackIds, trackId], updatedAt: Date.now(), sample: false })
      pushToast(`Adicionada a ${current.name}.`)
    },
    removeFromPlaylist: (playlistId, trackId) => {
      const current = playlistsRef.current.find((playlist) => playlist.id === playlistId)
      if (!current) return
      putPlaylist({
        ...current,
        trackIds: current.trackIds.filter((id) => id !== trackId),
        updatedAt: Date.now(),
      })
    },
    verifyAll: async (onProgress) => {
      const list = tracksRef.current.slice()
      let bad = 0
      for (let i = 0; i < list.length; i++) {
        const track = list[i]!
        const meta = await fetchOEmbed(track.id)
        if (!meta.ok && meta.unavailable) {
          bad += 1
          patchTrack(track.id, { unavailable: true })
        } else if (meta.ok) {
          patchTrack(track.id, {
            unavailable: false,
            needsMeta: false,
            title: track.needsMeta || track.title === 'Sem título' ? meta.title : track.title,
            artist: track.needsMeta || track.artist === 'Artista desconhecido' ? meta.artist : track.artist,
            thumbnail: meta.thumbnail,
          })
        }
        onProgress(i + 1, list.length)
      }
      return bad
    },
    exportJson: () => downloadText('vitrola.json', toJson(tracksRef.current, playlistsRef.current), 'application/json'),
    exportCsv: () => downloadText('vitrola.csv', toCsv(tracksRef.current), 'text/csv'),
    exportUrls: () => downloadText('vitrola-links.txt', toUrlList(tracksRef.current), 'text/plain'),
    resetAll: async () => {
      await clearLibrary()
      tracksRef.current = []
      playlistsRef.current = []
      setTracks([])
      setPlaylists([])
      engine.playIds([], 0)
    },
  }

  return <LibraryContext.Provider value={api}>{children}</LibraryContext.Provider>
}

export function useLibrary(): LibraryValue {
  const value = useContext(LibraryContext)
  if (!value) throw new Error('A discoteca não está disponível.')
  return value
}

export function summary(result: ImportResult): string {
  if (result.message && result.added === 0 && result.duplicate === 0) return result.message
  const parts = []
  if (result.added) parts.push(`${result.added} ${result.added === 1 ? 'faixa nova' : 'faixas novas'}`)
  if (result.duplicate) parts.push(`${result.duplicate} já ${result.duplicate === 1 ? 'estava' : 'estavam'} na discoteca`)
  if (result.unavailable) parts.push(`${result.unavailable} ${result.unavailable === 1 ? 'link morto' : 'links mortos'}`)
  if (result.pending) parts.push(`${result.pending} sem nome por falta de rede`)
  if (result.playlistName) parts.push(`lista “${result.playlistName}”`)
  return parts.length ? parts.join(' · ') : 'Nada novo para importar.'
}

function emptyResult(): ImportResult {
  return { added: 0, duplicate: 0, unavailable: 0, pending: 0 }
}

function looseToInput(track: LooseTrack) {
  return {
    id: track.id,
    title: track.title,
    artist: track.artist,
    album: track.album,
    genre: track.genre,
    tags: track.tags,
    favorite: track.favorite,
    thumbnail: track.thumbnail,
  }
}

function makeTrack(
  id: string,
  extra: Partial<Track> & { title?: string; artist?: string },
): Track {
  return {
    id,
    url: watchUrl(id),
    title: extra.title?.trim() || 'Sem título',
    artist: extra.artist?.trim() || 'Artista desconhecido',
    album: extra.album?.trim() || '',
    genre: extra.genre?.trim() || '',
    tags: extra.tags ?? [],
    thumbnail: normalizeThumbnail(id, extra.thumbnail),
    durationSec: extra.durationSec ?? null,
    favorite: Boolean(extra.favorite),
    playCount: 0,
    lastPlayedAt: null,
    addedAt: Date.now(),
    unavailable: Boolean(extra.unavailable),
    needsMeta: extra.needsMeta ?? !extra.title,
    sample: false,
    confidence: extra.confidence ?? 'alta',
    alternative: extra.alternative ?? null,
    youtubeTitle: extra.youtubeTitle ?? '',
    youtubeChannel: extra.youtubeChannel ?? '',
    youtubeDurationSec: extra.youtubeDurationSec ?? null,
    officialChannel: extra.officialChannel ?? false,
    spotifyUrl: extra.spotifyUrl ?? '',
    reviewed: extra.reviewed ?? true,
  }
}
