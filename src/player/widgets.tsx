import { useEffect, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from 'react'
import { accentFromId, accentFromImage, inkFor } from '../lib/color'
import { formatTime } from '../lib/time'
import { useLibrary } from '../state'
import { radioQueue } from '../lib/radio'
import { relatedArtists } from '../lib/deezer'
import { LyricsPanel } from './lyrics-panel'
import { needsReview, qualityName, type Track } from '../types'
import { Icon } from '../ui/icons'
import { useNav } from '../ui/nav'
import { pushToast } from '../ui/bus'
import { engine, PLAYBACK_SPEEDS } from './engine'
import { usePlayerField } from './use-player'

export function bindArt(node: HTMLElement | null) {
  if (node) node.dataset.cover = '1'
}

export function Stage() {
  const host = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const slot = document.createElement('div')
    slot.className = 'yt-slot'
    host.current?.appendChild(slot)
    engine.attach(slot)
    return () => slot.remove()
  }, [])
  return (
    <>
      <div ref={host} className="player-host" data-player-host />
      <VideoFrame />
    </>
  )
}

function VideoFrame() {
  const open = usePlayerField('videoOpen')
  useEffect(() => {
    const video = document.querySelector('.vitrola-video') as HTMLVideoElement | null
    if (!video) return
    const place = () => {
      const art = document.querySelector('.art-window')
      if (!open || !art) {
        video.classList.remove('is-placed')
        return
      }
      const rect = art.getBoundingClientRect()
      video.classList.add('is-placed')
      video.style.left = `${rect.left}px`
      video.style.top = `${rect.top}px`
      video.style.width = `${rect.width}px`
      video.style.height = `${rect.height}px`
    }
    place()
    window.addEventListener('resize', place)
    return () => window.removeEventListener('resize', place)
  }, [open])
  return null
}

export function MiniPlayer() {
  const trackId = usePlayerField('trackId')
  const status = usePlayerField('status')
  const position = usePlayerField('position')
  const duration = usePlayerField('duration')
  const directMiss = usePlayerField('directMiss')
  const { tracks, toggleFavorite } = useLibrary()
  const nav = useNav()
  const track = tracks.find((item) => item.id === trackId)
  const drag = useRef({ x: 0, y: 0, armed: false })
  const { accent, ink } = useCoverAccent(track)
  if (!track) return null
  const playing = status === 'playing' || status === 'loading'

  function onPointerDown(event: ReactPointerEvent<HTMLElement>) {
    if ((event.target as HTMLElement).closest('button')) return
    drag.current = { x: event.clientX, y: event.clientY, armed: true }
  }
  function onPointerUp(event: ReactPointerEvent<HTMLElement>) {
    if (!drag.current.armed) return
    const dx = event.clientX - drag.current.x
    const dy = event.clientY - drag.current.y
    drag.current.armed = false
    const inner = event.currentTarget.querySelector('.mini-inner') as HTMLElement | null
    if (inner) inner.style.transform = ''
    if (dy < -56 && Math.abs(dy) > Math.abs(dx)) {
      nav.openNow()
      return
    }
    if (dx <= -72) {
      engine.next()
      vibrate()
      return
    }
    if (dx >= 72) {
      engine.prev()
      vibrate()
      return
    }
    if (Math.abs(dx) < 12 && Math.abs(dy) < 12) nav.openNow()
  }
  function onPointerMove(event: ReactPointerEvent<HTMLElement>) {
    if (!drag.current.armed) return
    const dx = event.clientX - drag.current.x
    const dy = event.clientY - drag.current.y
    if (Math.abs(dx) < 8 || Math.abs(dx) < Math.abs(dy)) return
    const inner = event.currentTarget.querySelector('.mini-inner') as HTMLElement | null
    if (inner) inner.style.transform = `translateX(${Math.max(-96, Math.min(96, dx))}px)`
  }

  return (
    <section className="mini" style={accentStyle(accent, ink)} data-mini onPointerDown={onPointerDown} onPointerUp={onPointerUp} onPointerMove={onPointerMove} onPointerCancel={() => (drag.current.armed = false)}>
      {directMiss && (
        <p className="direct-note mini-note">
          Áudio direto indisponível.
          <button type="button" onClick={() => engine.useYouTubePlayer()}>Usar YouTube</button>
          <button type="button" aria-label="Dispensar aviso" onClick={() => engine.dismissDirect()}>×</button>
        </p>
      )}
      <div className="mini-inner">
        <button type="button" className="mini-open" onClick={() => nav.openNow()} aria-label={`Abrir ${track.title}`}>
          <img src={track.thumbnail} alt="" crossOrigin="anonymous" />
          <span>
            <strong>{track.title}</strong>
            <em>{track.artist}</em>
          </span>
        </button>
        <button type="button" className={`icon-btn ${track.favorite ? 'is-hot' : ''}`} aria-label={track.favorite ? 'Tirar das favoritas' : 'Favoritar'} onClick={() => toggleFavorite(track.id)}>
          <Icon name={track.favorite ? 'heartFill' : 'heart'} />
        </button>
        <button type="button" className="play-btn" aria-label={status === 'loading' ? 'Carregando' : playing ? 'Pausar' : 'Tocar'} onClick={() => engine.toggle()}>
          {status === 'loading' ? <span className="load-dot" /> : <Icon name={playing ? 'pause' : 'play'} />}
        </button>
      </div>
      <Seek compact value={position} max={duration || track.durationSec || 0} buffered={0} onChange={(value) => engine.seek(value)} />
    </section>
  )
}

