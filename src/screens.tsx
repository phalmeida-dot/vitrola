import { useMemo, useState, type CSSProperties } from 'react'
import { engine } from './player/engine'
import { QueueSheet } from './player/widgets'
import { usePlayerField } from './player/use-player'
import { filterTracks, groupTracks, sortTracks, uniqueValues } from './lib/search'
import { playlistPaint } from './lib/palette'
import { sortPlaylists } from './lib/spotify'
import { formatTime, greeting } from './lib/time'
import { summary, useLibrary } from './state'
import { reviewIds, type GroupBy, type SortKey, type Track } from './types'
import { Icon } from './ui/icons'
import { useNav } from './ui/nav'
import { orderedTracks, TrackRow } from './ui/track'

export function Home() {
  const { tracks, playlists } = useLibrary()
  const nav = useNav()
  const review = reviewIds(tracks)
    .map((id) => tracks.find((track) => track.id === id))
    .filter((track): track is Track => Boolean(track))
    .sort((a, b) => Number(a.confidence !== 'baixa') - Number(b.confidence !== 'baixa') || a.title.localeCompare(b.title, 'pt-BR'))
  const ordered = sortPlaylists(playlists)
  const favorites = tracks.filter((track) => track.favorite).slice(0, 12)
  const recent = [...tracks].filter((track) => track.lastPlayedAt).sort((a, b) => (b.lastPlayedAt ?? 0) - (a.lastPlayedAt ?? 0)).slice(0, 8)
  return (
    <div className="page">
      <p className="kicker" data-greeting={greeting()} data-hour={new Date().getHours()}>{greeting()}</p>
      <h1>Sua discoteca</h1>
      <p className="lede">
        {tracks.length} faixas no aparelho. A rede só entra na hora de tocar.
      </p>
      <button type="button" className="btn-primary btn-block" onClick={() => nav.openImport()}>
        Colar link ou JSON
      </button>
      <div className="playlist-grid">
        {ordered.map((playlist) => {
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
      <p className="footnote">As 100 primeiras de Audiofilia e de Aline. O restante entra no mesmo JSON.</p>
    </div>
  )
}

export function Music() {
  const { tracks } = useLibrary()
  const nav = useNav()
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState<SortKey>('artist')
  const [group, setGroup] = useState<GroupBy>('tracks')
  const [genre, setGenre] = useState('')
  const favorite = nav.musicFocus.favorite
  const review = nav.musicFocus.review
  const genres = uniqueValues(tracks, 'genre')
  const filtered = sortTracks(filterTracks(tracks, { query, genre: genre || undefined, favorite, review }), sort)
  const groups = group === 'tracks' ? [] : groupTracks(filtered, group)
  return (
    <div className="page">
      <h1>Músicas</h1>
      <input className="field" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Filtrar por nome, artista, canal…" aria-label="Filtrar músicas" />
      <div className="chips">
        <button type="button" className={`chip ${!favorite && !review ? 'is-on' : ''}`} onClick={() => nav.showAll()}>Todas</button>
        <button type="button" className={`chip ${favorite ? 'is-on' : ''}`} onClick={() => nav.showFavorites()}>Favoritas</button>
        <button type="button" className={`chip ${review ? 'is-on' : ''}`} onClick={() => nav.showReview()}>Para rever</button>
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
              <img src={item.cover} alt="" crossOrigin="anonymous" />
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

export function Playlists() {
  const { playlists, tracks, createPlaylist } = useLibrary()
  const nav = useNav()
  const [name, setName] = useState('')
  return (
    <div className="page">
      <h1>Playlists</h1>
      <form className="inline-form" onSubmit={(event) => { event.preventDefault(); const id = createPlaylist(name); if (id) { setName(''); nav.openPlaylist(id) } }}>
        <input className="field" value={name} onChange={(event) => setName(event.target.value)} placeholder="Nova playlist" aria-label="Nome da playlist" />
        <button type="submit" className="btn-primary" disabled={!name.trim()}>Criar</button>
      </form>
      <div className="stack">
        {sortPlaylists(playlists).map((playlist) => (
          <button key={playlist.id} type="button" className="group-row" style={paintStyle(playlistPaint(playlist.name))} onClick={() => nav.openPlaylist(playlist.id)}>
            <Mosaic tracks={orderedTracks(playlist.trackIds, tracks)} />
            <span>
              <strong>{playlist.name}</strong>
              <em>{playlist.trackIds.length} faixas · {reviewIds(tracks, playlist.trackIds).length} para rever</em>
            </span>
          </button>
        ))}
      </div>
    </div>
  )
}

export function PlaylistView({ id }: { id: string }) {
  const { playlists, tracks, renamePlaylist, deletePlaylist } = useLibrary()
  const nav = useNav()
  const playlist = playlists.find((item) => item.id === id)
  const [name, setName] = useState(playlist?.name ?? '')
  if (!playlist) return <p className="empty">Playlist não encontrada.</p>
  const list = orderedTracks(playlist.trackIds, tracks)
  return (
    <div className="page">
      <input className="title-input" value={name} aria-label="Nome da playlist" onChange={(event) => setName(event.target.value)} onBlur={() => renamePlaylist(playlist.id, name)} />
      <p className="lede">{list.length} faixas, na ordem da lista.</p>
      <div className="row-tools">
        <button type="button" className="btn-primary" onClick={() => engine.playIds(playlist.trackIds, 0)}>Tocar aqui</button>
        <button type="button" className="btn-youtube" onClick={() => { engine.cueIds(playlist.trackIds, 0); engine.openOnYouTube() }}>Tocar no YouTube</button>
        <button type="button" className="btn-ghost" onClick={() => { engine.setShuffle(true); engine.playIds(playlist.trackIds, 0) }}>Aleatório</button>
        <button type="button" className="btn-ghost" onClick={() => nav.confirm({ title: 'Apagar playlist?', body: 'As faixas continuam na discoteca.', ok: 'Apagar', danger: true, run: () => deletePlaylist(playlist.id) })}>Apagar</button>
      </div>
      <TrackList tracks={list} ids={playlist.trackIds} numbered />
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
              <li>Toque no menu de três pontos e escolha Adicionar à tela inicial ou Instalar aplicativo. No Brave de Android, o ícone reabre dentro do Brave — é isso que a gente quer, porque os Escudos e a reprodução em segundo plano ficam no navegador.</li>
              <li>Em Configurações, Mídia, ative Reprodução em segundo plano. Em algumas versões o nome aparece em inglês: Background play.</li>
              <li>Deixe os Escudos ligados no modo padrão. O Vitrola não usa anúncio, analytics nem fonte de fora.</li>
              {platform === 'tablet' && <li>No tablet, a barra lateral fica à esquerda e o tocador continua embaixo. Na horizontal, os alvos de toque permanecem grandes.</li>}
            </>
          )}
        </ol>
      </section>
      <section>
        <h2>Tela apagada</h2>
        <p className="hint">O caminho que usa o Brave do jeito que você já usa é “Tocar no YouTube”. A fila abre em youtube.com, em levas de até 50, com os Escudos e a reprodução em segundo plano. Ao voltar, a discoteca continua na mesma faixa. O player incorporado desta página não garante a tela apagada.</p>
        <p className="hint">Um APK com serviço em primeiro plano não resolve: o YouTube pausa o vídeo incorporado quando a página fica escondida, e um TWA abriria no Chrome, sem os Escudos do Brave. Por isso não há pacote Android.</p>
      </section>
      <section>
        <h2>Qualidade do áudio</h2>
        <p className="hint">O padrão é a melhor opção que dá para pedir. No player incorporado e na aba do YouTube, setPlaybackQuality, suggestedQuality e vq são ignorados: o bitrate segue a rede e a conta. Com uma instância de áudio direto, o Vitrola escolhe o arquivo.</p>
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
        <p className="hint">No áudio direto, Máxima pega o maior bitrate, em geral Opus. Alta fica perto de 128 kbps. Econômica fica na faixa mais leve acima de 48 kbps. No player incorporado, o YouTube ignora pedido de bitrate desde 2018. O que muda é o quadro escondido: Máxima deixa grande, Alta reduz, Econômica deixa pequeno. Isso tende a baixar menos imagem. O áudio segue a rede e a conta. O próprio YouTube diz que o bitrate do áudio não acompanha a resolução. Em Tocar no YouTube, a aba usa a qualidade da sua conta. Economizar dados esconde o vídeo e recusa abrir a imagem.</p>
      </section>
      <section>
        <h2>Áudio direto</h2>
        <p className="hint">Opcional. Se você tiver uma instância Invidious ou Piped, cole o endereço da API. Aí a faixa toca num áudio da própria página e continua com a tela apagada. Sem isso, o som sai do player do YouTube.</p>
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
          <button type="button" className="btn-ghost" onClick={() => library.exportJson()}>JSON</button>
          <button type="button" className="btn-ghost" onClick={() => library.exportCsv()}>CSV</button>
          <button type="button" className="btn-ghost" onClick={() => library.exportUrls()}>Links</button>
        </div>
        {progress && <p className="hint">{progress}</p>}
        <button type="button" className="btn-ghost" onClick={() => void library.verifyAll((done, total) => setProgress(`Verificando ${done} de ${total}`)).then((bad) => setProgress(bad ? `${bad} links indisponíveis.` : 'Todos os links responderam.'))}>Verificar links</button>
      </section>
      <section>
        <h2>Como o som funciona</h2>
        <p className="hint">No Brave, os Escudos bloqueiam anúncio e rastreador dentro do player do YouTube. O áudio com a tela apagada é confiável no próprio site do YouTube; num player incorporado, o Brave pode pausar. O Vitrola pede para continuar e publica os controles na sessão de mídia. {review} faixas ainda pedem uma olhada na confiança do vídeo.</p>
        <p className="hint">Espaço toca e pausa. Setas pulam 10 segundos.</p>
      </section>
      <section>
        <button type="button" className="btn-ghost danger" onClick={() => nav.confirm({ title: 'Apagar a discoteca deste aparelho?', body: 'Isso não apaga nada no YouTube nem no Spotify. Não tem volta.', ok: 'Apagar tudo', danger: true, run: () => void library.resetAll() })}>Apagar tudo deste aparelho</button>
      </section>
    </div>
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
        {sheet.name === 'track' && <TrackSheet id={sheet.id} />}
        {sheet.name === 'edit' && <EditSheet id={sheet.id} />}
        {sheet.name === 'add' && <AddSheet id={sheet.id} />}
        {sheet.name === 'sleep' && <SleepSheet />}
        {sheet.name === 'queue' && <><h2>Fila</h2><QueueSheet /></>}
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

function ImportSheet() {
  const { importText } = useLibrary()
  const [text, setText] = useState('')
  const [result, setResult] = useState('')
  const [busy, setBusy] = useState(false)
  async function run(value: string) {
    setBusy(true)
    const outcome = await importText(value)
    setResult(outcome.message || summary(outcome))
    setBusy(false)
  }
  return (
    <>
      <h2>Importar</h2>
      <p className="hint">Cole links, um JSON de faixas com youtubeId ou o backup do Vitrola.</p>
      <textarea className="field area" value={text} onChange={(event) => setText(event.target.value)} placeholder="https://youtu.be/… ou o arquivo JSON" aria-label="Conteúdo para importar" />
      <div className="row-tools">
        <button type="button" className="btn-ghost" onClick={() => void navigator.clipboard.readText().then(setText).catch(() => setResult('Não consegui ler a área de transferência. Cole no campo.'))}>Colar</button>
        <label className="btn-ghost">
          Arquivo
          <input type="file" accept=".json,.csv,.txt,application/json,text/plain" hidden onChange={(event) => {
            const file = event.target.files?.[0]
            if (!file) return
            void file.text().then((value) => { setText(value); return run(value) })
          }} />
        </label>
        <button type="button" className="btn-primary" disabled={busy || !text.trim()} onClick={() => void run(text)}>{busy ? 'Importando…' : 'Importar'}</button>
      </div>
      {result && <p className="hint">{result}</p>}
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
          <p>Esta faixa toca no player incorporado. Os Escudos bloqueiam anúncio aqui quando dá. Com a tela apagada, o caminho certo é “Tocar no YouTube”: a fila abre no próprio youtube.com, onde o Brave já continua o áudio. O player desta página pode pausar.</p>
          <p>O YouTube ignora setPlaybackQuality, suggestedQuality e o parâmetro vq. A qualidade Máxima, Alta ou Econômica só escolhe o arquivo quando há áudio direto. Aqui ela muda o tamanho do quadro, para baixar menos imagem. O bitrate do áudio continua o da rede e da conta. Na aba do YouTube, vale o ajuste da sua conta, não o deste app.</p>
        </>
      )}
    </>
  )
}

function TrackList({ tracks, ids, numbered = false }: { tracks: Track[]; ids?: string[]; numbered?: boolean }) {
  if (!tracks.length) return <p className="empty">Nada por aqui.</p>
  const playIds = ids ?? tracks.map((track) => track.id)
  return (
    <div className="stack">
      {tracks.map((track, index) => (
        <TrackRow key={`${track.id}-${index}`} track={track} index={numbered ? index + 1 : undefined} onPlay={() => engine.playIds(playIds, index)} />
      ))}
    </div>
  )
}

function Mosaic({ tracks }: { tracks: Track[] }) {
  const cells = tracks.slice(0, 4)
  return (
    <span className="mosaic" aria-hidden="true">
      {cells.map((track, index) => (
        <img key={`${track.id}-${index}`} src={track.thumbnail} alt="" crossOrigin="anonymous" />
      ))}
    </span>
  )
}

function paintStyle(paint: { a: string; b: string }): CSSProperties {
  return { '--pa': paint.a, '--pb': paint.b } as CSSProperties
}

function CoverCard({ track }: { track: Track }) {
  return (
    <button type="button" className="cover-card" onClick={() => engine.playIds([track.id], 0)}>
      <img src={track.thumbnail} alt="" crossOrigin="anonymous" />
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
