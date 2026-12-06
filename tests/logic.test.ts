import { describe, expect, it } from 'vitest'
import { accentFromId, accentFromPixels, inkFor } from '../src/lib/color'
import { parseImport, toCsv, toJson, toUrlList } from '../src/lib/import-export'
import { coverCandidates, normalizeThumbnail, parsePlaylistId, parseVideoId, thumbnail } from '../src/lib/ids'
import { pickAudio, pickTracksFromPlaylistPayload } from '../src/lib/payload'
import { indexAfterEnd, indexAfterNext, indexAfterPrev, moveItem, shuffledAround } from '../src/lib/queue'
import { filterPlaylists, filterTracks, matchesQuery, sortTracks, trackIdsInNamedPlaylists } from '../src/lib/search'
import { migratePlays, recordPlay, topHomePlaylists, type PlayStore } from '../src/lib/plays'
import { sampleTracks } from '../src/lib/sample'
import biblioteca from '../src/data/biblioteca.json'
import { readSpotifyDump } from '../src/lib/spotify'
import { splitTitle } from '../src/lib/text'
import { lyricQuery } from '../src/lib/lyrics'
import { radioQueue } from '../src/lib/radio'
import { sortPlaylist } from '../src/lib/playlist-sort'
import { instanceOrder, resolveAudio, streamExpiry } from '../src/lib/streams'
import { formatTime, greeting } from '../src/lib/time'
import { clearReviewFlags, needsReview, normalizeSettings, qualityName, reviewIds } from '../src/types'
import { shouldPromptHandoff, watchChunk } from '../src/lib/youtube-handoff'
import { mergeCatalog, trackFromCatalog } from '../src/lib/catalog'
import { dedupeKey, mergeDuplicates } from '../src/lib/dedupe'
import { canonicalTitle } from '../src/lib/text'
import type { Track } from '../src/types'

describe('links do YouTube', () => {
  it('lê os formatos comuns de link', () => {
    expect(parseVideoId('djV11Xbc914')).toBe('djV11Xbc914')
    expect(parseVideoId('https://youtu.be/djV11Xbc914')).toBe('djV11Xbc914')
    expect(parseVideoId('https://www.youtube.com/watch?v=djV11Xbc914&t=12s')).toBe('djV11Xbc914')
    expect(parseVideoId('https://m.youtube.com/watch?v=oOg5VxrRTi0')).toBe('oOg5VxrRTi0')
    expect(parseVideoId('https://music.youtube.com/watch?v=5IsSpAOD6K8')).toBe('5IsSpAOD6K8')
    expect(parseVideoId('https://www.youtube.com/shorts/n3nPiBai66M')).toBe('n3nPiBai66M')
    expect(parseVideoId('https://www.youtube-nocookie.com/embed/SwYN7mTi6HM')).toBe('SwYN7mTi6HM')
    expect(parseVideoId('ouve isso https://youtu.be/lDK9QqIzhwk agora')).toBe('lDK9QqIzhwk')
    expect(parseVideoId('não é um link')).toBeNull()
  })

  it('separa playlist de vídeo', () => {
    expect(parsePlaylistId('https://www.youtube.com/playlist?list=PL1234567890abcdef')).toBe('PL1234567890abcdef')
    expect(parseVideoId('https://www.youtube.com/watch?v=djV11Xbc914&list=PL1234567890abcdef')).toBe('djV11Xbc914')
    expect(parsePlaylistId('https://www.youtube.com/watch?v=djV11Xbc914&list=PLcurto')).toBeNull()
  })
})

describe('títulos oficiais', () => {
  it('tira o sufixo de clipe e o VEVO', () => {
    expect(splitTitle('a-ha - Take On Me (Official Video) [4K]', 'a-ha')).toEqual({
      title: 'Take On Me',
      artist: 'a-ha',
    })
    expect(
      splitTitle('Tears For Fears - Everybody Wants To Rule The World (Official Music Video)', 'TearsForFearsVEVO'),
    ).toEqual({
      title: 'Everybody Wants To Rule The World',
      artist: 'Tears For Fears',
    })
    expect(splitTitle('Duran Duran - Hungry Like The Wolf', 'emimusic')).toEqual({
      title: 'Hungry Like The Wolf',
      artist: 'Duran Duran',
    })
  })
})

