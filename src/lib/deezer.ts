type DeezerArtist = { id: number; name: string }

export async function relatedArtists(name: string): Promise<string[]> {
  const found = await jsonp<{ data?: DeezerArtist[] }>(
    `https://api.deezer.com/search/artist?q=${encodeURIComponent(name)}&limit=1`,
  )
  const id = found?.data?.[0]?.id
  if (!id) return []
  const related = await jsonp<{ data?: DeezerArtist[] }>(`https://api.deezer.com/artist/${id}/related?limit=8`)
  return (related?.data ?? []).map((artist) => artist.name).filter(Boolean)
}

function jsonp<T>(url: string): Promise<T | null> {
  return new Promise((resolve) => {
    const callback = `vitrola_${Math.random().toString(36).slice(2)}`
    const script = document.createElement('script')
    const timer = window.setTimeout(done, 8000)
    const host = window as unknown as Record<string, (data: T) => void>
    function done(data?: T) {
      window.clearTimeout(timer)
      delete host[callback]
      script.remove()
      resolve(data ?? null)
    }
    host[callback] = (data) => done(data)
    script.src = `${url}${url.includes('?') ? '&' : '?'}output=jsonp&callback=${callback}`
    script.onerror = () => done()
    document.head.appendChild(script)
  })
}
