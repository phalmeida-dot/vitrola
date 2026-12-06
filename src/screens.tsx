import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties, type PointerEvent as ReactPointerEvent } from 'react'
import { parsePlaylistId, parseVideoId } from './lib/ids'
import { fetchOEmbed } from './lib/youtube'
import { relatedArtists } from './lib/deezer'
import { cancelDownload, deleteAllOffline, downloadMany, offlineSnapshot, storageLine, subscribeOffline } from './lib/offline'
import { readHeaderOpen, readPlaylistSort, sortPlaylist, writeHeaderOpen, writePlaylistSort, type PlaylistSort, type SortDir } from './lib/playlist-sort'
import { pushHistory, readHistory } from './lib/history'
import { engine } from './player/engine'
import { QueueSheet } from './player/widgets'
import { usePlayerField } from './player/use-player'
import { filterPlaylists, filterTracks, groupTracks, queryTokens, sortTracks, uniqueValues } from './lib/search'
import { topHomePlaylists } from './lib/plays'
import { playlistPaint } from './lib/palette'
import { sortPlaylists } from './lib/spotify'
import { formatTime, greeting } from './lib/time'
import { summary, useLibrary } from './state'
import { reviewIds, type GroupBy, type SortKey, type Track } from './types'
import { Icon } from './ui/icons'
import { useNav } from './ui/nav'
import { orderedTracks, TrackRow } from './ui/track'
import { VirtualRows } from './ui/virtual'
import { Cover } from './ui/cover'

const APP_URL = 'https://phalmeida-dot.github.io/vitrola/'

async function shareApp() {
  const text = 'Vitrola, a discoteca no seu aparelho. A rede só entra na hora de tocar.'
  try {
    if (navigator.share) {
      await navigator.share({ title: 'Vitrola', text, url: APP_URL })
      return
    }
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') return
  }
  window.open(`https://wa.me/?text=${encodeURIComponent(`${text} ${APP_URL}`)}`, '_blank', 'noopener,noreferrer')
}

export function Home() {
  const { tracks, playlists, downloadLibrary } = useLibrary()
  const nav = useNav()
  const review = reviewIds(tracks)
    .map((id) => tracks.find((track) => track.id === id))
    .filter((track): track is Track => Boolean(track))
    .sort((a, b) => Number(a.confidence !== 'baixa') - Number(b.confidence !== 'baixa') || a.title.localeCompare(b.title, 'pt-BR'))
  const featured = topHomePlaylists(playlists, tracks, 3)
  const favorites = tracks.filter((track) => track.favorite).slice(0, 12)
  const recent = [...tracks].filter((track) => track.lastPlayedAt).sort((a, b) => (b.lastPlayedAt ?? 0) - (a.lastPlayedAt ?? 0)).slice(0, 8)
  if (!tracks.length) {
    return (
      <div className="page welcome">
        <div className="welcome-top">
          <p className="kicker" data-greeting={greeting()} data-hour={new Date().getHours()}>{greeting()}</p>
          <button type="button" className="icon-btn" aria-label="Compartilhar o Vitrola" onClick={() => void shareApp()}><Icon name="share" /></button>
        </div>
        <h1>Sua discoteca</h1>
        <p className="lede">Este aparelho ainda não tem músicas. A biblioteca fica só aqui.</p>
        <button type="button" className="btn-primary btn-block" onClick={() => nav.openCapture()}>Adicionar música</button>
        <button type="button" className="btn-ghost btn-block" data-action="import" onClick={() => nav.openImport()}>Importar biblioteca</button>
      </div>
    )
  }
  const top = [...tracks].sort((a, b) => b.playCount - a.playCount).filter((track) => track.playCount > 0).slice(0, 8)
  const never = tracks.filter((track) => track.playCount === 0).length
  return (
    <div className="page">
      <div className="welcome-top">
        <p className="kicker" data-greeting={greeting()} data-hour={new Date().getHours()}>{greeting()}</p>
        <button type="button" className="icon-btn" aria-label="Compartilhar o Vitrola" onClick={() => void shareApp()}><Icon name="share" /></button>
      </div>
      <h1>Sua discoteca</h1>
      <p className="lede">
        {tracks.length} faixas no aparelho. A rede só entra na hora de tocar.
      </p>
      <div className="row-tools">
        <button type="button" className="btn-primary" onClick={() => nav.openCapture()}>Adicionar música</button>
        <button type="button" className="btn-ghost" data-action="import" onClick={() => nav.openImport()}>Importar</button>
        <button type="button" className="btn-ghost" data-action="export" onClick={() => void downloadLibrary()}>Baixar minha biblioteca</button>
      </div>
      <section>
        <div className="section-head">
          <h2>Playlists</h2>
          {playlists.length > 3 && (
            <button type="button" data-action="all-playlists" onClick={() => nav.goTab('playlists')}>
              Ver todas as playlists
            </button>
          )}
        </div>
        <div className="playlist-grid">
          {featured.map((playlist) => {
            const list = orderedTracks(playlist.trackIds, tracks)
            const pending = reviewIds(tracks, playlist.trackIds).length
            const paint = playlistPaint(playlist.name)
            return (
              <button key={playlist.id} type="button" className="playlist-card" style={paintStyle(paint)} onClick={() => nav.openPlaylist(playlist.id)}>
                <Mosaic tracks={list} />
                <span>
                  <strong>{playlist.name}</strong>
                  <em>{playlist.trackIds.length} faixas{pending ? ` · ${pending} para rever` : ''}</em>
                </span>
              </button>
            )
          })}
        </div>
        {playlists.length > 3 && (
          <button type="button" className="btn-ghost btn-block see-all-playlists" data-action="all-playlists" onClick={() => nav.goTab('playlists')}>
            Ver todas as playlists
          </button>
        )}
      </section>
      {review.length > 0 && (
        <section>
          <div className="section-head">
            <h2>Para rever</h2>
            <button type="button" onClick={() => nav.showReview()}>Ver as {review.length}</button>
          </div>
          <p className="hint">Confiança média ou baixa. Toque na etiqueta para usar a alternativa.</p>
          <div className="stack">
            {review.slice(0, 6).map((track) => <TrackRow key={track.id} track={track} />)}
          </div>
        </section>
      )}
      {recent.length > 0 && (
        <section>
          <h2>De novo</h2>
          <div className="h-row">
            {recent.map((track) => <CoverCard key={track.id} track={track} />)}
          </div>
        </section>
      )}
      {favorites.length > 0 && (
        <section>
          <div className="section-head">
            <h2>Favoritas</h2>
            <button type="button" onClick={() => nav.showFavorites()}>Todas</button>
          </div>
          <div className="stack">
            {favorites.slice(0, 5).map((track) => <TrackRow key={track.id} track={track} />)}
          </div>
        </section>
      )}
      <section>
        <div className="section-head">
          <h2>Mais tocadas</h2>
          <button type="button" onClick={() => nav.showPlays('top')}>{top.length ? 'Ver' : 'Nenhuma ainda'}</button>
        </div>
        {top.length > 0 && <div className="stack">{top.slice(0, 5).map((track) => <TrackRow key={track.id} track={track} />)}</div>}
      </section>
      <section>
        <div className="section-head">
          <h2>Nunca tocadas</h2>
          <button type="button" onClick={() => nav.showPlays('never')}>{never}</button>
        </div>
      </section>
      <button type="button" className="btn-ghost" onClick={() => nav.openDiscover()}>Descobrir</button>
      <p className="footnote">Cada aparelho tem a própria discoteca. O arquivo JSON leva as faixas, as playlists e as favoritas.</p>
    </div>
  )
}

