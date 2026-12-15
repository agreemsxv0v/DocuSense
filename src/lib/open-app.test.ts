// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { watchForOpen, type Watched } from './open-app'

class Page implements Watched {
  visibilityState = 'visible'
  private listeners = new Map<string, Set<() => void>>()
  addEventListener(type: string, listener: () => void) {
    this.listeners.set(type, (this.listeners.get(type) ?? new Set()).add(listener))
  }
  removeEventListener(type: string, listener: () => void) {
    this.listeners.get(type)?.delete(listener)
  }
  emit(type: string) {
    this.listeners.get(type)?.forEach((listener) => listener())
  }
  count() {
    return Array.from(this.listeners.values()).reduce((sum, set) => sum + set.size, 0)
  }
}

describe('watching whether an app opened', () => {
  let doc: Page
  let win: Page
  beforeEach(() => {
    vi.useFakeTimers()
    doc = new Page()
    win = new Page()
  })
  afterEach(() => vi.useRealTimers())

  it('says so when the page is still in view after the wait', () => {
    const stayed = vi.fn()
    watchForOpen(stayed, { doc, win, wait: 2500 })

    vi.advanceTimersByTime(2499)
    expect(stayed).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1)
    expect(stayed).toHaveBeenCalledTimes(1)
  })

  it('says nothing when the page was hidden, as it is when an app opens', () => {
    const stayed = vi.fn()
    watchForOpen(stayed, { doc, win })

    doc.visibilityState = 'hidden'
    doc.emit('visibilitychange')
    vi.advanceTimersByTime(10_000)
    expect(stayed).not.toHaveBeenCalled()
  })

  it.each(['pagehide', 'blur'])('says nothing after %s', (event) => {
    const stayed = vi.fn()
    watchForOpen(stayed, { doc, win })

    win.emit(event)
    vi.advanceTimersByTime(10_000)
    expect(stayed).not.toHaveBeenCalled()
  })

  it('ignores a change that leaves the page in view', () => {
    const stayed = vi.fn()
    watchForOpen(stayed, { doc, win })

    doc.emit('visibilitychange')
    vi.advanceTimersByTime(2500)
    expect(stayed).toHaveBeenCalledTimes(1)
  })

  it('can be stopped, and leaves nothing listening', () => {
    const stayed = vi.fn()
    const stop = watchForOpen(stayed, { doc, win })
    expect(doc.count() + win.count()).toBe(3)

    stop()
    vi.advanceTimersByTime(10_000)
    expect(stayed).not.toHaveBeenCalled()
    expect(doc.count() + win.count()).toBe(0)
  })

  it('cleans up after saying so', () => {
    watchForOpen(() => {}, { doc, win })
    vi.advanceTimersByTime(2500)

    expect(doc.count() + win.count()).toBe(0)
  })
})