describe('fila', () => {
  it('avança, repete e volta como um tocador', () => {
    expect(indexAfterEnd(0, 3, 'off')).toBe(1)
    expect(indexAfterEnd(2, 3, 'off')).toBeNull()
    expect(indexAfterEnd(2, 3, 'all')).toBe(0)
    expect(indexAfterEnd(1, 3, 'one')).toBe(1)
    expect(indexAfterNext(2, 3, 'one')).toBeNull()
    expect(indexAfterNext(2, 3, 'all')).toBe(0)
    expect(indexAfterPrev(1, 3, 'off', 12)).toEqual({ index: 1, restart: true })
    expect(indexAfterPrev(1, 3, 'off', 1)).toEqual({ index: 0, restart: false })
    expect(indexAfterPrev(0, 3, 'all', 0)).toEqual({ index: 2, restart: false })
  })

  it('embaralha em volta da faixa atual e reordena', () => {
    const ids = ['a', 'b', 'c', 'd']
    const shuffled = shuffledAround(ids, 2, () => 0)
    expect(shuffled[0]).toBe('c')
    expect(shuffled).toHaveLength(4)
    expect(new Set(shuffled)).toEqual(new Set(ids))
    expect(moveItem(ids, 0, 2)).toEqual(['b', 'c', 'a', 'd'])
  })
})

describe('busca e ordem', () => {
  const tracks = sampleTracks()

  it('encontra por artista, gênero e ano sem acento', () => {
    expect(filterTracks(tracks, { query: 'a-ha' }).map((track) => track.title)).toEqual(['Take On Me'])
    expect(filterTracks(tracks, { query: 'new wave' })).toHaveLength(5)
    expect(filterTracks(tracks, { query: '1986', genre: 'Rock' }).map((track) => track.artist).sort()).toEqual([
      'Bon Jovi',
      'Europe',
    ])
    expect(filterTracks(tracks, { favorite: true })).toHaveLength(3)
  })

  it('ordena por título em português', () => {
    const titles = sortTracks(tracks, 'title').map((track) => track.title)
    expect(titles[0]).toBe('Every Breath You Take')
    expect(titles.at(-1)).toBe('The Final Countdown')
  })
})

describe('importação', () => {
  it('aceita lista, json e csv', () => {
    expect(parseImport('https://youtu.be/djV11Xbc914\nhttps://youtu.be/SwYN7mTi6HM')).toEqual({
      kind: 'videos',
      ids: ['djV11Xbc914', 'SwYN7mTi6HM'],
    })
    expect(parseImport('https://www.youtube.com/playlist?list=PL1234567890abcdef')).toEqual({
      kind: 'playlist',
      playlistId: 'PL1234567890abcdef',
    })
    const json = parseImport(JSON.stringify(['https://youtu.be/n3nPiBai66M']))
    expect(json).toEqual({ kind: 'videos', ids: ['n3nPiBai66M'] })
    const bundle = parseImport(
      JSON.stringify({
        app: 'vitrola',
        tracks: [{ id: 'djV11Xbc914', title: 'Take On Me', artist: 'a-ha', tags: ['anos 80'] }],
        playlists: [{ name: 'Casa', trackIds: ['djV11Xbc914'] }],
      }),
    )
    expect(bundle.kind).toBe('bundle')
    const csv = parseImport('url,title,artist,album,genre,tags,favorite\nhttps://youtu.be/9jK-NcRmVcw,The Final Countdown,Europe,The Final Countdown,Rock,anos 80|1986,sim')
    expect(csv.kind).toBe('bundle')
    if (csv.kind === 'bundle') {
      expect(csv.tracks[0]).toMatchObject({ id: '9jK-NcRmVcw', artist: 'Europe', favorite: true, tags: ['anos 80', '1986'] })
    }
  })

  it('exporta e reimporta sem perder a faixa', () => {
    const tracks = sampleTracks().slice(0, 1)
    const again = parseImport(toJson(tracks, []))
    expect(again.kind).toBe('bundle')
    const csv = parseImport(toCsv(tracks))
    expect(csv.kind).toBe('bundle')
    expect(toUrlList(tracks)).toContain('watch?v=djV11Xbc914')
  })
})

