import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import { useRememberedScroll, useRememberedState } from './rememberedView'
import { usePagination } from './usePagination'
import { setNavAction } from './navAction'

beforeEach(() => setNavAction('POP'))
afterEach(() => { vi.restoreAllMocks(); setNavAction('POP') })

describe('a list remembers where it was left', () => {
  it('puts a value back when the person comes back to the list', () => {
    const first = renderHook(() => useRememberedState('t:filters', { q: '', status: '' }))
    act(() => first.result.current[1]({ q: 'EX-0048', status: 'signed' }))
    first.unmount()                                   // off to a document

    setNavAction('POP')                               // …and back
    const again = renderHook(() => useRememberedState('t:filters', { q: '', status: '' }))
    expect(again.result.current[0]).toEqual({ q: 'EX-0048', status: 'signed' })
  })

  it('starts clean when the list is opened afresh from a menu or a link', () => {
    const first = renderHook(() => useRememberedState('t:filters', { q: '' }))
    act(() => first.result.current[1]({ q: 'old search' }))
    first.unmount()

    setNavAction('PUSH')
    const fresh = renderHook(() => useRememberedState('t:filters', { q: '' }))
    expect(fresh.result.current[0]).toEqual({ q: '' })
  })

  it('and what it starts with replaces what was kept, so the next way back is to this one', () => {
    const first = renderHook(() => useRememberedState('t:n', 0))
    act(() => first.result.current[1](7))
    first.unmount()

    setNavAction('PUSH')
    const fresh = renderHook(() => useRememberedState('t:n', 0))
    expect(fresh.result.current[0]).toBe(0)
    fresh.unmount()

    setNavAction('POP')
    expect(renderHook(() => useRememberedState('t:n', 0)).result.current[0]).toBe(0)
  })

  it('lays what was kept over the defaults, so a filter added since is not missing', () => {
    sessionStorage.setItem('view:t:filters', JSON.stringify({ q: 'abc' }))
    const { result } = renderHook(() => useRememberedState('t:filters', { q: '', docStatus: '' }))
    expect(result.current[0]).toEqual({ q: 'abc', docStatus: '' })
  })

  it('drops what is no longer the kind of thing it expects', () => {
    sessionStorage.setItem('view:t:n', JSON.stringify('three'))
    expect(renderHook(() => useRememberedState('t:n', 1)).result.current[0]).toBe(1)
    sessionStorage.setItem('view:t:list', JSON.stringify({ not: 'a list' }))
    expect(renderHook(() => useRememberedState<string[]>('t:list', [])).result.current[0]).toEqual([])
    sessionStorage.setItem('view:t:bad', '{broken json')
    expect(renderHook(() => useRememberedState('t:bad', 5)).result.current[0]).toBe(5)
  })

  it('keeps nothing without a key', () => {
    const { result } = renderHook(() => useRememberedState(null, 1))
    act(() => result.current[1](9))
    expect(sessionStorage.length).toBe(0)
  })

  it('still works with storage blocked', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('blocked') })
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('blocked') })
    const { result } = renderHook(() => useRememberedState('t:n', 2))
    act(() => result.current[1](3))
    expect(result.current[0]).toBe(3)
  })
})

describe('the page a table was on', () => {
  const lines = Array.from({ length: 35 }, (_, i) => i)

  it('is the page it comes back to', () => {
    const first = renderHook(() => usePagination(lines, { pageSize: 10, rememberKey: 't:page' }))
    act(() => first.result.current.setPage(3))
    expect(first.result.current.page).toBe(3)
    first.unmount()

    const again = renderHook(() => usePagination(lines, { pageSize: 10, rememberKey: 't:page' }))
    expect(again.result.current.page).toBe(3)
    expect(again.result.current.pageItems[0]).toBe(20)
  })

  it('does not lose the page while the list is still loading', () => {
    sessionStorage.setItem('view:t:page', '3')
    // nothing loaded yet: three pages do not exist, so page 1 shows…
    const { result, rerender } = renderHook(({ items }) => usePagination(items, { pageSize: 10, rememberKey: 't:page' }), { initialProps: { items: [] as number[] } })
    expect(result.current.page).toBe(1)
    // …and when the rows arrive, the page it was asked for is there
    rerender({ items: lines })
    expect(result.current.page).toBe(3)
  })

  it('steps back to the last page when the list has become shorter', () => {
    sessionStorage.setItem('view:t:page', '9')
    const { result } = renderHook(() => usePagination(lines, { pageSize: 10, rememberKey: 't:page' }))
    expect(result.current.page).toBe(4)
  })

  it('is not kept unless asked for', () => {
    const first = renderHook(() => usePagination(lines, { pageSize: 10 }))
    act(() => first.result.current.setPage(2))
    first.unmount()
    expect(renderHook(() => usePagination(lines, { pageSize: 10 })).result.current.page).toBe(1)
  })

  it('goes back to page 1 when the page size changes', () => {
    const { result } = renderHook(() => usePagination(lines, { pageSize: 10, rememberKey: 't:page' }))
    act(() => result.current.setPage(3))
    act(() => result.current.setPageSize(25))
    expect(result.current.page).toBe(1)
  })
})

