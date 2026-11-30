import { useLayoutEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'

// Something laid out at a fixed width — the A4 sheet — shown whole on a screen
// narrower than it: scaled down as a picture is, instead of squeezed until its
// heading wraps a word to a line and its table runs off the side. Never scaled
// up, and never when printing (print.css puts .fit-width back to its own size).
export default function FitToWidth({ width, children }: { width: number; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null)
  const [room, setRoom] = useState(width)
  useLayoutEffect(() => {
    const el = box.current
    if (!el) return
    setRoom(el.clientWidth || width)
    if (typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(([entry]) => setRoom(entry.contentRect.width || width))
    ro.observe(el)
    return () => ro.disconnect()
  }, [width])
  const zoom = Math.min(1, room / width)
  return (
    <div ref={box} className="w-full">
      <div className="fit-width mx-auto" style={{ width, zoom }}>{children}</div>
    </div>
  )
}
