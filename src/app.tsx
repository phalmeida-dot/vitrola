import { useEffect, useRef, useState } from 'react'
import { loadOffline } from './lib/offline'
import { engine } from './player/engine'
import { usePlayerField } from './player/use-player'
import { MiniPlayer, NowPlaying, Stage } from './player/widgets'
import { CollectionView, Home, Music, PlaylistView, Playlists, QueuePage, Search, Settings, Sheets } from './screens'
import { LibraryProvider, useLibrary } from './state'
import { onToast, type ToastDetail } from './ui/bus'
import { Icon, Mark } from './ui/icons'
import { NavProvider, useNav, type Tab } from './ui/nav'

export function App() {
  return (
    <LibraryProvider>
      <NavProvider>
        <Shell />
      </NavProvider>
    </LibraryProvider>
  )
}

function Shell() {
  const { ready, launch, clearLaunch } = useLibrary()
  const nav = useNav()
  const launched = useRef(false)
  useEffect(() => {
    if (!ready) return
    document.getElementById('boot')?.remove()
    if (launched.current) return
    launched.current = true
    if (launch.favoritas) nav.showFavorites()
    if (launch.colar) nav.openImport()
    if (launch.capture) nav.openCapture(launch.capture)
    if (launch.colar || launch.favoritas) clearLaunch()
  }, [ready, launch, nav, clearLaunch])

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target
      if (target instanceof HTMLElement && target.closest('input, textarea, select, [contenteditable]')) return
      if (event.key === ' ') {
        event.preventDefault()
        engine.toggle()
      } else if (event.key === 'ArrowRight') {
        event.preventDefault()
        engine.seek(engine.snap.position + 10)
      } else if (event.key === 'ArrowLeft') {
        event.preventDefault()
        engine.seek(Math.max(0, engine.snap.position - 10))
      } else if (event.key === 'Escape') nav.closeTop()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [nav])

  useEffect(() => {
    engine.warmup()
    void loadOffline()
  }, [])

  if (!ready) return null
  const title = nav.panel?.t === 'settings' ? 'Ajustes' : nav.panel?.t === 'playlist' ? 'Playlist' : nav.panel?.t === 'collection' ? nav.panel.value : null

  return (
    <div className="app">
      <aside className="side">
        <div className="brand"><Mark /> <span>Vitrola</span></div>
        <SideButton tab="home" icon="home" label="Início" />
        <SideButton tab="search" icon="search" label="Buscar" />
        <SideButton tab="queue" icon="queue" label="Fila" />
        <SideButton tab="music" icon="music" label="Músicas" />
        <SideButton tab="playlists" icon="list" label="Playlists" />
        <button type="button" className="side-link" onClick={() => nav.openSettings()}><Icon name="settings" /> <span>Ajustes</span></button>
      </aside>
      <div className="maincol">
        <header className="topbar">
          {nav.panel ? (
            <button type="button" className="icon-btn" aria-label="Voltar" onClick={() => nav.closeTop()}><Icon name="back" /></button>
          ) : (
            <div className="brand phone-brand"><Mark /> <span>Vitrola</span></div>
          )}
          {title && <strong className="top-title">{title}</strong>}
          <button type="button" className="icon-btn phone-gear" aria-label="Ajustes" onClick={() => nav.openSettings()}><Icon name="settings" /></button>
        </header>
        <main className="main">
          <YoutubeBanner />
          {nav.panel?.t === 'settings' && <Settings />}
          {nav.panel?.t === 'playlist' && <PlaylistView id={nav.panel.id} />}
          {nav.panel?.t === 'collection' && <CollectionView by={nav.panel.by} value={nav.panel.value} />}
          {!nav.panel && nav.tab === 'home' && <Home />}
          {!nav.panel && nav.tab === 'search' && <Search />}
          {!nav.panel && nav.tab === 'queue' && <QueuePage />}
          {!nav.panel && nav.tab === 'music' && <Music />}
          {!nav.panel && nav.tab === 'playlists' && <Playlists />}
        </main>
      </div>
      <NowPlaying />
      <MiniPlayer />
      <nav className="tabbar" aria-label="Seções">
        <TabButton tab="home" icon="home" label="Início" />
        <TabButton tab="search" icon="search" label="Buscar" />
        <TabButton tab="queue" icon="queue" label="Fila" />
        <TabButton tab="music" icon="music" label="Músicas" />
        <TabButton tab="playlists" icon="list" label="Listas" />
      </nav>
      <Sheets />
      <YoutubeReturn />
      <Stage />
      <Toasts />
    </div>
  )
}

