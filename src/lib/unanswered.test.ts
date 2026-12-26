import { describe, expect, it } from 'vitest'
import { STILL_WRITING_MS, unansweredQuestions, unansweredState } from './unanswered'

const q = (id: string) => ({ id, isUserMessage: true })
const a = (id: string) => ({ id, isUserMessage: false })

describe('unansweredQuestions', () => {
  it('finds a question followed by another question, and the newest one with nothing after it', () => {
    // newest first: q3 has no answer yet, q2 got one, q1 was followed by q2
    expect(unansweredQuestions([q('q3'), a('a2'), q('q2'), q('q1')]).map((m) => m.id)).toEqual(['q3', 'q1'])
  })

  it('finds none when every question was answered', () => {
    expect(unansweredQuestions([a('a2'), q('q2'), a('a1'), q('q1')])).toEqual([])
  })

  it('leaves out the question still being sent, which has no saved id yet', () => {
    expect(unansweredQuestions([q('question-1767000000000'), a('a1'), q('q1')])).toEqual([])
  })

  it('works with no messages', () => {
    expect(unansweredQuestions([])).toEqual([])
  })
})

describe('unansweredState', () => {
  const now = Date.parse('2026-12-27T10:00:00Z')
  const ago = (ms: number) => new Date(now - ms).toISOString()

  it('says the answer may still come while the server could be writing it', () => {
    expect(unansweredState({ retrieval: null, createdAt: ago(60_000) }, now)).toBe('writing')
    expect(unansweredState({ retrieval: null, createdAt: ago(STILL_WRITING_MS - 1) }, now)).toBe('writing')
  })

  it('gives up once the server can no longer be writing it', () => {
    expect(unansweredState({ retrieval: null, createdAt: ago(STILL_WRITING_MS) }, now)).toBe('lost')
    expect(unansweredState({ createdAt: ago(86_400_000) }, now)).toBe('lost')
  })

  it('says when Stop was pressed or the answer failed, however recent', () => {
    expect(unansweredState({ retrieval: 'stopped', createdAt: ago(1000) }, now)).toBe('stopped')
    expect(unansweredState({ retrieval: 'failed', createdAt: ago(1000) }, now)).toBe('failed')
  })
})