describe('áudio de instância', () => {
  it('escolhe o bitrate pelo nível e lê playlist', () => {
    const streams = {
      audioStreams: [
        { url: 'https://cdn.example/a', mimeType: 'audio/webm', bitrate: 160000 },
        { url: 'https://cdn.example/b', mimeType: 'audio/mp4', bitrate: 140000 },
        { url: 'https://cdn.example/c', mimeType: 'audio/webm', bitrate: 50000 },
      ],
    }
    expect(pickAudio(streams, 'max')?.url).toBe('https://cdn.example/a')
    expect(pickAudio(streams, 'high')?.url).toBe('https://cdn.example/b')
    expect(pickAudio(streams, 'eco')?.url).toBe('https://cdn.example/c')
    expect(pickAudio(streams)?.url).toBe('https://cdn.example/a')
    expect(
      pickAudio({
        audioStreams: [
          { url: 'https://cdn.example/aac', mimeType: 'audio/mp4', bitrate: 160000 },
          { url: 'https://cdn.example/opus', mimeType: 'audio/webm; codecs=opus', bitrate: 160000 },
        ],
      })?.url,
    ).toBe('https://cdn.example/opus')
    expect(normalizeSettings({ theme: 'dark', apiKey: '', streamBase: '' }).quality).toBe('max')
    expect(qualityName({ quality: 'high', saveData: false })).toBe('alta')
    expect(qualityName({ quality: 'max', saveData: true })).toBe('economia de dados')
    const fromInv = pickAudio({
      adaptiveFormats: [
        { type: 'video/mp4', url: 'https://cdn.example/v', bitrate: 800000 },
        { type: 'audio/mp4; codecs="mp4a.40.2"', url: 'https://cdn.example/c', bitrate: 128000 },
      ],
    })
    expect(fromInv?.url).toBe('https://cdn.example/c')
    expect(
      pickTracksFromPlaylistPayload({
        videos: [{ videoId: 'djV11Xbc914', title: 'a-ha - Take On Me (Official Video)', author: 'a-ha' }],
      }),
    ).toEqual([{ id: 'djV11Xbc914', title: 'Take On Me', artist: 'a-ha' }])
  })
})

describe('saudação no horário local', () => {
  it('usa a hora do relógio recebido, não um fuso fixo', () => {
    expect(greeting(new Date(2026, 11, 5, 15, 30))).toBe('Boa tarde')
    expect(greeting(new Date(2026, 11, 5, 9, 0))).toBe('Bom dia')
    expect(greeting(new Date(2026, 11, 5, 19, 45))).toBe('Boa noite')
    expect(greeting(new Date(2026, 11, 5, 2, 15))).toBe('Boa noite')
    expect(greeting(new Date(2026, 11, 5, 11, 59))).toBe('Bom dia')
    expect(greeting(new Date(2026, 11, 5, 12, 0))).toBe('Boa tarde')
    expect(greeting(new Date(2026, 11, 5, 18, 0))).toBe('Boa noite')
  })
})

describe('contagem para rever', () => {
  it('conta cada vídeo uma vez e não conta a Lanterna repetida', () => {
    const library = readSpotifyDump(biblioteca)
    expect(library).not.toBeNull()
    const tracks = library!.tracks
    const aline = library!.groups.find((group) => group.name === 'Aline')!
    const audio = library!.groups.find((group) => group.name === 'Audiofilia')!
    const lanterna = aline.trackIds.filter((id) => id === '43605EPCr6E')
    expect(lanterna).toHaveLength(2)
    expect(needsReview(tracks.find((track) => track.id === '43605EPCr6E')!)).toBe(false)
    const total = reviewIds(tracks)
    const inAline = reviewIds(tracks, aline.trackIds)
    const inAudio = reviewIds(tracks, audio.trackIds)
    expect(total).toHaveLength(17)
    expect(inAline).toHaveLength(8)
    expect(inAudio).toHaveLength(9)
    expect(new Set([...inAline, ...inAudio]).size).toBe(17)
    expect(inAline.filter((id) => id === '43605EPCr6E')).toHaveLength(0)
  })
})

describe('fila no YouTube', () => {
  it('monta watch_videos em levas de 50 a partir da faixa atual', () => {
    const ids = Array.from({ length: 120 }, (_, index) => `vid${String(index).padStart(8, '0')}11`.slice(0, 11))
    const chunk = watchChunk(ids, 40)
    expect(chunk.ids).toHaveLength(50)
    expect(chunk.ids[0]).toBe(ids[40])
    expect(chunk.end).toBe(90)
    expect(chunk.url).toMatch(/^https:\/\/www\.youtube\.com\/watch_videos\?video_ids=/)
    expect(chunk.url).toContain(ids[40]!)
    expect(chunk.url).not.toContain(ids[90]!)
    expect(watchChunk([], 0).url).toBeNull()
  })

  it('só pergunta onde parou depois que a aba do YouTube cobriu o app', () => {
    expect(shouldPromptHandoff(true, false, true)).toBe(false)
    expect(shouldPromptHandoff(true, true, false)).toBe(false)
    expect(shouldPromptHandoff(true, true, true)).toBe(true)
    expect(shouldPromptHandoff(false, true, true)).toBe(false)
  })
})

