// What embedding does when Gemini says the limit is reached: waits and tries again for a limit per
// minute, and gives up at once for one that will not clear soon, so that indexing stops cleanly.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { embed, GeminiError } from './gemini'

const limit = (retryDelay: string, quota = 'EmbedContentRequestsPerMinute') =>
  new Response(JSON.stringify({ error: { details: [{ violations: [{ quotaId: quota }], retryDelay, quotaValue: '100' }] } }), {
    status: 429,
  })
const ok = () => new Response(JSON.stringify({ embeddings: [{ values: [1, 0] }, { values: [0, 1] }] }), { status: 200 })

describe('embedding when the limit is reached', () => {
  const fetchMock = vi.fn()

  beforeEach(() => {
    vi.useFakeTimers()
    vi.stubEnv('GEMINI_API_KEY', 'key')
    fetchMock.mockReset()
    vi.stubGlobal('fetch', fetchMock)
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
    vi.unstubAllEnvs()
  })

  const settled = async (promise: Promise<unknown>) => {
    const outcome = promise.then(
      (value) => ({ value }),
      (error) => ({ error })
    )
    await vi.advanceTimersByTimeAsync(10 * 60_000)
    return outcome
  }

  it('waits out a per-minute limit and then succeeds', async () => {
    fetchMock.mockResolvedValueOnce(limit('17s')).mockResolvedValueOnce(ok())
    const result = (await settled(embed(['a', 'b'], 'RETRIEVAL_DOCUMENT'))) as { value: number[][] }
    expect(result.value).toEqual([[1, 0], [0, 1]])
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('tries a preparing file up to 4 more times, then stops with the limit error', async () => {
    fetchMock.mockImplementation(async () => limit('10s'))
    const result = (await settled(embed(['a', 'b'], 'RETRIEVAL_DOCUMENT'))) as { error: GeminiError }
    expect(result.error).toBeInstanceOf(GeminiError)
    expect(result.error.status).toBe(429)
    expect(fetchMock).toHaveBeenCalledTimes(5)
  })

  it('does not wait for a limit that will take longer than a minute, such as the daily one', async () => {
    fetchMock.mockImplementation(async () => limit('3600s', 'EmbedContentRequestsPerDay'))
    const result = (await settled(embed(['a', 'b'], 'RETRIEVAL_DOCUMENT'))) as { error: GeminiError }
    expect(result.error.status).toBe(429)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('tries only once more when someone is waiting for the answer (urgent)', async () => {
    fetchMock.mockImplementation(async () => limit('5s'))
    const result = (await settled(embed(['a', 'b'], 'RETRIEVAL_DOCUMENT', true))) as { error: GeminiError }
    expect(result.error.status).toBe(429)
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('tries a question once more, and no more', async () => {
    fetchMock.mockImplementation(async () => limit('5s'))
    const result = (await settled(embed(['q'], 'RETRIEVAL_QUERY'))) as { error: GeminiError }
    expect(result.error.status).toBe(429)
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('does not retry an error that is not a limit', async () => {
    fetchMock.mockImplementation(async () => new Response('bad', { status: 400 }))
    const result = (await settled(embed(['a'], 'RETRIEVAL_DOCUMENT'))) as { error: GeminiError }
    expect(result.error.status).toBe(400)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
})
