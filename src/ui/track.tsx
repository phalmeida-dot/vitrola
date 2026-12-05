import { useRef, useSyncExternalStore } from 'react'
import { downloadOne, offlineSnapshot, subscribeOffline } from '../lib/offline'
import { engine } from '../player/engine'
import { usePlayerField } from '../player/use-player'
import { useLibrary } from '../state'
import { needsReview, type Track } from '../types'
import { Icon } from './icons'
import { useNav } from './nav'

export function TrackRow({
  track,
  onPlay,
  index,
}: {
  track: Track
  onPlay?: () => void
  index?: number
}) {
  const current = usePlayerField('trackId')
  const status = usePlayerField('status')
  const nav = useNav()
  const active = current === track.id
  const saved = useSyncExternalStore(subscribeOffline, () => offlineSnapshot().ids.has(track.id), () => false)
  const hold = useRef(0)
  return (
    <article className={`track ${active ? 'is-on' : ''} ${track.unavailable ? 'is-dead' : ''}`} data-track-id={track.id}>
      <button
        type="button"
        className="track-main"
        onPointerDown={() => {
          hold.current = window.setTimeout(() => nav.openTrack(track.id), 480)
        }}
        onPointerUp={() => window.clearTimeout(hold.current)}
        onPointerLeave={() => window.clearTimeout(hold.current)}
        onClick={() => {
          if (current === track.id && status !== 'idle') {
            nav.openNow()
            return
          }
          if (onPlay) onPlay()
          else engine.playIds([track.id], 0)
        }}
        aria-label={`Tocar ${track.title}, ${track.artist}`}
      >
        {index != null && <span className="track-index">{index}</span>}
        <span className="track-art">
          <img src={track.thumbnail} alt="" crossOrigin="anonymous" onError={(event) => (event.currentTarget.hidden = true)} />
          {active && <Bars playing={status === 'playing'} />}
        </span>
        <span className="track-copy">
          <span className="track-title">{track.title}</span>
          <span className="track-sub">
            {track.artist}
            {track.album ? ` · ${track.album}` : ''}
            {track.unavailable ? ' · indisponível' : ''}
            {saved ? ' · no aparelho' : ''}
          </span>
        </span>
      </button>
      <ReviewChip track={track} />
      {saved ? (
        <span className="saved-mark" title="Áudio guardado neste aparelho"><Icon name="check" /></span>
      ) : (
        <button type="button" className="icon-btn" aria-label={`Baixar ${track.title} neste aparelho`} onClick={() => void downloadOne(track.id, undefined, { title: track.title, artist: track.artist, duration: track.durationSec }).then((result) => {
          if (!result.ok) window.dispatchEvent(new CustomEvent('vitrola-toast', { detail: result.reason }))
        })}>
          <Icon name="download" />
        </button>
      )}
      <button type="button" className="icon-btn" aria-label={`Opções de ${track.title}`} onClick={() => nav.openTrack(track.id)}>
        <Icon name="more" />
      </button>
    </article>
  )
}

function ReviewChip({ track }: { track: Track }) {
  const { swapAlternative } = useLibrary()
  if (!track.alternative) return null
  if (needsReview(track)) {
    const label = track.confidence === 'baixa' ? 'Baixa' : 'Média'
    return (
      <button
        type="button"
        className={`flag flag-${track.confidence}`}
        onClick={() => swapAlternative(track.id)}
        aria-label={`Confiança ${label.toLowerCase()}. Toque para usar a alternativa: ${track.alternative.title}`}
      >
        <span className="flag-dot" />
        {label}
      </button>
    )
  }
  if (track.reviewed) {
    return (
      <button type="button" className="flag flag-done" onClick={() => swapAlternative(track.id)} aria-label="Desfazer a troca de vídeo">
        Desfazer
      </button>
    )
  }
  return null
}

export function Bars({ playing }: { playing: boolean }) {
  return (
    <span className={`eq ${playing ? 'is-on' : ''}`} aria-hidden="true">
      <i /><i /><i />
    </span>
  )
}

export function orderedTracks(ids: string[], tracks: Track[]): Track[] {
  const map = new Map(tracks.map((track) => [track.id, track]))
  return ids.flatMap((id) => {
    const track = map.get(id)
    return track ? [track] : []
  })
}