describe('cor e tempo', () => {
  it('formata duração e deriva uma cor da capa', () => {
    expect(formatTime(65)).toBe('1:05')
    expect(formatTime(3661)).toBe('1:01:01')
    expect(formatTime(null)).toBe('–:––')
    const red = new Uint8ClampedArray([220, 30, 40, 255, 210, 20, 30, 255])
    const accent = accentFromPixels(red)
    expect(accent).toMatch(/^#[0-9a-f]{6}$/)
    expect(inkFor(accent!)).toBe('#fff8f5')
    expect(accentFromId('djV11Xbc914')).toMatch(/^#/)
  })
})

describe('biblioteca do Raphael', () => {
  const dump = readSpotifyDump(biblioteca)

  it('aceita o JSON real e mantém as duas playlists na ordem', () => {
    expect(dump).not.toBeNull()
    expect(dump!.tracks).toHaveLength(199)
    const audio = dump!.groups.find((group) => group.name === 'Audiofilia')
    const aline = dump!.groups.find((group) => group.name === 'Aline')
    expect(audio?.trackIds).toHaveLength(100)
    expect(aline?.trackIds).toHaveLength(100)
    expect(audio?.trackIds[0]).toBe('8taqa6KZwyQ')
    expect(aline?.trackIds.filter((id) => id === '43605EPCr6E')).toHaveLength(2)
    const low = dump!.tracks.filter((track) => track.confidence === 'baixa')
    const mid = dump!.tracks.filter((track) => track.confidence === 'media')
    expect(low).toHaveLength(3)
    expect(mid).toHaveLength(14)
    expect([...low, ...mid].every((track) => track.alternative)).toBe(true)
    expect(low.find((track) => track.artist === 'Vangelis')?.alternative?.id).toBe('lJaHCROuLQA')
  })

  it('reimporta o mesmo texto sem perder o formato', () => {
    const plan = parseImport(JSON.stringify(biblioteca))
    expect(plan.kind).toBe('spotify')
    if (plan.kind === 'spotify') expect(plan.groups.map((group) => group.name).sort()).toEqual(['Aline', 'Audiofilia'])
  })
})

describe('áudio, letra e rádio', () => {
  it('limpa o título antes de pedir a letra', () => {
    expect(lyricQuery('Tocando Em Frente (Remastered)', 'Almir Sater feat. Alguém')).toEqual({
      title: 'Tocando Em Frente',
      artist: 'Almir Sater',
    })
    expect(lyricQuery('Wave - Live', 'Tom Jobim')).toEqual({ title: 'Wave', artist: 'Tom Jobim' })
  })

  it('a quarta instância lenta responde antes de 4s', async () => {
    const original = globalThis.fetch
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      if (init?.signal?.aborted) throw new DOMException('aborted', 'AbortError')
      if (/hang-[123]/.test(url)) {
        await new Promise((resolve, reject) => {
          const timer = setTimeout(resolve, 20000)
          init?.signal?.addEventListener('abort', () => {
            clearTimeout(timer)
            reject(new DOMException('aborted', 'AbortError'))
          })
        })
      }
      if (url.includes('hang-4')) {
        return new Response(JSON.stringify({
          adaptiveFormats: [{ type: 'audio/mp4', url: 'https://cdn.example/ok.m4a?expire=2000000000', bitrate: 160000 }],
        }), { status: 200, headers: { 'content-type': 'application/json' } })
      }
      return new Response('no', { status: 404 })
    }) as typeof fetch
    const started = Date.now()
    const found = await resolveAudio('abc12345678', 'max', [
      'https://hang-1.example',
      'https://hang-2.example',
      'https://hang-3.example',
      'https://hang-4.example',
    ])
    const elapsed = Date.now() - started
    globalThis.fetch = original
    expect(found?.url).toContain('ok.m4a')
    expect(elapsed).toBeLessThan(4000)
    expect(streamExpiry('https://cdn.example/a.m4a?expire=2000000000')).toBe(2000000000 * 1000 - 20000)
  }, 8000)

  it('ordena as instâncias com a que já respondeu na frente', () => {
    expect(instanceOrder('https://minha.exemplo', ['https://eu.yt.chocolatemoo53.com'])[0]).toBe('https://minha.exemplo')
    expect(instanceOrder('', [])[0]).toBe('https://eu.yt.chocolatemoo53.com')
  })

  it('monta o rádio com o artista, os parecidos e a playlist, sem esvaziar', () => {
    const tracks = [
      { id: 'a', artist: 'Almir Sater', title: 'Agora', playCount: 2, genre: 'Sertanejo', favorite: false },
      { id: 'b', artist: 'Almir Sater, Continental', title: 'Depois', playCount: 5, genre: '', favorite: false },
      { id: 'c', artist: 'Renato Teixeira', title: 'Outra', playCount: 1, genre: '', favorite: true },
      { id: 'd', artist: 'Outro', title: 'Vizinha', playCount: 0, genre: 'Sertanejo', favorite: false },
      { id: 'e', artist: 'Longe Demais', title: 'Nada', playCount: 9, genre: 'Rock', favorite: false },
    ] as Track[]
    const station = radioQueue(tracks, 'a', ['Renato Teixeira'], ['a', 'd'])
    expect(station.ids[0]).toBe('a')
    expect(station.artist).toBe('Almir Sater')
    expect(station.ids).toEqual(expect.arrayContaining(['b', 'c', 'd']))
    expect(station.ids).not.toContain('e')
    expect(new Set(station.ids).size).toBe(station.ids.length)
  })

  it('com uma música só do artista, ainda puxa o resto da discoteca', () => {
    const tracks = [
      { id: 'a', artist: 'Só Ele', title: 'Uma', playCount: 0, genre: '', favorite: false },
      { id: 'z', artist: 'Outra Pessoa', title: 'Mais', playCount: 4, genre: 'MPB', favorite: true },
    ] as Track[]
    const station = radioQueue(tracks, 'a')
    expect(station.ids).toEqual(['a', 'z'])
  })

  it('não passa de 50 faixas e mantém a atual na frente', () => {
    const tracks = Array.from({ length: 80 }, (_, i) => ({
      id: `t${i}`,
      artist: 'Almir Sater',
      title: `Faixa ${i}`,
      playCount: i,
      genre: '',
      favorite: false,
    })) as Track[]
    const station = radioQueue(tracks, 't0')
    expect(station.ids).toHaveLength(50)
    expect(station.ids[0]).toBe('t0')
  })

  it('ordena a playlist sem perder a ordem original', () => {
    const tracks = [
      { id: 'b', title: 'Bola', artist: 'Zeca', album: 'Dois', addedAt: 2, playCount: 1 },
      { id: 'a', title: 'Água', artist: 'Ana', album: 'Um', addedAt: 1, playCount: 4 },
    ] as Track[]
    expect(sortPlaylist(tracks, 'original', 'asc').map((track) => track.id)).toEqual(['b', 'a'])
    expect(sortPlaylist(tracks, 'title', 'asc').map((track) => track.id)).toEqual(['a', 'b'])
    expect(sortPlaylist(tracks, 'plays', 'desc').map((track) => track.id)).toEqual(['a', 'b'])
  })

  it('separa mais tocadas e nunca tocadas', () => {
    const tracks = [
      { id: 'a', title: 'A', artist: 'Z', playCount: 3, favorite: false, tags: [], genre: '', album: '', youtubeTitle: '', youtubeChannel: '' },
      { id: 'b', title: 'B', artist: 'Z', playCount: 0, favorite: false, tags: [], genre: '', album: '', youtubeTitle: '', youtubeChannel: '' },
    ] as Track[]
    expect(filterTracks(tracks, { plays: 'top' }).map((track) => track.id)).toEqual(['a'])
    expect(filterTracks(tracks, { plays: 'never' }).map((track) => track.id)).toEqual(['b'])
  })
})

