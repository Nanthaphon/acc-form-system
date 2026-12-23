import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { Dispatch, SetStateAction } from 'react'
import { cameBack } from './navAction'

// Where a list was left: its filters, the page it was on, which lines were
// folded open and how far down it was scrolled. Opening a document from the
// list and pressing กลับ rebuilt the list from nothing — page 1, no filters,
// top of the page — and the line being looked for had to be found again.
//
// Kept in sessionStorage, so it belongs to this tab and goes with it. It is
// only put back when the person CAME BACK to the list (navAction): arriving
// from the menu starts clean, as it always has, and the first change they make
// replaces whatever was kept.
const NS = 'view:'

function read(key: string): unknown {
  try {
    const raw = sessionStorage.getItem(NS + key)
    return raw === null ? undefined : JSON.parse(raw)
  } catch { return undefined }   // blocked storage, or something that is not JSON
}
function write(key: string, value: unknown): void {
  try { sessionStorage.setItem(NS + key, JSON.stringify(value)) } catch { /* only a convenience */ }
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

// What was kept, trusted only as far as it still has the shape the code expects:
// a kept filter object is laid over the defaults, so a filter added since is not
// missing from it; anything of the wrong kind is dropped for the default.
function revive<T>(initial: T, saved: unknown): T {
  if (saved === undefined) return initial
  if (isObject(initial)) return isObject(saved) ? ({ ...initial, ...saved } as T) : initial
  if (Array.isArray(initial)) return Array.isArray(saved) ? (saved as T) : initial
  return typeof saved === typeof initial ? (saved as T) : initial
}

// useState that remembers. `key` null turns the memory off.
export function useRememberedState<T>(key: string | null, initial: T): [T, Dispatch<SetStateAction<T>>] {
  const [value, setValue] = useState<T>(() => (key && cameBack() ? revive(initial, read(key)) : initial))
  useEffect(() => { if (key) write(key, value) }, [key, value])
  return [value, setValue]
}

// Puts the page back where it was scrolled, once `ready` — the lines are on the
// screen to scroll to — and keeps track of where it is scrolled meanwhile.
export function useRememberedScroll(key: string, ready: boolean): void {
  const slot = `${key}:scroll`
  const target = useRef<number | null>(null)
  const started = useRef(false)
  if (!started.current) {
    started.current = true
    const saved = cameBack() ? read(slot) : undefined
    target.current = typeof saved === 'number' && saved > 0 ? saved : null
  }

  // A layout effect, so it lets go of the page in the same step the page is
  // replaced — a scroll event after that is the next page's, not this one's.
  useLayoutEffect(() => {
    if (!cameBack()) write(slot, 0)   // a fresh visit: nothing kept from an earlier one
    const save = () => write(slot, Math.round(window.scrollY))
    window.addEventListener('scroll', save, { passive: true })
    return () => window.removeEventListener('scroll', save)
  }, [slot])

  // The lines come first and what goes beside them — a name, a count — a moment
  // later, which makes every row taller: put the page back at once, then again
  // each time the page changes height, until it has settled or the person takes
  // the scrolling over themselves (a wheel, a touch, a key), which always wins.
  useLayoutEffect(() => {
    const y = target.current
    if (!ready || y === null) return
    let timer: ReturnType<typeof setTimeout> | undefined
    let observer: ResizeObserver | undefined
    const TAKEN_OVER = ['wheel', 'touchstart', 'keydown', 'mousedown'] as const
    const stop = () => {
      observer?.disconnect()
      clearTimeout(timer)
      for (const type of TAKEN_OVER) window.removeEventListener(type, finish)
    }
    // Done for this visit. (Not on cleanup: React runs a cleanup and then the
    // effect again in development, and the second run must still find its target.)
    function finish() { stop(); target.current = null }
    const apply = () => { if (Math.abs(window.scrollY - y) > 1) window.scrollTo(0, y) }

    for (const type of TAKEN_OVER) window.addEventListener(type, finish, { passive: true })
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(apply)
      observer.observe(document.documentElement)
    }
    timer = setTimeout(finish, 2000)
    window.scrollTo(0, y)
    return stop
  }, [ready])
}