function SideButton({ tab, icon, label }: { tab: Tab; icon: 'home' | 'search' | 'queue' | 'music' | 'list'; label: string }) {
  const nav = useNav()
  return (
    <button type="button" className={`side-link ${nav.tab === tab && !nav.panel ? 'is-on' : ''}`} onClick={() => nav.goTab(tab)}>
      <Icon name={icon} /> <span>{label}</span>
    </button>
  )
}

function TabButton({ tab, icon, label }: { tab: Tab; icon: 'home' | 'search' | 'queue' | 'music' | 'list'; label: string }) {
  const nav = useNav()
  const on = nav.tab === tab && !nav.panel
  return (
    <button type="button" className={on ? 'is-on' : ''} aria-current={on ? 'page' : undefined} onClick={() => nav.goTab(tab)}>
      <Icon name={icon} />
      <span>{label}</span>
    </button>
  )
}

function YoutubeBanner() {
  const handoff = usePlayerField('handoff')
  const prompt = usePlayerField('handoffPrompt')
  if (!handoff?.active || prompt) return null
  return (
    <button type="button" className="handoff-banner" onClick={() => engine.showHandoffPrompt()}>
      Fila aberta no YouTube. Toque para ajustar onde parou.
    </button>
  )
}

function YoutubeReturn() {
  const prompt = usePlayerField('handoffPrompt')
  const handoff = usePlayerField('handoff')
  const trackId = usePlayerField('trackId')
  const { tracks } = useLibrary()
  if (!prompt || !handoff?.active) return null
  const track = tracks.find((item) => item.id === trackId)
  const remaining = Math.max(0, handoff.total - handoff.chunkEnd)
  return (
    <div className="sheet-root" data-handoff>
      <button type="button" className="sheet-backdrop" aria-label="Fechar" onClick={() => engine.dismissHandoff()} />
      <div className="sheet" role="dialog" aria-modal="true">
        <div className="sheet-grab" />
        <h2>Voltou do YouTube</h2>
        <p>A fila ficou neste ponto. O Vitrola não vê em qual faixa o YouTube parou, então ajuste se você avançou.</p>
        {track && <p className="lede">{track.title} · {track.artist}</p>}
        <div className="row-tools">
          <button type="button" className="btn-ghost" onClick={() => engine.nudgeQueue(-1)}>Anterior</button>
          <button type="button" className="btn-ghost" onClick={() => engine.nudgeQueue(1)}>Pulei esta</button>
        </div>
        <div className="row-tools">
          <button type="button" className="btn-primary" onClick={() => { engine.dismissHandoff(); engine.resume() }}>Continuar aqui</button>
          <button type="button" className="btn-youtube" onClick={() => engine.openOnYouTube()}>Abrir de novo</button>
          {remaining > 0 && <button type="button" className="btn-ghost" onClick={() => { engine.nudgeQueue(handoff.chunkEnd - handoff.index); engine.openOnYouTube() }}>Próxima leva</button>}
        </div>
      </div>
    </div>
  )
}

function toastItem(detail: ToastDetail): { text: string; action?: { label: string; run: () => void } } | null {
  if (typeof detail === 'string') return detail.trim() ? { text: detail } : null
  if (detail?.text?.trim()) return { text: detail.text, action: detail.action }
  return null
}

function Toasts() {
  const [current, setCurrent] = useState<{ text: string; action?: { label: string; run: () => void } } | null>(null)
  const queue = useRef<{ text: string; action?: { label: string; run: () => void } }[]>([])
  const showing = useRef(false)
  const timer = useRef(0)

  useEffect(() => {
    const show = (item: { text: string; action?: { label: string; run: () => void } }) => {
      showing.current = true
      setCurrent(item)
      window.clearTimeout(timer.current)
      timer.current = window.setTimeout(() => {
        const next = queue.current.shift()
        if (next) show(next)
        else {
          showing.current = false
          setCurrent(null)
        }
      }, 2500)
    }
    return onToast((detail) => {
      const item = toastItem(detail)
      if (!item) return
      if (showing.current) queue.current.push(item)
      else show(item)
    })
  }, [])

  if (!current) return null
  return (
    <div className="toasts" aria-live="polite">
      <p>
        <span>{current.text}</span>
        {current.action && (
          <button type="button" onClick={() => { current.action?.run(); setCurrent(null); showing.current = false; window.clearTimeout(timer.current) }}>
            {current.action.label}
          </button>
        )}
      </p>
    </div>
  )
}