describe('amostra', () => {
  it('traz dez clipes oficiais dos anos 80', () => {
    const tracks = sampleTracks()
    expect(tracks).toHaveLength(10)
    expect(new Set(tracks.map((track) => track.id)).size).toBe(10)
    expect(tracks.every((track) => track.sample && track.url.includes('watch?v='))).toBe(true)
    const genres = new Set(tracks.map((track: Track) => track.genre))
    expect(genres.has('New wave')).toBe(true)
    expect(genres.has('Rock')).toBe(true)
  })
})

describe('capas após salvar e reabrir', () => {
  it('deriva a capa do id quando o arquivo não tem o campo', () => {
    expect(normalizeThumbnail('djV11Xbc914')).toBe(thumbnail('djV11Xbc914'))
    expect(normalizeThumbnail('djV11Xbc914', '')).toBe(thumbnail('djV11Xbc914'))
    expect(normalizeThumbnail('djV11Xbc914', 'blob:https://vitrola/1')).toBe(thumbnail('djV11Xbc914'))
    const urls = coverCandidates('djV11Xbc914')
    expect(urls[0]).toBe('https://i.ytimg.com/vi/djV11Xbc914/hqdefault.jpg')
    expect(urls).toContain('https://i.ytimg.com/vi/djV11Xbc914/mqdefault.jpg')
    expect(urls).toContain('https://i.ytimg.com/vi/djV11Xbc914/default.jpg')
  })

  it('reimporta backup antigo, youtubeId e JSON vazio ou quebrado', () => {
    const oldFile = parseImport(JSON.stringify({
      app: 'vitrola',
      tracks: [{ id: 'djV11Xbc914', title: 'Take On Me', artist: 'a-ha' }],
      playlists: [],
    }))
    expect(oldFile.kind).toBe('bundle')
    if (oldFile.kind === 'bundle') {
      expect(oldFile.tracks[0]?.thumbnail).toBe('https://i.ytimg.com/vi/djV11Xbc914/hqdefault.jpg')
    }
    const catalog = parseImport(JSON.stringify([{ youtubeId: 'n3nPiBai66M', title: 'Africa', artist: 'Toto' }]))
    expect(catalog.kind).toBe('spotify')
    if (catalog.kind === 'spotify') {
      expect(catalog.tracks[0]?.id).toBe('n3nPiBai66M')
      expect(catalog.tracks[0]?.thumbnail).toBe('https://i.ytimg.com/vi/n3nPiBai66M/hqdefault.jpg')
    }
    const exported = JSON.parse(toJson(sampleTracks().slice(0, 1), []))
    expect(exported.version).toBe(2)
    expect(exported.tracks[0].thumbnail).toBe('https://i.ytimg.com/vi/djV11Xbc914/hqdefault.jpg')
    const again = parseImport(JSON.stringify({
      app: 'vitrola',
      tracks: [{ id: 'djV11Xbc914', title: 'Take On Me', artist: 'a-ha', thumbnail: '' }],
    }))
    if (again.kind === 'bundle') expect(again.tracks[0]?.thumbnail).toContain('hqdefault')
    expect(parseImport('{').kind).toBe('empty')
    expect(parseImport('isso não é uma lista de músicas').kind).toBe('empty')
    expect(parseImport('{"tracks":[null,{}]}').kind).toBe('empty')
  })
})


