import { useEffect, useMemo, useState } from 'react'
import { coverCandidates } from '../lib/ids'

export function Cover({
  id,
  src,
  alt = '',
  className,
}: {
  id: string
  src?: string | null
  alt?: string
  className?: string
}) {
  const urls = useMemo(() => coverCandidates(id, src), [id, src])
  const [index, setIndex] = useState(0)
  useEffect(() => {
    setIndex(0)
  }, [id, src])
  const url = urls[index]
  if (!url) return <span className={`cover-ph ${className ?? ''}`.trim()} aria-hidden="true" />
  return (
    <img
      className={className}
      src={url}
      alt={alt}
      draggable={false}
      onError={() => setIndex((current) => current + 1)}
    />
  )
}
