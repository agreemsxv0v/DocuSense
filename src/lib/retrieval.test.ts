import { describe, expect, it } from 'vitest'
import { formatDuration, parseRetrieval, withDuration, withFound } from './retrieval'

describe('retrieval note', () => {
  it('reads answers saved before times were added', () => {
    expect(parseRetrieval('full')).toEqual({ parts: 0, ms: null, found: [] })
    expect(parseRetrieval('rag:8')).toEqual({ parts: 8, ms: null, found: [] })
  })

  it('reads the time together with the method', () => {
    expect(parseRetrieval(withDuration('full', 4200))).toMatchObject({ parts: 0, ms: 4200 })
    expect(parseRetrieval(withDuration('rag:8', 12_345.6))).toMatchObject({ parts: 8, ms: 12_346 })
  })

  it('keeps the passages that were found, whatever characters they have', () => {
    const found = [
      { page: 3, file: 'a;b=c.pdf', text: 'ms=5; 100% “quoted” हिन्दी', meaning: true, keyword: false, strength: 2 as const },
    ]
    const saved = withDuration(withFound('rag:1', found), 900)
    expect(parseRetrieval(saved)).toEqual({ parts: 1, ms: 900, found })
  })

  it('ignores a damaged list of passages', () => {
    expect(parseRetrieval('rag:2;found=%7Bbad;ms=10')).toEqual({ parts: 2, ms: 10, found: [] })
  })

  it('never saves a negative time', () => {
    expect(parseRetrieval(withDuration('full', -5)).ms).toBe(0)
  })

  it('does not break on odd values', () => {
    expect(parseRetrieval('')).toEqual({ parts: 0, ms: null, found: [] })
    expect(parseRetrieval('rag:x;ms=abc')).toEqual({ parts: 0, ms: null, found: [] })
  })

  it('formats seconds and minutes', () => {
    expect(formatDuration(800)).toBe('0.8 s')
    expect(formatDuration(4249)).toBe('4.2 s')
    expect(formatDuration(59_900)).toBe('59.9 s')
    expect(formatDuration(72_000)).toBe('1 min 12 s')
    expect(formatDuration(120_000)).toBe('2 min 0 s')
  })
})