describe('catálogo embutido', () => {
  it('entra no aparelho vazio e não sobrescreve faixa já salva', () => {
    const catalog = {
      revision: 2,
      tracks: [
        { id: 'djV11Xbc914', title: 'Take On Me', artist: 'a-ha' },
        { id: 'n3nPiBai66M', title: 'Africa', artist: 'Toto' },
      ],
      playlists: [{ name: 'Casa', trackIds: ['djV11Xbc914', 'n3nPiBai66M'] }],
    }
    const empty = mergeCatalog([], [], catalog, 0)
    expect(empty.addedTracks).toBe(2)
    expect(empty.playlists[0]?.trackIds).toEqual(['djV11Xbc914', 'n3nPiBai66M'])
    expect(empty.tracks[0]?.thumbnail).toBe('https://i.ytimg.com/vi/djV11Xbc914/hqdefault.jpg')
    const existing = [trackFromCatalog({ id: 'djV11Xbc914', title: 'Título que eu editei', artist: 'a-ha' }, 1)]
    const again = mergeCatalog(existing, [], catalog, 0)
    expect(again.addedTracks).toBe(1)
    expect(again.tracks.find((track) => track.id === 'djV11Xbc914')?.title).toBe('Título que eu editei')
    const skip = mergeCatalog(again.tracks, again.playlists, catalog, 2)
    expect(skip.applied).toBe(false)
    expect(skip.addedTracks).toBe(0)
  })
})


describe('buscador de playlists', () => {
  const lists = [
    { name: "(,1920's ,1930's ,1940's),Torch Singers..." },
    { name: 'Top Sertanejo Clássico' },
    { name: 'Audiofilia' },
    { name: 'Aline' },
    { name: 'Café com Jazz' },
    { name: 'ERA — Divano' },
  ]

  it('ignora acento, maiúscula, pontuação e a ordem das palavras', () => {
    expect(filterPlaylists(lists, 'top sertanejo').map((item) => item.name)).toEqual(['Top Sertanejo Clássico'])
    expect(filterPlaylists(lists, 'sertanejo top').map((item) => item.name)).toEqual(['Top Sertanejo Clássico'])
    expect(filterPlaylists(lists, 'AUDIOFILIA').map((item) => item.name)).toEqual(['Audiofilia'])
    expect(filterPlaylists(lists, 'audiofilia').map((item) => item.name)).toEqual(['Audiofilia'])
    expect(filterPlaylists(lists, '1940').map((item) => item.name)).toEqual(["(,1920's ,1930's ,1940's),Torch Singers..."])
    expect(filterPlaylists(lists, "1940's").map((item) => item.name)).toEqual(["(,1920's ,1930's ,1940's),Torch Singers..."])
    expect(filterPlaylists(lists, 'cafe').map((item) => item.name)).toEqual(['Café com Jazz'])
    expect(filterPlaylists(lists, 'divano').map((item) => item.name)).toEqual(['ERA — Divano'])
    expect(filterPlaylists(lists, 'era divano').map((item) => item.name)).toEqual(['ERA — Divano'])
    expect(filterPlaylists(lists, 'divano era').map((item) => item.name)).toEqual(['ERA — Divano'])
    expect(filterPlaylists(lists, 'sert').map((item) => item.name)).toEqual(['Top Sertanejo Clássico'])
    expect(filterPlaylists(lists, 'xyzzy')).toEqual([])
    expect(filterPlaylists(lists, '   ')).toHaveLength(lists.length)
  })

  it('usa o mesmo critério nas faixas', () => {
    const tracks = sampleTracks()
    expect(matchesQuery('cafe', 'Café com Jazz')).toBe(true)
    expect(matchesQuery('a-ha', 'a-ha')).toBe(true)
    expect(filterTracks(tracks, { query: 'a-ha' }).map((track) => track.title)).toEqual(['Take On Me'])
    expect(filterTracks(tracks, { query: 'take on' }).map((track) => track.title)).toEqual(['Take On Me'])
    expect(filterTracks(tracks, { query: 'me take' }).map((track) => track.title)).toEqual(['Take On Me'])
    const withYear = { ...tracks[0], title: "Torch Singers 1940's", artist: 'Vários' }
    expect(filterTracks([withYear], { query: '1940' }).map((track) => track.title)).toEqual(["Torch Singers 1940's"])
  })
})

