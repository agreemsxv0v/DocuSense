import { describe, expect, it } from 'vitest'
import { addSpoken, speechProblem, transcriptOf } from './speech'

describe('speech', () => {
  it('joins the pieces that were heard', () => {
    expect(transcriptOf([[{ transcript: 'what is my ' }], [{ transcript: 'iron level ' }]])).toBe('what is my iron level')
  })

  it('adds what was said after what was typed', () => {
    expect(addSpoken('', 'hello')).toBe('hello')
    expect(addSpoken('About my report, ', 'what is low')).toBe('About my report, what is low')
    expect(addSpoken('typed', '')).toBe('typed')
  })

  it('explains problems, and stays quiet when stopped on purpose', () => {
    expect(speechProblem('aborted')).toBeNull()
    expect(speechProblem('not-allowed')).toMatch(/microphone/)
    expect(speechProblem('network')).toMatch(/Chrome or Safari/)
    expect(speechProblem('something-else')).toMatch(/type your question/)
  })
})
