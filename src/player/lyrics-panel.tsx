import { useEffect, useState } from 'react'
import { fetchLyrics, type LyricResult } from '../lib/lyrics'

export function LyricsPanel({ title, artist, duration, onClose }: { title: string; artist: string; duration: number; onClose: () => void }) {
  const [result, setResult] = useState<LyricResult | { state: 'loading' }>({ state: 'loading' })
  useEffect(() => {
    const controller = new AbortController()
    setResult({ state: 'loading' })
    void fetchLyrics(artist, title, duration, controller.signal).then((next) => {
      if (!controller.signal.aborted) setResult(next)
    })
    return () => controller.abort()
  }, [artist, title, duration])
  const query = encodeURIComponent(`${artist} ${title} letra`)
  return (
    <div className="lyrics" data-lyrics>
      <header>
        <strong>Letra</strong>
        <button type="button" onClick={onClose} aria-label="Fechar letra">Fechar</button>
      </header>
      {result.state === 'loading' && <p>Buscando a letra…</p>}
      {result.state === 'found' && result.instrumental && !result.text && <p>Esta faixa está marcada como instrumental.</p>}
      {result.state === 'found' && result.text && <pre>{result.text}</pre>}
      {result.state === 'missing' && (
        <p>
          Letra não encontrada.{' '}
          <a href={`https://www.google.com/search?q=${query}`} target="_blank" rel="noreferrer">Buscar no Google</a>
        </p>
      )}
      {result.state === 'error' && <p>Sem rede para buscar a letra. Se ela já foi aberta neste aparelho, aparece aqui mesmo offline.</p>}
    </div>
  )
}
