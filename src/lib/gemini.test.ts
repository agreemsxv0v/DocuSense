import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ANSWER_WAIT_MS, GeminiError, RESTART_DELAY_MS, RESTARTS, streamChat, TIMEOUT_STATUS } from './gemini'
import { latestAttempt, RESTART } from './restart'

const sse = (text: string, finishReason?: string) =>
  new TextEncoder().encode(`data: ${JSON.stringify({ candidates: [{ content: { parts: [{ text }] }, finishReason }] })}\n\n`)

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
    const chunks = [sse('a'), sse('b', 'STOP')]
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
  beforeEach(() => {
    vi.useFakeTimers()
    vi.stubEnv('GEMINI_API_KEY', 'key')
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  /** Each list is what one request gets back; the last one is repeated. A number is a refusal. */
  const serve = async (...replies: (object[] | number)[]) => {
    let requests = 0
    const fetch = vi.fn(async (): Promise<Response> => {
      const reply = replies[Math.min(requests++, replies.length - 1)]!
      if (typeof reply === 'number') return new Response('no', { status: reply })
      return new Response(reply.map((event) => `data: ${JSON.stringify(event)}\n\n`).join(''))
    })
    vi.stubGlobal('fetch', fetch)
    const onComplete = vi.fn(async (_answer: string, _isCutOff: boolean) => {})
    const reading = new Response(await streamChat({ system: 's', turns: [], onComplete })).text()
    await vi.advanceTimersByTimeAsync(RESTART_DELAY_MS * (1 + 4))
    return { streamed: await reading, saved: onComplete.mock.calls[0], requests }
  }
  const overload = { error: { code: 503 } }
  const piece = (text: string, finishReason?: string) => ({
    candidates: [{ content: { parts: [{ text }] }, finishReason }],
  })

  it('is whole when the model says it finished', async () => {
    const { saved, requests } = await serve([piece('Hello '), piece('there', 'STOP')])
    expect(requests).toBe(1)
    expect(saved).toEqual(['Hello there', false])
  })

  it('is asked again when an overload breaks it off, and starts over', async () => {
    const { streamed, saved, requests } = await serve([piece('Hello '), overload], [piece('Hello there', 'STOP')])
    expect(requests).toBe(2)
    expect(streamed).toBe(`Hello ${RESTART}Hello there`)
    expect(latestAttempt(streamed)).toBe('Hello there')
    expect(saved).toEqual(['Hello there', false])
  })

  it('is cut off when it keeps breaking off', async () => {
    const { saved, requests } = await serve([piece('Hello '), overload])
    expect(requests).toBe(RESTARTS + 1)
    expect(saved).toEqual(['Hello ', true])
  })

  it('keeps the half answer when it cannot be asked again', async () => {
    const { streamed, saved } = await serve([piece('Hello '), overload], 400)
    expect(streamed).toBe('Hello ')
    expect(saved).toEqual(['Hello ', true])
  })

  it('is cut off, and not asked again, when the model ran out of room', async () => {
    const { saved, requests } = await serve([piece('Hello ', 'MAX_TOKENS')])
    expect(requests).toBe(1)
    expect(saved).toEqual(['Hello ', true])
  })
})
