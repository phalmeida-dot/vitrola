import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react'

export type Tab = 'home' | 'search' | 'queue' | 'music' | 'playlists'
export type Panel =
  | { t: 'playlist'; id: string }
  | { t: 'collection'; by: 'artist' | 'album' | 'genre' | 'tag'; value: string }
  | { t: 'settings' }
export type Sheet =
  | { name: 'import' }
  | { name: 'track'; id: string }
  | { name: 'edit'; id: string }
  | { name: 'add'; id: string }
  | { name: 'sleep' }
  | { name: 'queue' }
  | { name: 'explain' }
  | { name: 'capture' }
  | { name: 'discover' }
  | { name: 'confirm'; title: string; body: string; ok: string; danger?: boolean; run: () => void }

type Layer = { k: 'panel'; panel: Panel } | { k: 'now' } | { k: 'sheet'; sheet: Sheet }

type MusicFocus = { review: boolean; favorite: boolean; plays: 'all' | 'top' | 'never'; playlistId: string }

type NavValue = {
  tab: Tab
  panel: Panel | null
  nowOpen: boolean
  sheet: Sheet | null
  musicFocus: MusicFocus
  goTab: (tab: Tab) => void
  openPlaylist: (id: string) => void
  openCollection: (by: 'artist' | 'album' | 'genre' | 'tag', value: string) => void
  openSettings: () => void
  openNow: () => void
  openImport: () => void
  openTrack: (id: string) => void
  openEdit: (id: string) => void
  openAdd: (id: string) => void
  openSleep: () => void
  openQueue: () => void
  openFila: () => void
  openExplain: () => void
  confirm: (opts: { title: string; body: string; ok: string; danger?: boolean; run: () => void }) => void
  showReview: () => void
  showFavorites: () => void
  showPlays: (plays: 'top' | 'never') => void
  showPlaylist: (playlistId: string) => void
  showAll: () => void
  openCapture: (seed?: string) => void
  openDiscover: () => void
  captureSeed: string
  closeTop: () => void
}

const NavContext = createContext<NavValue | null>(null)

export function NavProvider({ children }: { children: ReactNode }) {
  const [tab, setTab] = useState<Tab>('home')
  const [layers, setLayers] = useState<Layer[]>([])
  const [musicFocus, setMusicFocus] = useState<MusicFocus>({ review: false, favorite: false, plays: 'all', playlistId: '' })
  const [captureSeed, setCaptureSeed] = useState('')
  const layersRef = useRef(layers)
  const skipping = useRef(0)
  layersRef.current = layers

  useEffect(() => {
    if (history.state && typeof history.state === 'object' && 'vitrola' in history.state) {
      history.replaceState(null, '', location.pathname)
    }
    const onPop = () => {
      const count = skipping.current || 1
      skipping.current = 0
      setLayers((current) => current.slice(0, Math.max(0, current.length - count)))
    }
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])

  function push(layer: Layer) {
    setLayers((current) => [...current, layer])
    history.pushState({ vitrola: 1 }, '')
  }

  function goTab(next: Tab) {
    setTab(next)
    const panels = layersRef.current.filter((layer) => layer.k === 'panel').length
    if (!panels) return
    skipping.current = panels
    history.go(-panels)
  }

  const panel = [...layers].reverse().find((layer): layer is { k: 'panel'; panel: Panel } => layer.k === 'panel')?.panel ?? null
  const sheet = [...layers].reverse().find((layer): layer is { k: 'sheet'; sheet: Sheet } => layer.k === 'sheet')?.sheet ?? null

  const api: NavValue = {
    tab,
    panel,
    nowOpen: layers.some((layer) => layer.k === 'now'),
    sheet,
    musicFocus,
    goTab,
    openPlaylist: (id) => push({ k: 'panel', panel: { t: 'playlist', id } }),
    openCollection: (by, value) => push({ k: 'panel', panel: { t: 'collection', by, value } }),
    openSettings: () => push({ k: 'panel', panel: { t: 'settings' } }),
    openNow: () => {
      if (layersRef.current.some((layer) => layer.k === 'now')) return
      push({ k: 'now' })
    },
    openImport: () => push({ k: 'sheet', sheet: { name: 'import' } }),
    openTrack: (id) => push({ k: 'sheet', sheet: { name: 'track', id } }),
    openEdit: (id) => push({ k: 'sheet', sheet: { name: 'edit', id } }),
    openAdd: (id) => push({ k: 'sheet', sheet: { name: 'add', id } }),
    openSleep: () => push({ k: 'sheet', sheet: { name: 'sleep' } }),
    openQueue: () => push({ k: 'sheet', sheet: { name: 'queue' } }),
    openFila: () => {
      setTab('queue')
      const depth = layersRef.current.length
      if (!depth) return
      skipping.current = depth
      history.go(-depth)
    },
    openExplain: () => push({ k: 'sheet', sheet: { name: 'explain' } }),
    openCapture: (seed = '') => {
      setCaptureSeed(seed)
      push({ k: 'sheet', sheet: { name: 'capture' } })
    },
    openDiscover: () => push({ k: 'sheet', sheet: { name: 'discover' } }),
    captureSeed,
    confirm: (opts) => push({ k: 'sheet', sheet: { name: 'confirm', ...opts } }),
    showReview: () => {
      setMusicFocus({ review: true, favorite: false, plays: 'all', playlistId: '' })
      goTab('music')
    },
    showFavorites: () => {
      setMusicFocus({ review: false, favorite: true, plays: 'all', playlistId: '' })
      goTab('music')
    },
    showPlays: (plays) => {
      setMusicFocus({ review: false, favorite: false, plays, playlistId: '' })
      goTab('music')
    },
    showPlaylist: (playlistId) => {
      setMusicFocus({ review: false, favorite: false, plays: 'all', playlistId })
      goTab('music')
    },
    showAll: () => setMusicFocus({ review: false, favorite: false, plays: 'all', playlistId: '' }),
    closeTop: () => {
      if (!layersRef.current.length) return
      history.back()
    },
  }

  return <NavContext.Provider value={api}>{children}</NavContext.Provider>
}

export function useNav(): NavValue {
  const value = useContext(NavContext)
  if (!value) throw new Error('Navegação indisponível.')
  return value
}
