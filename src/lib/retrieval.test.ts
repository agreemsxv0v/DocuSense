import { describe, expect, it } from 'vitest'
import { formatDuration, parseRetrieval, withDuration } from './retrieval'

describe('retrieval note', () => {
  it('reads answers saved before times were added', () => {
    expect(parseRetrieval('full')).toEqual({ parts: 0, ms: null })
    expect(parseRetrieval('rag:8')).toEqual({ parts: 8, ms: null })
  })

  it('reads the time together with the method', () => {
    expect(parseRetrieval(withDuration('full', 4200))).toEqual({ parts: 0, ms: 4200 })
    expect(parseRetrieval(withDuration('rag:8', 12_345.6))).toEqual({ parts: 8, ms: 12_346 })
  })

  it('never saves a negative time', () => {
    expect(parseRetrieval(withDuration('full', -5)).ms).toBe(0)
  })

  it('does not break on odd values', () => {
    expect(parseRetrieval('')).toEqual({ parts: 0, ms: null })
    expect(parseRetrieval('rag:x;ms=abc')).toEqual({ parts: 0, ms: null })
  })

  it('formats seconds and minutes', () => {
    expect(formatDuration(800)).toBe('0.8 s')
    expect(formatDuration(4249)).toBe('4.2 s')
    expect(formatDuration(59_900)).toBe('59.9 s')
    expect(formatDuration(72_000)).toBe('1 min 12 s')
    expect(formatDuration(120_000)).toBe('2 min 0 s')
  })
})
