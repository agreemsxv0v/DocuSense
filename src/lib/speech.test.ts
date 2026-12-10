import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  addSpoken,
  CLOSE_MS,
  listen,
  NO_SPEECH_MS,
  PAUSE_MS,
  speechProblem,
  transcriptOf,
  type Recognition,
} from './speech'

describe('listen', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  const start = () => {
    const recognition: Recognition = {
      lang: 'en',
      interimResults: true,
      onresult: null,
      onerror: null,
      onend: null,
      start: vi.fn(),
      stop: vi.fn(),
      abort: vi.fn(),
    }
    const on = { onText: vi.fn(), onError: vi.fn(), onEnd: vi.fn() }
    const session = listen(recognition, on)
    const say = (text: string) => recognition.onresult?.({ results: [[{ transcript: text }]] })
    return { recognition, on, session, say }
  }

  it('stops after a pause, but not while words keep coming', () => {
    const { recognition, on, say } = start()
    say('what is')
    vi.advanceTimersByTime(PAUSE_MS - 100)
    say('what is my iron level')
    vi.advanceTimersByTime(PAUSE_MS - 100)
    expect(recognition.stop).not.toHaveBeenCalled()
    vi.advanceTimersByTime(200)
    expect(recognition.stop).toHaveBeenCalledTimes(1)
    recognition.onend!()
    expect(on.onEnd).toHaveBeenCalledTimes(1)
    expect(on.onText).toHaveBeenLastCalledWith('what is my iron level')
  })

  it('stops even if the browser keeps repeating the same words', () => {
    const { recognition, say } = start()
    say('hello')
    for (let i = 0; i < 5; i++) {
      vi.advanceTimersByTime(PAUSE_MS / 4)
      say('hello')
    }
    expect(recognition.stop).toHaveBeenCalled()
  })

  it('gives up when the browser does not end after being told to stop', () => {
    const { recognition, on, say } = start()
    say('hello')
    vi.advanceTimersByTime(PAUSE_MS + CLOSE_MS)
    expect(recognition.abort).toHaveBeenCalled()
    expect(on.onEnd).toHaveBeenCalledTimes(1)
  })

  it('stops when nothing is said', () => {
    const { recognition } = start()
    vi.advanceTimersByTime(NO_SPEECH_MS)
    expect(recognition.stop).toHaveBeenCalled()
  })

  it('ignores late words once cancelled', () => {
    const { on, session, say } = start()
    session.cancel()
    say('late')
    expect(on.onText).not.toHaveBeenCalled()
    expect(on.onEnd).toHaveBeenCalledTimes(1)
  })
})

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