export function NowPlaying() {
  const trackId = usePlayerField('trackId')
  const status = usePlayerField('status')
  const position = usePlayerField('position')
  const duration = usePlayerField('duration')
  const buffered = usePlayerField('buffered')
  const shuffle = usePlayerField('shuffle')
  const repeat = usePlayerField('repeat')
  const speed = usePlayerField('speed')
  const mode = usePlayerField('mode')
  const videoOpen = usePlayerField('videoOpen')
  const directMiss = usePlayerField('directMiss')
  const sleepUntil = usePlayerField('sleepUntil')
  const sleepEnd = usePlayerField('sleepEndOfTrack')
  const { tracks, playlists, toggleFavorite, settings } = useLibrary()
  const nav = useNav()
  const wide = useWide()
  const track = tracks.find((item) => item.id === trackId)
  const open = wide || nav.nowOpen
  const drag = useRef(0)
  const { accent, ink } = useCoverAccent(track)
  const playing = status === 'playing' || status === 'loading'
  const [lyrics, setLyrics] = useState(false)
  const [more, setMore] = useState(false)
  const radioOf = usePlayerField('radioOf')
  const radioGen = useRef(0)

  if (!open && !wide) {
    return <div className="now is-shut" ref={bindArt} />
  }
  const total = duration || track?.durationSec || 0

  function onDragStart(event: ReactPointerEvent<HTMLElement>) {
    if (wide || !(event.target as HTMLElement).closest('[data-drag-sheet]')) return
    drag.current = event.clientY
    event.currentTarget.setPointerCapture(event.pointerId)
  }
  function onDrag(event: ReactPointerEvent<HTMLElement>) {
    if (!drag.current || wide) return
    const dy = Math.max(0, event.clientY - drag.current)
    event.currentTarget.style.transform = `translateY(${dy}px)`
  }
  function onDragEnd(event: ReactPointerEvent<HTMLElement>) {
    if (!drag.current || wide) return
    const dy = event.clientY - drag.current
    drag.current = 0
    event.currentTarget.style.transform = ''
    if (dy > 90) nav.closeTop()
  }

  return (
    <section
      className={`now ${nav.nowOpen || wide ? 'is-open' : ''} ${videoOpen ? 'is-video' : ''} ${lyrics ? 'is-lyrics' : ''}`}
      style={accentStyle(accent, ink)}
      data-now
      onPointerDown={onDragStart}
      onPointerMove={onDrag}
      onPointerUp={onDragEnd}
    >
      <div className="now-glow" style={{ backgroundImage: track ? `url(${track.thumbnail})` : undefined }} />
      <header className="now-bar">
        <button type="button" className="icon-btn now-close" data-drag-sheet aria-label="Fechar tocador" onClick={() => nav.closeTop()}>
          <Icon name="back" />
        </button>
        <p data-drag-sheet>Tocando agora</p>
        <button type="button" className="icon-btn" aria-label="Fila" onClick={() => nav.openQueue()}>
          <Icon name="queue" />
        </button>
      </header>
      <div className={track ? `art-window ${videoOpen ? 'show-video' : ''}` : 'art-anchor'} ref={bindArt} data-drag-sheet>
        {track && !videoOpen && (
          <img className="cover" src={track.thumbnail} alt="" crossOrigin="anonymous" onError={(event) => (event.currentTarget.hidden = true)} />
        )}
      </div>
      {track ? (
        <>
          <div className="now-meta">
            <h2>{track.title}</h2>
            <p>{track.artist}</p>
          </div>
          <Seek value={position} max={total} buffered={buffered} onChange={(value) => engine.seek(value)} />
          <div className="times">
            <span>{formatTime(position)}</span>
            <span>{status === 'loading' ? 'carregando…' : formatTime(total)}</span>
          </div>
          <div className="transport">
            <button type="button" className={`icon-btn ${shuffle ? 'is-on' : ''}`} aria-label={shuffle ? 'Desligar aleatório' : 'Aleatório'} aria-pressed={shuffle} onClick={() => engine.setShuffle(!shuffle)}>
              <Icon name="shuffle" />
            </button>
            <button type="button" className="icon-btn xl" aria-label="Anterior" onClick={() => engine.prev()}>
              <Icon name="prev" />
            </button>
            <button type="button" className="play-btn xl" aria-label={status === 'loading' ? 'Carregando' : playing ? 'Pausar' : 'Tocar'} onClick={() => engine.toggle()}>
              {status === 'loading' ? <span className="load-dot" /> : <Icon name={playing ? 'pause' : 'play'} />}
            </button>
            <button type="button" className="icon-btn xl" aria-label="Próxima" onClick={() => engine.next()}>
              <Icon name="next" />
            </button>
            <button type="button" className={`icon-btn xl repeat-btn ${repeat !== 'off' ? 'is-on' : ''}`} aria-label={repeat === 'one' ? 'Repetir uma faixa' : repeat === 'all' ? 'Repetir todas' : 'Repetir desligado'} aria-pressed={repeat !== 'off'} onClick={() => {
              engine.cycleRepeat()
              const next = engine.snap.repeat
              pushToast(next === 'one' ? 'Repetir: uma' : next === 'all' ? 'Repetir: todas' : 'Repetir: desligado')
            }}>
              <Icon name="repeat" />
              {repeat === 'one' && <span className="repeat-badge">1</span>}
            </button>
          </div>
          <div className="deck" role="group" aria-label="Ações da faixa">
            <div className="deck-row">
              <button type="button" className={track.favorite ? 'is-on' : ''} aria-pressed={track.favorite} onClick={() => toggleFavorite(track.id)}>
                <Icon name={track.favorite ? 'heartFill' : 'heart'} />
                <span>Favorita</span>
              </button>
              <button type="button" onClick={() => nav.openAdd(track.id)}>
                <Icon name="plus" />
                <span>Playlist</span>
              </button>
              <button type="button" className={sleepUntil || sleepEnd ? 'is-on' : ''} aria-pressed={Boolean(sleepUntil || sleepEnd)} onClick={() => nav.openSleep()}>
                <Icon name="clock" />
                <span>Timer</span>
              </button>
              <button type="button" onClick={() => cycleSpeed(speed)} aria-label={`Velocidade ${String(speed).replace('.', ',')}×`}>
                <b className="deck-rate">{String(speed).replace('.', ',')}×</b>
                <span>Velocidade</span>
              </button>
            </div>
            <div className="deck-row deck-row-3">
              <button type="button" className={lyrics ? 'is-on' : ''} aria-pressed={lyrics} onClick={() => setLyrics((open) => !open)}>
                <Icon name="music" />
                <span>Letra</span>
              </button>
              <button
                type="button"
                className={radioOf ? 'is-on' : ''}
                data-action="radio"
                title="Tocar músicas parecidas deste artista"
                aria-label="Rádio do artista. Tocar parecidas"
                onClick={() => {
                  const neighbors = playlists.flatMap((playlist) => playlist.trackIds.includes(track.id) ? playlist.trackIds : [])
                  const local = radioQueue(tracks, track.id, [], neighbors)
                  engine.startRadio(local.ids, local.artist)
                  const word = local.ids.length === 1 ? 'música' : 'músicas'
                  pushToast(`Rádio de ${local.artist}: ${local.ids.length} ${word} na fila`, { label: 'Ver fila', run: () => nav.openFila() })
                  const gen = ++radioGen.current
                  const id = track.id
                  void relatedArtists(local.artist).then((names) => {
                    if (gen !== radioGen.current || !names.length) return
                    const next = radioQueue(tracks, id, names, neighbors)
                    const same = next.ids.length === local.ids.length && next.ids.every((item, i) => item === local.ids[i])
                    if (!same) engine.startRadio(next.ids, next.artist)
                  })
                }}
              >
                <Icon name="radio" />
                <span>Rádio</span>
              </button>
              <button type="button" className={more ? 'is-on' : ''} aria-expanded={more} onClick={() => setMore((value) => !value)}>
                <Icon name="more" />
                <span>Mais</span>
              </button>
            </div>
          </div>
          {more && (
            <div className="deck-more">
              <button type="button" onClick={() => {
                if (!videoOpen && settings.saveData) {
                  pushToast('Economia de dados está ligada. O vídeo fica oculto.')
                  return
                }
                const next = !videoOpen
                engine.setVideoOpen(next)
                pushToast(next ? 'Vídeo: mostrando' : 'Vídeo: oculto')
              }}>{videoOpen ? 'Ocultar vídeo' : 'Mostrar vídeo'}</button>
              <button type="button" onClick={() => engine.openOnYouTube()}>Abrir no YouTube</button>
            </div>
          )}
          <button type="button" className="mode-chip" onClick={() => nav.openSettings()}>
            {mode === 'embed' ? 'YouTube escolhe o áudio' : mode === 'video' ? 'Vídeo da instância' : 'Áudio direto'}
            {` · ${qualityName(settings)}`}
            {sleepUntil ? ` · ${formatTime(Math.max(0, (sleepUntil - Date.now()) / 1000))}` : ''}
            {sleepEnd ? ' · fim da faixa' : ''}
          </button>
          {directMiss && (
            <p className="direct-note">
              Áudio direto indisponível.
              <button type="button" onClick={() => engine.useYouTubePlayer()}>Usar YouTube</button>
              <button type="button" aria-label="Dispensar aviso" onClick={() => engine.dismissDirect()}>×</button>
            </p>
          )}
          {lyrics && (
            <div className="lyrics-slot">
              <LyricsPanel title={track.title} artist={track.artist} duration={Math.round(total)} onClose={() => setLyrics(false)} />
            </div>
          )}
        </>
      ) : (
        <IdleDeck />
      )}
    </section>
  )
}