describe('how far down the list was', () => {
  let scrollTo: ReturnType<typeof vi.fn>
  beforeEach(() => {
    scrollTo = vi.fn()
    Object.defineProperty(window, 'scrollTo', { value: scrollTo, configurable: true, writable: true })
    Object.defineProperty(window, 'scrollY', { value: 0, configurable: true, writable: true })
  })
  const scrolledTo = (y: number) => {
    Object.defineProperty(window, 'scrollY', { value: y, configurable: true, writable: true })
    window.dispatchEvent(new Event('scroll'))
  }

  it('is put back once the lines are on the screen', () => {
    const first = renderHook(() => useRememberedScroll('t:list', true))
    scrolledTo(840)
    first.unmount()

    const again = renderHook(({ ready }) => useRememberedScroll('t:list', ready), { initialProps: { ready: false } })
    expect(scrollTo).not.toHaveBeenCalled()           // nothing to scroll to yet
    again.rerender({ ready: true })
    expect(scrollTo).toHaveBeenCalledWith(0, 840)
  })

  it('is put back once the page has settled, not on every change after', () => {
    vi.useFakeTimers()
    try {
      sessionStorage.setItem('view:t:list:scroll', '500')
      const { rerender } = renderHook(({ ready }) => useRememberedScroll('t:list', ready), { initialProps: { ready: true } })
      expect(scrollTo).toHaveBeenCalledTimes(1)
      act(() => { vi.advanceTimersByTime(2100) })       // the page has settled: that visit's restoring is over
      rerender({ ready: false })
      rerender({ ready: true })
      expect(scrollTo).toHaveBeenCalledTimes(1)
    } finally { vi.useRealTimers() }
  })

  describe('while the lines are still growing', () => {
    let resized: () => void = () => {}
    const disconnect = vi.fn()
    beforeEach(() => {
      disconnect.mockClear()
      // jsdom has no ResizeObserver: a stand-in the test can fire by hand. Once
      // disconnected it fires no more, as the real one does not.
      vi.stubGlobal('ResizeObserver', class {
        live = true
        constructor(cb: () => void) { resized = () => { if (this.live) cb() } }
        observe() {}
        disconnect = () => { this.live = false; disconnect() }
      })
    })
    afterEach(() => vi.unstubAllGlobals())

    it('puts the page back again each time it changes height, so names arriving late do not move it', () => {
      sessionStorage.setItem('view:t:list:scroll', '260')
      renderHook(() => useRememberedScroll('t:list', true))
      expect(scrollTo).toHaveBeenCalledTimes(1)
      scrolledTo(302)                                   // rows grew: the browser carried the page along
      resized()
      expect(scrollTo).toHaveBeenLastCalledWith(0, 260)
    })

    it('leaves it alone the moment the person scrolls for themselves', () => {
      sessionStorage.setItem('view:t:list:scroll', '260')
      renderHook(() => useRememberedScroll('t:list', true))
      window.dispatchEvent(new Event('wheel'))
      scrolledTo(400)
      resized()
      expect(scrollTo).toHaveBeenCalledTimes(1)          // only the first, before they took over
      expect(disconnect).toHaveBeenCalled()
    })

    it('lets go when the list is left', () => {
      sessionStorage.setItem('view:t:list:scroll', '260')
      const { unmount } = renderHook(() => useRememberedScroll('t:list', true))
      unmount()
      expect(disconnect).toHaveBeenCalled()
    })
  })

  it('is left at the top for a list opened afresh', () => {
    sessionStorage.setItem('view:t:list:scroll', '900')
    setNavAction('PUSH')
    renderHook(() => useRememberedScroll('t:list', true))
    expect(scrollTo).not.toHaveBeenCalled()
    // and the old place is forgotten, so a later way back does not jump to it
    expect(sessionStorage.getItem('view:t:list:scroll')).toBe('0')
  })

  it('does not follow the next page once the list is gone', () => {
    const { unmount } = renderHook(() => useRememberedScroll('t:list', true))
    scrolledTo(300)
    unmount()
    scrolledTo(0)                                     // the page that replaced it, at its top
    expect(sessionStorage.getItem('view:t:list:scroll')).toBe('300')
  })
})