describe('playlists da capa e histórico de toques', () => {
  function mem(): PlayStore {
    const data = new Map<string, string>()
    return {
      getItem: (key) => data.get(key) ?? null,
      setItem: (key, value) => {
        data.set(key, value)
      },
    }
  }

  function lists() {
    return [
      { name: 'Pequena', trackIds: ['a'] },
      { name: 'Audiofilia', trackIds: ['a', 'b', 'c', 'd', 'e'] },
      { name: 'Aline', trackIds: ['f', 'g', 'h'] },
      { name: 'Top Sertanejo Clássico', trackIds: ['i', 'j', 'k', 'l'] },
      { name: 'Outra', trackIds: ['m'] },
    ]
  }

  function track(id: string, playCount = 0): Track {
    const [base] = sampleTracks()
    return { ...base, id, playCount, lastPlayedAt: playCount ? 1 : null, title: id, url: `https://www.youtube.com/watch?v=${id}`, thumbnail: '' }
  }

  it('sem histórico mostra Audiofilia, Aline e a maior seguinte', () => {
    const tracks = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j', 'k', 'l', 'm'].map((id) => track(id, 0))
    expect(topHomePlaylists(lists(), tracks).map((item) => item.name)).toEqual([
      'Audiofilia',
      'Aline',
      'Top Sertanejo Clássico',
    ])
  })

  it('com toques ranqueia pela soma das reproduções da playlist', () => {
    const tracks = [
      track('a', 1),
      track('b', 0),
      track('c', 0),
      track('d', 0),
      track('e', 0),
      track('f', 10),
      track('g', 0),
      track('h', 0),
      track('i', 4),
      track('j', 4),
      track('k', 0),
      track('l', 0),
      track('m', 20),
    ]
    expect(topHomePlaylists(lists(), tracks).map((item) => item.name)).toEqual(['Outra', 'Aline', 'Top Sertanejo Clássico'])
  })

  it('migra toques entre o aparelho e o armazenamento local', () => {
    const store = mem()
    const fromDisk = [track('a', 2), track('b', 0)]
    recordPlay('b', 5, 99, store)
    const first = migratePlays(fromDisk, store)
    expect(first.tracks.map((item) => [item.id, item.playCount])).toEqual([
      ['a', 2],
      ['b', 5],
    ])
    expect(first.patched.map((item) => item.id)).toEqual(['b'])
    const second = migratePlays([track('a', 0), track('b', 0)], store)
    expect(second.tracks.map((item) => item.playCount)).toEqual([2, 5])
  })
})


describe('filtro de faixas pelo nome da playlist', () => {
  it('traz as faixas da playlist mesmo quando o título não tem o termo', () => {
    const tracks = sampleTracks()
    const playlists = [
      { name: 'Aline', trackIds: [tracks[1]!.id] },
      { name: 'Top Sertanejo Clássico', trackIds: [tracks[2]!.id, tracks[3]!.id] },
    ]
    const aline = trackIdsInNamedPlaylists(playlists, 'aline')
    expect([...aline]).toEqual([tracks[1]!.id])
    expect(filterTracks(tracks, { query: 'aline', alsoIds: aline }).map((track) => track.id)).toEqual([tracks[1]!.id])
    const sert = trackIdsInNamedPlaylists(playlists, 'top sertanejo')
    const sertanejoTop = trackIdsInNamedPlaylists(playlists, 'sertanejo top')
    expect(sert).toEqual(sertanejoTop)
    expect(filterTracks(tracks, { query: 'top sertanejo', alsoIds: sert }).map((track) => track.id).sort()).toEqual(
      [tracks[2]!.id, tracks[3]!.id].sort(),
    )
  })
})

