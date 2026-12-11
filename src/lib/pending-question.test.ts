import { afterEach, describe, expect, it, vi } from 'vitest'
import { returnToChatAfterSignIn, saveQuestion, shouldReturnToChat, takeQuestion } from './pending-question'

const storage = () => {
  const items = new Map<string, string>()
  return {
    getItem: (k: string) => items.get(k) ?? null,
    setItem: (k: string, v: string) => void items.set(k, v),
    removeItem: (k: string) => void items.delete(k),
  }
}

describe('what is carried between pages', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })

  it('gives a waiting question to its own file, once', () => {
    vi.stubGlobal('sessionStorage', storage())
    saveQuestion('f1', 'What is this?')

    expect(takeQuestion('f2')).toBeNull()
    expect(takeQuestion('f1')).toBe('What is this?')
    expect(takeQuestion('f1')).toBeNull()
  })

  it('returns to the chat page after signing in, once and not much later', () => {
    vi.stubGlobal('localStorage', storage())
    vi.useFakeTimers()

    expect(shouldReturnToChat()).toBe(false)
    returnToChatAfterSignIn()
    expect(shouldReturnToChat()).toBe(true)
    expect(shouldReturnToChat()).toBe(false)

    returnToChatAfterSignIn()
    vi.advanceTimersByTime(31 * 60 * 1000)
    expect(shouldReturnToChat()).toBe(false)
  })

  it('does not break when storage is blocked', () => {
    // there is no storage here at all
    expect(() => saveQuestion('f1', 'x')).not.toThrow()
    expect(takeQuestion('f1')).toBeNull()
    expect(shouldReturnToChat()).toBe(false)
  })
})