function IdleDeck() {
  const { tracks, playlists } = useLibrary()
  const nav = useNav()
  const review = tracks.filter(needsReview).slice(0, 3)
  const picks = tracks.slice(0, 8)
  const ordered = [...playlists].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'))
  return (
    <div className="idle">
      <div className="idle-mosaic" aria-hidden="true">
        {picks.slice(0, 4).map((track, index) => (
          <img key={`${track.id}-${index}`} src={track.thumbnail} alt="" crossOrigin="anonymous" />
        ))}
      </div>
      <h2>Pronto para tocar</h2>
      <p>Abra uma playlist ou uma faixa. Para a tela apagada, use Tocar no YouTube.</p>
      <div className="idle-actions">
        {ordered.slice(0, 2).map((playlist) => (
          <button key={playlist.id} type="button" className="btn-ghost" onClick={() => nav.openPlaylist(playlist.id)}>{playlist.name}</button>
        ))}
      </div>
      {review.length > 0 && (
        <div className="idle-list">
          {review.map((track) => (
            <button key={track.id} type="button" onClick={() => engine.playIds([track.id], 0)}>
              <img src={track.thumbnail} alt="" crossOrigin="anonymous" />
              <span><strong>{track.title}</strong><em>{track.artist}</em></span>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

export function QueueSheet() {
  const queue = usePlayerField('queue')
  const index = usePlayerField('index')
  const { tracks } = useLibrary()
  const [drag, setDrag] = useState<{ from: number; over: number } | null>(null)
  const items = queue.map((id, position) => ({ id, position, track: tracks.find((item) => item.id === id) }))
  return (
    <div className="queue-list" data-queue>
      {items.length === 0 && <p className="muted">A fila está vazia.</p>}
      {items.map((item) => (
        <div key={`${item.id}-${item.position}`} className={`q-item ${item.position === index ? 'is-on' : ''} ${drag?.over === item.position ? 'is-over' : ''}`}>
          <button type="button" className="q-play" onClick={() => engine.playAt(item.position)}>
            <strong>{item.track?.title ?? 'Faixa removida'}</strong>
            <em>{item.track?.artist ?? ''}</em>
          </button>
          <button
            type="button"
            className="icon-btn grip"
            aria-label="Arrastar para reordenar"
            onPointerDown={(event) => startQueueDrag(event, item.position, items.length, setDrag)}
          >
            <Icon name="grip" />
          </button>
          <button type="button" className="icon-btn" aria-label="Tirar da fila" onClick={() => engine.removeAt(item.position)}>
            <Icon name="close" />
          </button>
        </div>
      ))}
    </div>
  )
}

export function Seek({
  value,
  max,
  buffered,
  onChange,
  compact = false,
}: {
  value: number
  max: number
  buffered: number
  onChange: (value: number) => void
  compact?: boolean
}) {
  const ref = useRef<HTMLDivElement>(null)
  function seekAt(clientX: number) {
    const rect = ref.current?.getBoundingClientRect()
    if (!rect || max <= 0) return
    const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width))
    onChange(ratio * max)
  }
  const played = max > 0 ? Math.min(100, (value / max) * 100) : 0
  const loaded = max > 0 ? Math.min(100, (buffered / max) * 100) : 0
  return (
    <div
      ref={ref}
      className={`seek ${compact ? 'is-compact' : ''}`}
      role="slider"
      aria-valuemin={0}
      aria-valuemax={Math.round(max)}
      aria-valuenow={Math.round(value)}
      aria-label="Posição da faixa"
      tabIndex={0}
      onPointerDown={(event) => {
        event.currentTarget.setPointerCapture(event.pointerId)
        seekAt(event.clientX)
      }}
      onPointerMove={(event) => {
        if (event.currentTarget.hasPointerCapture(event.pointerId)) seekAt(event.clientX)
      }}
      onKeyDown={(event) => {
        if (event.key === 'ArrowRight') onChange(Math.min(max, value + 5))
        if (event.key === 'ArrowLeft') onChange(Math.max(0, value - 5))
      }}
    >
      <span className="seek-loaded" style={{ width: `${loaded}%` }} />
      <span className="seek-played" style={{ width: `${played}%` }} />
    </div>
  )
}

function cycleSpeed(current: number) {
  const index = PLAYBACK_SPEEDS.indexOf(current as (typeof PLAYBACK_SPEEDS)[number])
  const next = PLAYBACK_SPEEDS[(index + 1) % PLAYBACK_SPEEDS.length] ?? 1
  engine.setSpeed(next)
}

function useCoverAccent(track: Track | undefined) {
  const fallback = track ? accentFromId(track.id) : '#ff4d3c'
  const [accent, setAccent] = useState(fallback)
  useEffect(() => {
    if (!track) return
    let gone = false
    const base = accentFromId(track.id)
    setAccent(base)
    void accentFromImage(track.thumbnail).then((color) => {
      if (!gone && color) setAccent(color)
    })
    return () => {
      gone = true
    }
  }, [track?.id, track?.thumbnail])
  return { accent, ink: inkFor(accent) }
}

function accentStyle(accent: string, ink: string): CSSProperties {
  return { '--accent': accent, '--accent-ink': ink } as CSSProperties
}

function useWide() {
  const [wide, setWide] = useState(() => window.matchMedia('(min-width: 1000px)').matches)
  useEffect(() => {
    const media = window.matchMedia('(min-width: 1000px)')
    const onChange = () => setWide(media.matches)
    media.addEventListener('change', onChange)
    return () => media.removeEventListener('change', onChange)
  }, [])
  return wide
}

function vibrate() {
  navigator.vibrate?.(12)
}

function startQueueDrag(
  event: ReactPointerEvent<HTMLButtonElement>,
  from: number,
  length: number,
  setDrag: (value: { from: number; over: number } | null) => void,
) {
  event.preventDefault()
  const origin = event.clientY
  const row = event.currentTarget.closest('.q-item') as HTMLElement | null
  const height = row?.getBoundingClientRect().height || 64
  let over = from
  setDrag({ from, over })
  function move(ev: PointerEvent) {
    const shift = Math.round((ev.clientY - origin) / height)
    over = Math.max(0, Math.min(length - 1, from + shift))
    setDrag({ from, over })
  }
  function up() {
    window.removeEventListener('pointermove', move)
    window.removeEventListener('pointerup', up)
    setDrag(null)
    if (over !== from) engine.move(from, over)
  }
  window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
}