export function Music() {
  const { tracks, playlists } = useLibrary()
  const nav = useNav()
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState<SortKey>('artist')
  const [group, setGroup] = useState<GroupBy>('tracks')
  const [genre, setGenre] = useState('')
  const favorite = nav.musicFocus.favorite
  const review = nav.musicFocus.review
  const plays = nav.musicFocus.plays
  const playlistId = nav.musicFocus.playlistId
  const source = playlists.find((playlist) => playlist.id === playlistId)
  const genres = uniqueValues(tracks, 'genre')
  const filtered = useMemo(
    () => sortTracks(filterTracks(tracks, {
      query,
      genre: genre || undefined,
      favorite,
      review,
      plays: plays === 'all' ? undefined : plays,
      ids: source ? source.trackIds : undefined,
    }), plays === 'top' ? 'plays' : sort),
    [tracks, query, genre, favorite, review, plays, sort, source],
  )
  const groups = group === 'tracks' ? [] : groupTracks(filtered, group)
  return (
    <div className="page">
      <h1>Músicas</h1>
      <input className="field" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Filtrar por nome, artista, canal…" aria-label="Filtrar músicas" />
      <div className="chips">
        <button type="button" className={`chip ${!favorite && !review && plays === 'all' && !playlistId ? 'is-on' : ''}`} onClick={() => nav.showAll()}>Todas</button>
        <button type="button" className={`chip ${favorite ? 'is-on' : ''}`} onClick={() => nav.showFavorites()}>Favoritas</button>
        <button type="button" className={`chip ${review ? 'is-on' : ''}`} onClick={() => nav.showReview()}>Para rever</button>
        <button type="button" className={`chip ${plays === 'top' ? 'is-on' : ''}`} onClick={() => nav.showPlays('top')}>Mais tocadas</button>
        <button type="button" className={`chip ${plays === 'never' ? 'is-on' : ''}`} onClick={() => nav.showPlays('never')}>Nunca tocadas</button>
        {playlists.filter((playlist) => playlist.id !== 'playlist-favoritas').map((playlist) => (
          <button key={playlist.id} type="button" className={`chip ${playlistId === playlist.id ? 'is-on' : ''}`} onClick={() => nav.showPlaylist(playlistId === playlist.id ? '' : playlist.id)}>{playlist.name}</button>
        ))}
        {genres.map((item) => (
          <button key={item} type="button" className={`chip ${genre === item ? 'is-on' : ''}`} onClick={() => setGenre(genre === item ? '' : item)}>{item}</button>
        ))}
      </div>
      <div className="row-tools">
        <label>
          Ordem
          <select value={sort} onChange={(event) => setSort(event.target.value as SortKey)} aria-label="Ordem">
            <option value="artist">Artista</option>
            <option value="title">Título</option>
            <option value="plays">Mais ouvidas</option>
            <option value="recent">Recentes</option>
            <option value="added">Adicionadas</option>
          </select>
        </label>
        <div className="chips">
          {(['tracks', 'artist', 'album', 'genre', 'tag'] as GroupBy[]).map((item) => (
            <button key={item} type="button" className={`chip ${group === item ? 'is-on' : ''}`} onClick={() => setGroup(item)}>
              {item === 'tracks' ? 'Faixas' : item === 'artist' ? 'Artistas' : item === 'album' ? 'Álbuns' : item === 'genre' ? 'Gêneros' : 'Tags'}
            </button>
          ))}
        </div>
      </div>
      {group === 'tracks' ? (
        <TrackList tracks={filtered} />
      ) : (
        <div className="stack">
          {groups.map((item) => (
            <button key={item.name} type="button" className="group-row" onClick={() => nav.openCollection(group, item.name)}>
              <Cover id={item.ids[0] ?? ""} src={item.cover} />
              <span><strong>{item.name}</strong><em>{item.count} {item.count === 1 ? 'faixa' : 'faixas'}</em></span>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

export function Search() {
  const { tracks } = useLibrary()
  const [query, setQuery] = useState('')
  const [recent, setRecent] = useState<string[]>(() => readRecent())
  const results = useMemo(() => (query.trim() ? sortTracks(filterTracks(tracks, { query }), 'artist') : []), [tracks, query])
  return (
    <div className="page">
      <h1>Buscar</h1>
      <input
        className="field"
        value={query}
        placeholder="Buscar na discoteca"
        aria-label="Buscar na discoteca"
        onChange={(event) => {
          const value = event.target.value
          setQuery(value)
          if (value.trim().length > 1) remember(value.trim(), setRecent)
        }}
      />
      {!query.trim() && recent.length > 0 && (
        <div className="chips">
          {recent.map((item) => <button key={item} type="button" className="chip" onClick={() => setQuery(item)}>{item}</button>)}
        </div>
      )}
      {query.trim() && results.length === 0 && <p className="empty">Nenhuma faixa com “{query.trim()}”.</p>}
      <TrackList tracks={results} />
    </div>
  )
}

export function QueuePage() {
  const queue = usePlayerField('queue')
  const index = usePlayerField('index')
  const trackId = usePlayerField('trackId')
  const radioOf = usePlayerField('radioOf')
  const { tracks } = useLibrary()
  const [history, setHistory] = useState<string[]>(() => readHistory())
  const [over, setOver] = useState<number | null>(null)
  useEffect(() => {
    if (!trackId) return
    pushHistory(trackId)
    setHistory(readHistory())
  }, [trackId])
  const byId = new Map(tracks.map((track) => [track.id, track]))
  const current = trackId ? byId.get(trackId) : undefined
  const upcoming = queue.slice(index + 1)
  const recent = history.filter((id) => id !== trackId).slice(0, 12).flatMap((id) => {
    const track = byId.get(id)
    return track ? [track] : []
  })
  return (
    <div className="page queue-page">
      <header className="queue-head">
        <h1>Fila</h1>
        {radioOf && <p className="radio-badge">Rádio de {radioOf}</p>}
      </header>
      {current ? (
        <article className="now-card">
          <Cover id={current.id} src={current.thumbnail} />
          <div>
            <span>Agora</span>
            <strong>{current.title}</strong>
            <em>{current.artist}</em>
          </div>
        </article>
      ) : (
        <p className="empty-card">A fila está quieta. Escolha uma faixa, ou abra o rádio do artista no player.</p>
      )}
      <div className="section-head">
        <h2>A seguir</h2>
        {upcoming.length > 0 && <span className="count-pill">{upcoming.length}</span>}
        {upcoming.length > 0 && <button type="button" className="quiet" onClick={() => engine.clearUpcoming()}>Limpar</button>}
      </div>
      {upcoming.length === 0 && <p className="empty-card">Nada depois desta faixa. O rádio do artista enche a fila com músicas parecidas.</p>}
      <ol className="queue-list">
        {upcoming.map((id, offset) => {
          const track = byId.get(id)
          if (!track) return null
          const at = index + 1 + offset
          return (
            <li key={`${id}-${at}`} className={`q-card ${over === at ? 'is-over' : ''}`}>
              <button
                type="button"
                className="grip"
                aria-label={`Arrastar ${track.title}`}
                onPointerDown={(event) => dragQueue(event, at, index + 1, queue.length - 1, setOver)}
              >
                <Icon name="grip" />
              </button>
              <button type="button" className="q-track" onClick={() => engine.playAt(at)}>
                <Cover id={track.id} src={track.thumbnail} />
                <span>
                  <strong>{track.title}</strong>
                  <em>{track.artist}</em>
                </span>
              </button>
              <div className="q-actions">
                <button type="button" className="icon-btn" aria-label="Tocar em seguida" onClick={() => engine.playNext(id)}><Icon name="next" /></button>
                <button type="button" className="icon-btn q-nudge" aria-label="Subir na fila" onClick={() => engine.move(at, Math.max(index + 1, at - 1))}><Icon name="back" /></button>
                <button type="button" className="icon-btn q-nudge" aria-label="Descer na fila" onClick={() => engine.move(at, Math.min(queue.length - 1, at + 1))}><Icon name="back" /></button>
                <button type="button" className="icon-btn" aria-label="Tirar da fila" onClick={() => engine.removeAt(at)}><Icon name="close" /></button>
              </div>
            </li>
          )
        })}
      </ol>
      <h2 className="section-rule">Ouvidas agora há pouco</h2>
      {recent.length === 0 ? (
        <p className="empty-card">Quando uma faixa terminar, ela aparece aqui.</p>
      ) : (
        <div className="stack">
          {recent.map((track) => <TrackRow key={track.id} track={track} />)}
        </div>
      )}
    </div>
  )
}

function dragQueue(
  event: ReactPointerEvent<HTMLButtonElement>,
  from: number,
  min: number,
  max: number,
  setOver: (value: number | null) => void,
) {
  if (max < min) return
  event.preventDefault()
  const origin = event.clientY
  const row = event.currentTarget.closest('.q-card') as HTMLElement | null
  const height = row?.getBoundingClientRect().height || 68
  let over = from
  setOver(from)
  const move = (ev: PointerEvent) => {
    const shift = Math.round((ev.clientY - origin) / height)
    over = Math.max(min, Math.min(max, from + shift))
    setOver(over)
  }
  const up = () => {
    window.removeEventListener('pointermove', move)
    window.removeEventListener('pointerup', up)
    setOver(null)
    if (over !== from) engine.move(from, over)
  }
  window.addEventListener('pointermove', move)
  window.addEventListener('pointerup', up)
}

function useLiveQuery(value: string, delay = 120): string {
  const [live, setLive] = useState(value)
  useEffect(() => {
    if (!value.trim()) {
      setLive('')
      return
    }
    const timer = window.setTimeout(() => setLive(value), delay)
    return () => window.clearTimeout(timer)
  }, [value, delay])
  return live
}

export function Playlists() {
  const { playlists, tracks, createPlaylist } = useLibrary()
  const nav = useNav()
  const [name, setName] = useState('')
  const [query, setQuery] = useState('')
  const [creating, setCreating] = useState(false)
  const nameRef = useRef<HTMLInputElement>(null)
  const liveQuery = useLiveQuery(query)
  const visible = useMemo(
    () => filterPlaylists(sortPlaylists(playlists), liveQuery),
    [playlists, liveQuery],
  )
  const searching = queryTokens(liveQuery).length > 0
  useEffect(() => {
    if (creating) nameRef.current?.focus()
  }, [creating])
  function closeCreate() {
    setCreating(false)
    setName('')
  }
  return (
    <div className="page listas-page">
      <h1>Playlists</h1>
      <div className="playlist-search">
        <Icon name="search" className="search-icon" />
        <input
          className="field"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Buscar playlist"
          aria-label="Buscar playlist"
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
        />
        {query ? (
          <button type="button" className="search-clear" aria-label="Limpar busca" onClick={() => setQuery('')}>
            <Icon name="close" />
          </button>
        ) : null}
      </div>
      {creating ? (
        <form
          className="playlist-create"
          onSubmit={(event) => {
            event.preventDefault()
            const id = createPlaylist(name)
            if (id) {
              closeCreate()
              nav.openPlaylist(id)
            }
          }}
        >
          <input
            ref={nameRef}
            className="field"
            value={name}
            onChange={(event) => setName(event.target.value)}
            onKeyDown={(event) => { if (event.key === 'Escape') closeCreate() }}
            placeholder="Nome da playlist"
            aria-label="Nome da playlist"
          />
          <button type="submit" className="btn-primary" disabled={!name.trim()}>Criar</button>
          <button type="button" className="btn-ghost" onClick={closeCreate}>Cancelar</button>
        </form>
      ) : (
        <button type="button" className="playlist-add" onClick={() => setCreating(true)}>
          <Icon name="plus" /> Nova playlist
        </button>
      )}
      {searching && visible.length === 0 && (
        <p className="empty" role="status">Nenhuma playlist com “{liveQuery.trim()}”.</p>
      )}
      <div className="stack" data-playlist-results={visible.length}>
        {visible.map((playlist) => {
          const pending = reviewIds(tracks, playlist.trackIds).length
          return (
            <button key={playlist.id} type="button" className="group-row" style={paintStyle(playlistPaint(playlist.name))} onClick={() => nav.openPlaylist(playlist.id)}>
              <Mosaic tracks={orderedTracks(playlist.trackIds, tracks)} />
              <span>
                <strong>{playlist.name}</strong>
                <em>{playlist.trackIds.length} faixas{pending ? ` · ${pending} para rever` : ''}</em>
              </span>
            </button>
          )
        })}
      </div>
    </div>
  )
}


export function PlaylistView({ id }: { id: string }) {
  const { playlists, tracks, renamePlaylist, deletePlaylist } = useLibrary()
  const nav = useNav()
  const playlist = playlists.find((item) => item.id === id)
  const [name, setName] = useState(playlist?.name ?? '')
  const [open, setOpen] = useState(() => readHeaderOpen(id))
  const [sort, setSort] = useState(() => readPlaylistSort(id))
  const job = useSyncExternalStore(subscribeOffline, () => offlineSnapshot().job, () => null)
  if (!playlist) return <p className="empty">Playlist não encontrada.</p>
  const ordered = sortPlaylist(orderedTracks(playlist.trackIds, tracks), sort.key, sort.dir)
  const ids = ordered.map((track) => track.id)
  function choose(key: PlaylistSort) {
    const next = { key, dir: sort.dir }
    setSort(next)
    writePlaylistSort(playlist!.id, next)
  }
  function flip() {
    const dir: SortDir = sort.dir === 'asc' ? 'desc' : 'asc'
    const next = { key: sort.key, dir }
    setSort(next)
    writePlaylistSort(playlist!.id, next)
  }
  return (
    <div className="page playlist-page">
      <div className="pl-bar">
        <button type="button" className="pl-toggle" aria-expanded={open} onClick={() => { const next = !open; setOpen(next); writeHeaderOpen(playlist.id, next) }}>
          <span>
            <strong>{playlist.name}</strong>
            <em>{ordered.length} faixas</em>
          </span>
          <Icon name="back" />
        </button>
        <button type="button" className="play-btn" aria-label="Tocar esta playlist" onClick={() => engine.playIds(ids, 0)}><Icon name="play" /></button>
      </div>
      <div className="pl-sort">
        <label>
          Ordenar
          <select aria-label="Ordenar playlist" value={sort.key} onChange={(event) => choose(event.target.value as PlaylistSort)}>
            <option value="original">Ordem da lista</option>
            <option value="title">Música</option>
            <option value="artist">Artista</option>
            <option value="album">Álbum</option>
            <option value="added">Data</option>
            <option value="plays">Mais ouvidas</option>
          </select>
        </label>
        <button type="button" className="btn-ghost" onClick={flip}>{sort.dir === 'asc' ? 'A–Z' : 'Z–A'}</button>
      </div>
      {open && (
        <div className="pl-actions">
          <button type="button" className="btn-primary" onClick={() => engine.playIds(ids, 0)}>Tocar aqui</button>
          <button type="button" className="btn-ghost" onClick={() => { engine.setShuffle(true); engine.playIds(ids, 0) }}>Aleatório</button>
          <button type="button" className="btn-ghost" onClick={() => void downloadMany(playlist.name, ordered.map((track) => ({ id: track.id, title: track.title, artist: track.artist, duration: track.durationSec })))}>Baixar</button>
          <details className="pl-menu">
            <summary className="icon-btn" aria-label="Mais ações da playlist"><Icon name="more" /></summary>
            <div>
              <input className="field" value={name} aria-label="Nome da playlist" onChange={(event) => setName(event.target.value)} onBlur={() => renamePlaylist(playlist.id, name)} />
              <button type="button" className="danger" onClick={() => nav.confirm({ title: 'Apagar playlist?', body: 'As faixas continuam na discoteca.', ok: 'Apagar', danger: true, run: () => deletePlaylist(playlist.id) })}>Apagar playlist</button>
            </div>
          </details>
          {job?.running && <button type="button" className="btn-ghost" onClick={() => cancelDownload()}>Cancelar {job.done}/{job.total}</button>}
          {job && !job.running && job.failed.length > 0 && <p className="hint">{job.failed.length} não baixaram. {job.failed[0]?.reason}</p>}
        </div>
      )}
      <TrackList tracks={ordered} ids={ids} numbered={sort.key === 'original' && sort.dir === 'asc'} />
    </div>
  )
}

export function CollectionView({ by, value }: { by: 'artist' | 'album' | 'genre' | 'tag'; value: string }) {
  const { tracks } = useLibrary()
  const list = filterTracks(tracks, { [by]: value })
  return (
    <div className="page">
      <p className="kicker">{by === 'artist' ? 'Artista' : by === 'album' ? 'Álbum' : by === 'genre' ? 'Gênero' : 'Tag'}</p>
      <h1>{value}</h1>
      <button type="button" className="btn-primary" onClick={() => engine.playIds(list.map((track) => track.id), 0)}>Tocar tudo</button>
      <TrackList tracks={list} />
    </div>
  )
}

export function Settings() {
  const library = useLibrary()
  const nav = useNav()
  const [platform, setPlatform] = useState<'celular' | 'tablet' | 'computador'>('celular')
  const [progress, setProgress] = useState('')
  const review = reviewIds(library.tracks).length
  return (
    <div className="page settings">
      <h1>Ajustes</h1>
      <section>
        <h2>Aparência</h2>
        <div className="chips">
          {([['dark', 'Escuro', 'moon'], ['light', 'Claro', 'sun'], ['system', 'Sistema', 'monitor']] as const).map(([id, label, icon]) => (
            <button key={id} type="button" className={`chip ${library.settings.theme === id ? 'is-on' : ''}`} onClick={() => library.setTheme(id)}>
              <Icon name={icon} /> {label}
            </button>
          ))}
        </div>
      </section>
      <section id="instalar">
        <h2>Instalar no Brave</h2>
        <div className="chips">
          {(['celular', 'tablet', 'computador'] as const).map((item) => (
            <button key={item} type="button" className={`chip ${platform === item ? 'is-on' : ''}`} onClick={() => setPlatform(item)}>{item === 'celular' ? 'Celular' : item === 'tablet' ? 'Tablet' : 'Computador'}</button>
          ))}
        </div>
        <ol className="steps">
          {platform === 'computador' ? (
            <>
              <li>Abra esta página no Brave, no computador.</li>
              <li>Use o ícone de instalar na barra de endereço, ou o menu do Brave e a opção de instalar o Vitrola.</li>
              <li>A janela instalada segue tocando quando você muda de programa. Ao bloquear a tela, o sistema pode suspender a janela.</li>
            </>
          ) : (
            <>
              <li>Abra esta página no Brave {platform === 'tablet' ? 'do tablet' : 'do celular'}.</li>
              <li>Toque no menu de três pontos e escolha Adicionar à tela inicial ou Instalar aplicativo. No Brave de Android, o ícone reabre dentro do Brave, e a reprodução em segundo plano fica nesse navegador.</li>
              <li>Em Configurações, Mídia, ative Reprodução em segundo plano. Em algumas versões o nome aparece em inglês: Background play.</li>
              <li>Deixe os Escudos ligados no modo padrão. O Vitrola não usa anúncio, analytics nem fonte de fora.</li>
              {platform === 'tablet' && <li>No tablet, a barra lateral fica à esquerda e o tocador continua embaixo. Na horizontal, os alvos de toque permanecem grandes.</li>}
            </>
          )}
        </ol>
      </section>
      <section>
        <h2>Tela apagada</h2>
        <p className="hint">O áudio direto toca num elemento de áudio da própria página e segue com a tela apagada. Os controles vão para a notificação. Não há pacote Android: a página instalada já é o app.</p>
        <p className="hint">O player do YouTube só entra se você pedir, quando nenhuma instância entrega o arquivo. Aí pode haver anúncio, e a tela apagada pode pausar.</p>
      </section>
      <section>
        <h2>Qualidade do áudio</h2>
        <p className="hint">O som padrão sai de um áudio HTML5, pedido a instâncias públicas (eu.yt.chocolatemoo53.com e, se ela falhar, yt.chocolatemoo53.com). Máxima pede o maior bitrate. O player do YouTube só entra se nenhuma instância devolver um arquivo, e aí pode haver anúncio e a tela apagada pode pausar. No app instalado, os Escudos do Brave não bloqueiam anúncio dentro do iframe como bloqueiam em youtube.com. youtube-nocookie e setPlaybackQuality não tiram anúncio.</p>
        <div className="chips" role="radiogroup" aria-label="Qualidade do áudio">
          {([
            ['max', 'Máxima'],
            ['high', 'Alta'],
            ['eco', 'Econômica'],
          ] as const).map(([id, label]) => (
            <button key={id} type="button" className={`chip ${library.settings.quality === id ? 'is-on' : ''}`} aria-pressed={library.settings.quality === id} onClick={() => library.setQuality(id)}>{label}</button>
          ))}
        </div>
        <button type="button" className={`chip ${library.settings.saveData ? 'is-on' : ''}`} aria-pressed={library.settings.saveData} onClick={() => library.setSaveData(!library.settings.saveData)}>
          Economizar dados móveis
        </button>
        <p className="hint">No áudio direto, Máxima pega o maior bitrate, em geral Opus. Alta fica perto de 128 kbps. Econômica fica na faixa mais leve acima de 48 kbps. Se o player do YouTube entrar, ele ignora pedido de bitrate desde 2018: o áudio segue a rede e a conta. Economizar dados esconde o vídeo e recusa abrir a imagem.</p>
      </section>
      <section>
        <h2>Áudio neste aparelho</h2>
        <OfflineNote />
        <h2>Áudio direto</h2>
        <p className="hint">O áudio direto já é o caminho normal, por instâncias públicas, e segue com a tela apagada. Se você tiver uma instância Invidious ou Piped sua, cole o endereço da API: ela entra na frente. O player do YouTube só aparece se nenhuma instância entregar o arquivo.</p>
        <input className="field" value={library.settings.streamBase} placeholder="https://sua-instancia.exemplo" aria-label="Instância de áudio" onChange={(event) => library.setStreamBase(event.target.value)} />
      </section>
      <section>
        <h2>Chave da API do YouTube</h2>
        <p className="hint">Opcional e só neste aparelho. Serve para importar um link de playlist. Não é necessária para ouvir nem para o JSON da discoteca.</p>
        <input className="field" type="password" value={library.settings.apiKey} placeholder="AIza…" aria-label="Chave da API do YouTube" autoComplete="off" onChange={(event) => library.setApiKey(event.target.value)} />
      </section>
      <section>
        <h2>Importar e exportar</h2>
        <p className="hint">O arquivo da discoteca é uma lista JSON com youtubeId, playlist, posicaoNaPlaylist, confianca e alternativa. As próximas faixas entram nesse mesmo formato. Também aceita links, CSV e o backup do Vitrola.</p>
        <div className="row-tools">
          <button type="button" className="btn-primary" onClick={() => nav.openImport()}>Importar</button>
          <button type="button" className="btn-ghost" data-action="export" onClick={() => void library.downloadLibrary()}>Baixar minha biblioteca</button>
          <button type="button" className="btn-ghost" onClick={() => library.exportJson()}>JSON</button>
          <button type="button" className="btn-ghost" onClick={() => library.exportCsv()}>CSV</button>
          <button type="button" className="btn-ghost" onClick={() => library.exportUrls()}>Links</button>
        </div>
        {progress && <p className="hint">{progress}</p>}
        <button type="button" className="btn-ghost" onClick={() => void library.verifyAll((done, total) => setProgress(`Verificando ${done} de ${total}`)).then((bad) => setProgress(bad ? `${bad} links indisponíveis.` : 'Todos os links responderam.'))}>Verificar links</button>
      </section>
      <section>
        <h2>Como o som funciona</h2>
        <p className="hint">O som sai de um áudio da própria página e segue com a tela apagada. Os controles vão para a notificação. O player do YouTube só entra se você pedir, quando o áudio direto falha: aí pode haver anúncio, e a tela apagada pode pausar. Os Escudos do Brave não bloqueiam anúncio dentro desse iframe como bloqueiam em youtube.com. {review} faixas ainda pedem uma olhada na confiança do vídeo.</p>
        <p className="hint">Espaço toca e pausa. Setas pulam 10 segundos.</p>
      </section>
      <section>
        <button type="button" className="btn-ghost danger" onClick={() => nav.confirm({ title: 'Apagar a discoteca deste aparelho?', body: 'Isso não apaga nada no YouTube nem no Spotify. Não tem volta.', ok: 'Apagar tudo', danger: true, run: () => void library.resetAll() })}>Apagar tudo deste aparelho</button>
      </section>
    </div>
  )
}

function QueueSheetHead() {
  const radioOf = usePlayerField('radioOf')
  return (
    <>
      <div className="queue-head">
        <h2>Fila</h2>
        {radioOf && <p className="radio-badge">Rádio de {radioOf}</p>}
      </div>
      <QueueSheet />
    </>
  )
}

export function Sheets() {
  const nav = useNav()
  const sheet = nav.sheet
  if (!sheet) return null
  return (
    <div className="sheet-root">
      <button type="button" className="sheet-backdrop" aria-label="Fechar" onClick={() => nav.closeTop()} />
      <div className="sheet" role="dialog" aria-modal="true">
        <div className="sheet-grab" />
        {sheet.name === 'import' && <ImportSheet />}
        {sheet.name === 'capture' && <CaptureSheet />}
        {sheet.name === 'discover' && <DiscoverSheet />}
        {sheet.name === 'track' && <TrackSheet id={sheet.id} />}
        {sheet.name === 'edit' && <EditSheet id={sheet.id} />}
        {sheet.name === 'add' && <AddSheet id={sheet.id} />}
        {sheet.name === 'sleep' && <SleepSheet />}
        {sheet.name === 'queue' && <QueueSheetHead />}
        {sheet.name === 'explain' && <ExplainSheet />}
        {sheet.name === 'confirm' && (
          <>
            <h2>{sheet.title}</h2>
            <p>{sheet.body}</p>
            <div className="row-tools">
              <button type="button" className="btn-ghost" onClick={() => nav.closeTop()}>Cancelar</button>
              <button type="button" className={`btn-primary ${sheet.danger ? 'danger' : ''}`} onClick={() => { sheet.run(); nav.closeTop() }}>{sheet.ok}</button>
            </div>
          </>
        )}
      </div>
    </div>
  )
}

function OfflineNote() {
  const version = useSyncExternalStore(subscribeOffline, () => offlineSnapshot().bytes, () => 0)
  const [line, setLine] = useState('')
  useEffect(() => {
    void storageLine().then(setLine)
  }, [version])
  return (
    <>
      <p className="hint">{line || 'Nada baixado ainda.'} O arquivo fica só neste aparelho, no formato da instância (m4a ou webm, não mp3).</p>
      <button type="button" className="btn-ghost" onClick={() => void deleteAllOffline()}>Apagar áudios baixados</button>
    </>
  )
}

function ImportSheet() {
  const { importText } = useLibrary()
  const [text, setText] = useState('')
  const [result, setResult] = useState('')
  const [busy, setBusy] = useState(false)
  async function run(mode: 'merge' | 'replace') {
    setBusy(true)
    const outcome = await importText(text, mode)
    setResult(outcome.message || summary(outcome))
    setBusy(false)
  }
  return (
    <>
      <h2>Importar</h2>
      <p className="hint">Cole links ou o arquivo vitrola-biblioteca. Mesclar soma sem repetir o vídeo. Substituir apaga a discoteca deste aparelho e fica só com o arquivo.</p>
      <textarea className="field area" value={text} onChange={(event) => setText(event.target.value)} placeholder="https://youtu.be/… ou o arquivo JSON" aria-label="Conteúdo para importar" />
      <div className="row-tools">
        <button type="button" className="btn-ghost" onClick={() => void navigator.clipboard.readText().then(setText).catch(() => setResult('Não consegui ler a área de transferência. Cole no campo.'))}>Colar</button>
        <label className="btn-ghost">
          Arquivo
          <input type="file" accept=".json,.csv,.txt,application/json,text/plain" hidden onChange={(event) => {
            const file = event.target.files?.[0]
            if (!file) return
            void file.text().then(setText)
          }} />
        </label>
        <button type="button" className="btn-primary" data-import="merge" disabled={busy || !text.trim()} onClick={() => void run('merge')}>{busy ? 'Importando…' : 'Mesclar'}</button>
        <button type="button" className="btn-ghost" data-import="replace" disabled={busy || !text.trim()} onClick={() => void run('replace')}>Substituir</button>
      </div>
      {result && <p className="hint" data-import-result>{result}</p>}
    </>
  )
}

function CaptureSheet() {
  const { tracks, addSavedTrack, playlists, addToPlaylist } = useLibrary()
  const nav = useNav()
  const [link, setLink] = useState(nav.captureSeed)
  const [title, setTitle] = useState('')
  const [artist, setArtist] = useState('')
  const [note, setNote] = useState('')
  const [playlistId, setPlaylistId] = useState('')
  async function lookup() {
    const id = parseVideoId(link)
    if (!id) {
      setNote('Não reconheci um link do YouTube.')
      return
    }
    if (tracks.some((track) => track.id === id)) {
      setNote('Essa música já está na discoteca.')
      return
    }
    const meta = await fetchOEmbed(id)
    if (meta.ok) {
      setTitle(meta.title)
      setArtist(meta.artist)
      setNote(parsePlaylistId(link) ? 'O vídeo foi lido. A playlist do link entra em Importar, se você tiver chave ou instância.' : 'Confira o nome antes de salvar.')
    } else {
      setTitle('')
      setArtist('')
      setNote('O YouTube não devolveu o nome. Você pode preencher e salvar assim mesmo.')
    }
  }
  function save() {
    const id = parseVideoId(link)
    if (!id) {
      setNote('Não reconheci um link do YouTube.')
      return
    }
    if (tracks.some((track) => track.id === id)) {
      setNote('Essa música já está na discoteca.')
      return
    }
    const added = addSavedTrack({ id, title: title.trim() || 'Sem título', artist: artist.trim() || 'Artista desconhecido' })
    if (added && playlistId) addToPlaylist(playlistId, id)
    setNote(added ? 'Música salva neste aparelho.' : 'Essa música já está na discoteca.')
  }
  return (
    <>
      <h2>Adicionar música</h2>
      <input className="field" value={link} onChange={(event) => setLink(event.target.value)} placeholder="Link do YouTube" aria-label="Link do YouTube" />
      <button type="button" className="btn-ghost" onClick={() => void lookup()}>Buscar nome</button>
      <label className="stack-label">Música<input className="field" value={title} onChange={(event) => setTitle(event.target.value)} aria-label="Título" /></label>
      <label className="stack-label">Artista<input className="field" value={artist} onChange={(event) => setArtist(event.target.value)} aria-label="Artista" /></label>
      <label className="stack-label">Playlist
        <select className="field" value={playlistId} aria-label="Playlist" onChange={(event) => setPlaylistId(event.target.value)}>
          <option value="">Não colocar em playlist</option>
          {playlists.map((playlist) => <option key={playlist.id} value={playlist.id}>{playlist.name}</option>)}
        </select>
      </label>
      <button type="button" className="btn-primary" onClick={save}>Salvar</button>
      {note && <p className="hint">{note}</p>}
      <button type="button" className="btn-ghost" onClick={() => nav.closeTop()}>Fechar</button>
    </>
  )
}

function DiscoverSheet() {
  const { tracks } = useLibrary()
  const ranked = [...tracks].sort((a, b) => b.playCount - a.playCount || a.title.localeCompare(b.title, 'pt-BR'))
  const names = [...new Set(ranked.map((track) => track.artist))].slice(0, 4)
  const [related, setRelated] = useState<string[]>([])
  const [note, setNote] = useState('Sugestões a partir do que você mais ouve.')
  const lead = names[0] || ''
  useEffect(() => {
    if (!lead) return
    let gone = false
    void relatedArtists(lead).then((found) => {
      if (gone) return
      if (found.length) {
        setRelated(found)
        setNote('O Deezer respondeu por JSONP. Dá para ouvir no YouTube; adicionar pede o link do vídeo.')
      }
    }).catch(() => {
      if (!gone) setNote('O Deezer não respondeu. As sugestões são só da sua discoteca.')
    })
    return () => {
      gone = true
    }
  }, [lead])
  const ideas = names.flatMap((artist) => tracks.filter((track) => track.artist === artist && track.playCount === 0).slice(0, 3))
  return (
    <>
      <h2>Descobrir</h2>
      <p className="hint">{note}</p>
      {related.length > 0 && <p className="hint">Artistas próximos no Deezer: {related.join(', ')}.</p>}
      <div className="stack">
        {ideas.map((track) => (
          <div key={track.id} className="row-tools">
            <span>{track.title} · {track.artist}</span>
            <button type="button" onClick={() => engine.playIds([track.id], 0)}>Ouvir</button>
          </div>
        ))}
        {!ideas.length && <p className="empty">Quando a discoteca crescer, as faixas ainda não ouvidas dos seus artistas aparecem aqui.</p>}
      </div>
      {related.map((name) => (
        <p key={name} className="hint">
          {name}{' '}
          <a href={`https://www.youtube.com/results?search_query=${encodeURIComponent(name)}`} target="_blank" rel="noreferrer">ouvir no YouTube</a>
        </p>
      ))}
    </>
  )
}

function TrackSheet({ id }: { id: string }) {
  const { tracks, toggleFavorite, swapAlternative, removeTrack } = useLibrary()
  const nav = useNav()
  const track = tracks.find((item) => item.id === id)
  if (!track) return <p>Faixa não encontrada.</p>
  return (
    <>
      <h2>{track.title}</h2>
      <p className="lede">{track.artist}</p>
      <p className="hint">Vídeo atual: {track.youtubeTitle || track.title}{track.youtubeChannel ? ` · ${track.youtubeChannel}` : ''}</p>
      {track.alternative && (
        <p className="hint">Alternativa: {track.alternative.title}{track.alternative.channel ? ` · ${track.alternative.channel}` : ''}{track.alternative.durationSec ? ` · ${formatTime(track.alternative.durationSec)}` : ''}</p>
      )}
      <div className="stack">
        <button type="button" onClick={() => { engine.playIds([track.id], 0); nav.closeTop() }}>Tocar</button>
        <button type="button" onClick={() => engine.playNext(track.id)}>Tocar em seguida</button>
        <button type="button" onClick={() => engine.enqueue(track.id)}>Adicionar à fila</button>
        <button type="button" onClick={() => toggleFavorite(track.id)}>{track.favorite ? 'Tirar das favoritas' : 'Favoritar'}</button>
        <button type="button" onClick={() => nav.openAdd(track.id)}>Adicionar à playlist</button>
        {track.alternative && <button type="button" onClick={() => swapAlternative(track.id)}>{track.reviewed ? 'Voltar ao vídeo anterior' : 'Usar a alternativa'}</button>}
        <button type="button" onClick={() => nav.openEdit(track.id)}>Editar</button>
        <button type="button" onClick={() => { void navigator.clipboard.writeText(track.url) }}>Copiar link</button>
        <button type="button" className="danger" onClick={() => nav.confirm({ title: 'Excluir esta faixa?', body: 'O vídeo no YouTube não é apagado.', ok: 'Excluir', danger: true, run: () => removeTrack(track.id) })}>Excluir da discoteca</button>
      </div>
    </>
  )
}

function EditSheet({ id }: { id: string }) {
  const { tracks, updateTrack } = useLibrary()
  const nav = useNav()
  const track = tracks.find((item) => item.id === id)
  const [form, setForm] = useState({ title: track?.title ?? '', artist: track?.artist ?? '', album: track?.album ?? '', genre: track?.genre ?? '', tags: track?.tags.join(', ') ?? '' })
  if (!track) return null
  return (
    <>
      <h2>Editar</h2>
      {(['title', 'artist', 'album', 'genre'] as const).map((key) => (
        <label key={key} className="stack-label">
          {key === 'title' ? 'Música' : key === 'artist' ? 'Artista' : key === 'album' ? 'Álbum' : 'Gênero'}
          <input className="field" value={form[key]} onChange={(event) => setForm({ ...form, [key]: event.target.value })} />
        </label>
      ))}
      <label className="stack-label">
        Tags
        <input className="field" value={form.tags} onChange={(event) => setForm({ ...form, tags: event.target.value })} placeholder="separadas por vírgula" />
      </label>
      <button type="button" className="btn-primary" onClick={() => { updateTrack(track.id, { ...form, tags: form.tags.split(',').map((tag) => tag.trim()).filter(Boolean) }); nav.closeTop() }}>Salvar</button>
    </>
  )
}

function AddSheet({ id }: { id: string }) {
  const { playlists, addToPlaylist, createPlaylist } = useLibrary()
  const nav = useNav()
  const [name, setName] = useState('')
  return (
    <>
      <h2>Adicionar à playlist</h2>
      <div className="stack">
        {playlists.map((playlist) => (
          <button key={playlist.id} type="button" onClick={() => { addToPlaylist(playlist.id, id); nav.closeTop() }}>{playlist.name}</button>
        ))}
      </div>
      <form className="inline-form" onSubmit={(event) => { event.preventDefault(); const created = createPlaylist(name); if (created) { addToPlaylist(created, id); nav.closeTop() } }}>
        <input className="field" value={name} onChange={(event) => setName(event.target.value)} placeholder="Nova playlist" aria-label="Nova playlist" />
        <button className="btn-primary" type="submit">Criar</button>
      </form>
    </>
  )
}

function SleepSheet() {
  const sleepUntil = usePlayerField('sleepUntil')
  const end = usePlayerField('sleepEndOfTrack')
  const nav = useNav()
  return (
    <>
      <h2>Temporizador</h2>
      <div className="chips">
        {[15, 30, 45, 60].map((minutes) => (
          <button key={minutes} type="button" className="chip" onClick={() => { engine.setSleepMinutes(minutes); nav.closeTop() }}>{minutes} min</button>
        ))}
        <button type="button" className={`chip ${end ? 'is-on' : ''}`} onClick={() => { engine.setSleepEndOfTrack(!end); nav.closeTop() }}>Fim da faixa</button>
        <button type="button" className="chip" onClick={() => { engine.setSleepMinutes(null); engine.setSleepEndOfTrack(false); nav.closeTop() }}>Desligar</button>
      </div>
      {sleepUntil && <p className="hint">Pausa em {formatTime((sleepUntil - Date.now()) / 1000)}.</p>}
    </>
  )
}

function ExplainSheet() {
  const mode = usePlayerField('mode')
  return (
    <>
      <h2>{mode === 'audio' ? 'Áudio direto' : 'Via YouTube'}</h2>
      {mode === 'audio' ? (
        <p>Esta faixa toca num áudio da própria página, no nível escolhido em Ajustes. Máxima usa o maior bitrate, Alta fica perto de 128 kbps e Econômica fica na faixa mais leve. Ela segue com a tela apagada, e os controles aparecem na notificação. Não há anúncio porque o player de vídeo não entra.</p>
      ) : (
        <>
          <p>Esta faixa está no player do YouTube, porque o áudio direto não chegou. Pode haver anúncio, e a tela apagada pode pausar. Os Escudos do Brave não cobrem este iframe como cobrem o site do YouTube.</p>
          <p>O YouTube ignora setPlaybackQuality, suggestedQuality e o parâmetro vq. A qualidade Máxima, Alta ou Econômica só escolhe o arquivo quando há áudio direto. Aqui ela muda o tamanho do quadro, para baixar menos imagem. O bitrate do áudio continua o da rede e da conta. Na aba do YouTube, vale o ajuste da sua conta, não o deste app.</p>
        </>
      )}
    </>
  )
}

function TrackList({ tracks, ids, numbered = false }: { tracks: Track[]; ids?: string[]; numbered?: boolean }) {
  if (!tracks.length) return <p className="empty">Nada por aqui.</p>
  const playIds = ids ?? tracks.map((track) => track.id)
  if (tracks.length < 40) {
    return (
      <div className="stack">
        {tracks.map((track, index) => (
          <TrackRow key={`${track.id}-${index}`} track={track} index={numbered ? index + 1 : undefined} onPlay={() => engine.playIds(playIds, index)} />
        ))}
      </div>
    )
  }
  return (
    <VirtualRows
      count={tracks.length}
      render={(index) => {
        const track = tracks[index]!
        return <TrackRow track={track} index={numbered ? index + 1 : undefined} onPlay={() => engine.playIds(playIds, index)} />
      }}
    />
  )
}

function Mosaic({ tracks }: { tracks: Track[] }) {
  const cells = tracks.slice(0, 4)
  return (
    <span className="mosaic" aria-hidden="true">
      {cells.map((track, index) => (
        <Cover key={`${track.id}-${index}`} id={track.id} src={track.thumbnail} />
      ))}
    </span>
  )
}

function paintStyle(paint: { a: string; b: string }): CSSProperties {
  return { '--pa': paint.a, '--pb': paint.b } as CSSProperties
}

function CoverCard({ track }: { track: Track }) {
  const nav = useNav()
  const current = usePlayerField('trackId')
  const status = usePlayerField('status')
  return (
    <button type="button" className="cover-card" onClick={() => {
      if (current === track.id && status !== 'idle') {
        nav.openNow()
        return
      }
      engine.playIds([track.id], 0)
    }}>
      <Cover id={track.id} src={track.thumbnail} />
      <strong>{track.title}</strong>
      <em>{track.artist}</em>
    </button>
  )
}

function readRecent(): string[] {
  try {
    const raw = localStorage.getItem('vitrola-buscas')
    return raw ? (JSON.parse(raw) as string[]) : []
  } catch {
    return []
  }
}

function remember(value: string, setRecent: (values: string[]) => void) {
  const next = [value, ...readRecent().filter((item) => item !== value)].slice(0, 8)
  setRecent(next)
  try { localStorage.setItem('vitrola-buscas', JSON.stringify(next)) } catch { /* ignore */ }
}
