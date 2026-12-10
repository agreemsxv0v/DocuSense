import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ANSWER_WAIT_MS, GeminiError, streamChat, TIMEOUT_STATUS } from './gemini'

const sse = (text: string) =>
  new TextEncoder().encode(`data: ${JSON.stringify({ candidates: [{ content: { parts: [{ text }] } }] })}\n\n`)

describe('waiting for Gemini', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.stubEnv('GEMINI_API_KEY', 'key')
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  const options = { system: 's', turns: [{ role: 'user' as const, text: 'hi' }], onComplete: async () => {} }

  it('gives up when Gemini never replies', async () => {
    vi.stubGlobal('fetch', (_url: string, init: RequestInit) =>
      new Promise((_resolve, reject) => {
        init.signal!.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')))
      })
    )
    const result = streamChat(options)
    const caught = result.catch((error) => error)
    await vi.advanceTimersByTimeAsync(ANSWER_WAIT_MS + 1)
    const error = await caught
    expect(error).toBeInstanceOf(GeminiError)
    expect(error.status).toBe(TIMEOUT_STATUS)
  })

  it('gives up when the answer starts and then goes quiet', async () => {
    let sent = false
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        if (!sent) {
          sent = true
          controller.enqueue(sse('Hello'))
          return
        }
        return new Promise(() => {}) // never more
      },
    })
    vi.stubGlobal('fetch', async () => new Response(body, { status: 200 }))

    const stream = await streamChat(options)
    const reader = stream.getReader()
    expect(new TextDecoder().decode((await reader.read()).value)).toBe('Hello')

    const next = reader.read().catch((error) => error)
    await vi.advanceTimersByTimeAsync(ANSWER_WAIT_MS + 1)
    const error = await next
    expect(error).toBeInstanceOf(GeminiError)
    expect(error.status).toBe(TIMEOUT_STATUS)
  })

  it('hangs up when the answer is cancelled, and does not count it as complete', async () => {
    const hungUp = vi.fn()
    let hasSent = false
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        if (hasSent) return new Promise(() => {})
        hasSent = true
        controller.enqueue(sse('Hello'))
      },
      cancel: hungUp,
    })
    vi.stubGlobal('fetch', async () => new Response(body, { status: 200 }))
    const onComplete = vi.fn(async () => {})

    const reader = (await streamChat({ ...options, onComplete })).getReader()
    await reader.read()
    await reader.cancel()
    await vi.advanceTimersByTimeAsync(1)

    expect(hungUp).toHaveBeenCalled()
    expect(onComplete).not.toHaveBeenCalled()
  })

  it('does not cut an answer that keeps arriving', async () => {
    const chunks = [sse('a'), sse('b')]
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        const next = chunks.shift()
        if (next) controller.enqueue(next)
        else controller.close()
      },
    })
    vi.stubGlobal('fetch', async () => new Response(body, { status: 200 }))
    const reader = (await streamChat(options)).getReader()
    let text = ''
    for (;;) {
      const { value, done } = await reader.read()
      if (done) break
      text += new TextDecoder().decode(value)
    }
    expect(text).toBe('ab')
  })
})

describe('a reply that is cut off', () => {
  beforeEach(() => vi.stubEnv('GEMINI_API_KEY', 'key'))
  afterEach(() => vi.unstubAllGlobals())

  const run = async (...events: object[]) => {
    const body = events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join('')
    vi.stubGlobal('fetch', async () => new Response(body, { status: 200 }))
    const onComplete = vi.fn(async (_answer: string, _isCutOff: boolean) => {})
    const reader = (await streamChat({ system: 's', turns: [], onComplete })).getReader()
    while (!(await reader.read()).done) {}
    return onComplete.mock.calls[0]
  }
  const piece = (text: string, finishReason?: string) => ({
    candidates: [{ content: { parts: [{ text }] }, finishReason }],
  })

  it('is whole when the model says it finished', async () => {
    expect(await run(piece('Hello '), piece('there', 'STOP'))).toEqual(['Hello there', false])
  })

  it('is cut off when an overload error arrives in the middle', async () => {
    expect(await run(piece('Hello '), { error: { code: 503 } })).toEqual(['Hello ', true])
  })

  it('is cut off when the model ran out of room', async () => {
    expect(await run(piece('Hello ', 'MAX_TOKENS'))).toEqual(['Hello ', true])
  })
})