describe('limpeza das flags para rever', () => {
  it('marca como vistas as faixas antigas com confiança média ou baixa e deixa as outras como estão', () => {
    const tracks = sampleTracks()
    const flagged = [
      { ...tracks[0]!, reviewed: false, confidence: 'baixa' as const },
      { ...tracks[1]!, reviewed: false, confidence: 'media' as const },
      { ...tracks[2]!, reviewed: false, confidence: 'alta' as const },
      { ...tracks[3]!, reviewed: true, confidence: 'alta' as const },
    ]
    const { tracks: cleaned, patched } = clearReviewFlags(flagged)
    expect(patched.map((track) => track.id)).toEqual([tracks[0]!.id, tracks[1]!.id])
    expect(cleaned[0]!.reviewed).toBe(true)
    expect(cleaned[0]!.confidence).toBe('alta')
    expect(cleaned[1]!.reviewed).toBe(true)
    expect(cleaned[1]!.confidence).toBe('alta')
    expect(cleaned[2]!.reviewed).toBe(false)
    expect(cleaned[2]!.confidence).toBe('alta')
    expect(cleaned.every((track) => !needsReview(track))).toBe(true)
    expect(reviewIds(cleaned)).toEqual([])
  })
})


describe('deduplicação da discoteca', () => {
  it('ignora só tags de remaster, clipe oficial, letra e HD, e não mistura rádio ou ao vivo', () => {
    expect(canonicalTitle('Roundabout - 2008 Remaster')).toBe('Roundabout')
    expect(canonicalTitle('Starman (2012 Remaster)')).toBe('Starman')
    expect(canonicalTitle('Take On Me (Official Video)')).toBe('Take On Me')
    expect(canonicalTitle('Africa (Lyric Video) [HD]')).toBe('Africa')
    expect(canonicalTitle('Take On Me - Radio Edit')).toBe('Take On Me - Radio Edit')
    expect(canonicalTitle('Linda Juventude (Ao Vivo)')).toBe('Linda Juventude (Ao Vivo)')
    expect(dedupeKey('14 Bis', 'Linda Juventude')).toBe(dedupeKey('14 bis', 'Linda Juventude (Official Video)'))
  })

  it('junta Linda Juventude no vídeo oficial e remapeia playlists, favoritas e toques', () => {
    const official = { ...sampleTracks()[0]!, id: 'h5SBsQBIixM', title: 'Linda Juventude', artist: '14 Bis', album: 'Além Paraíso', officialChannel: true, favorite: false, playCount: 0, lastPlayedAt: null, youtubeChannel: '14 Bis - Topic' }
    const copy = { ...sampleTracks()[1]!, id: 'QsZ505ZRYmw', title: 'Linda Juventude', artist: '14 Bis', album: 'Além Paraíso', officialChannel: false, favorite: true, playCount: 3, lastPlayedAt: 10, youtubeChannel: 'Flavio Venturini Oficial', spotifyUrl: 'https://open.spotify.com/track/x' }
    const lists = [
      { id: 'a', name: 'Aline', trackIds: ['h5SBsQBIixM', 'other'] },
      { id: 'b', name: 'Mistas', trackIds: ['QsZ505ZRYmw', 'h5SBsQBIixM'] },
    ]
    const result = mergeDuplicates([official, copy], lists)
    expect(result.mergedTracks).toBe(1)
    expect(result.tracks).toHaveLength(1)
    expect(result.tracks[0]!.id).toBe('QsZ505ZRYmw')
    expect(result.tracks[0]!.favorite).toBe(true)
    expect(result.tracks[0]!.playCount).toBe(3)
    expect(result.tracks[0]!.spotifyUrl).toBe('https://open.spotify.com/track/x')
    expect(result.playlists[0]!.trackIds).toEqual(['h5SBsQBIixM', 'other'].map((id) => (id === 'h5SBsQBIixM' ? 'QsZ505ZRYmw' : id)))
    expect(result.playlists[1]!.trackIds).toEqual(['QsZ505ZRYmw'])
    expect(result.droppedIds).toEqual(['h5SBsQBIixM'])
  })

  it('sem histórico prefere o canal oficial e a faixa que está em mais playlists', () => {
    const official = { id: 'off1', title: 'Africa', artist: 'TOTO', officialChannel: true, playCount: 0, favorite: false, youtubeChannel: 'TotoVEVO' }
    const fan = { id: 'fan1', title: 'Africa', artist: 'TOTO', officialChannel: false, playCount: 0, favorite: false, youtubeChannel: 'Nielson Lucas' }
    const result = mergeDuplicates([fan, official], [{ trackIds: ['off1', 'fan1'] }, { trackIds: ['off1'] }])
    expect(result.tracks.map((track) => track.id)).toEqual(['off1'])
    expect(result.droppedIds).toEqual(['fan1'])
  })
})
