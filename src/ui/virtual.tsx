import { useEffect, useRef, useState, type ReactNode } from 'react'

const ROW = 84

export function VirtualRows({ count, render }: { count: number; render: (index: number) => ReactNode }) {
  const scroller = useRef<HTMLDivElement>(null)
  const [top, setTop] = useState(0)
  const [height, setHeight] = useState(640)
  useEffect(() => {
    const node = scroller.current
    if (!node) return
    const measure = () => setHeight(node.clientHeight || 640)
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(node)
    return () => observer.disconnect()
  }, [])
  const start = Math.max(0, Math.floor(top / ROW) - 6)
  const end = Math.min(count, Math.ceil((top + height) / ROW) + 6)
  const items = []
  for (let index = start; index < end; index++) items.push(index)
  return (
    <div className="virtual" ref={scroller} onScroll={(event) => setTop(event.currentTarget.scrollTop)}>
      <div style={{ height: count * ROW, position: 'relative' }}>
        {items.map((index) => (
          <div key={index} style={{ position: 'absolute', top: index * ROW, left: 0, right: 0, height: ROW }}>
            {render(index)}
          </div>
        ))}
      </div>
    </div>
  )
}
