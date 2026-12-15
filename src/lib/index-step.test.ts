// The step the open page asks for again and again: it must only touch the owner's unfinished file,
// prepare the pieces of the latest question first, and tell the page when to come back.

import { beforeEach, describe, expect, it, vi } from 'vitest'

const m = vi.hoisted(() => ({
  findFile: vi.fn(),
  findMessage: vi.fn(),
  download: vi.fn(),
  continueIndexing: vi.fn(),
}))
vi.mock('@/db', () => ({ db: { file: { findFirst: m.findFile }, message: { findFirst: m.findMessage } } }))
vi.mock('./indexing', () => ({ downloadDocuments: m.download }))
vi.mock('./large-index', () => ({ continueIndexing: m.continueIndexing }))

import { indexStep } from './index-step'

const file = { id: 'f', userId: 'u', uploadStatus: 'SUCCESS', processingStage: 'PARTIAL', name: 'a.pdf' }
const outcome = (over = {}) => ({ done: 100, total: 450, isComplete: false, isBusy: false, ...over })

describe('indexStep', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    m.findFile.mockResolvedValue(file)
    m.findMessage.mockResolvedValue({ text: 'Who is Renfield?' })
    m.download.mockResolvedValue([])
  })

  it('looks only at the signed in user\'s file', async () => {
    m.findFile.mockResolvedValue(null)
    expect(await indexStep('u', 'f')).toEqual({ state: 'missing' })
    expect(m.findFile).toHaveBeenCalledWith({ where: { id: 'f', userId: 'u' } })
    expect(m.continueIndexing).not.toHaveBeenCalled()
  })

  it.each([
    ['a finished file', { ...file, processingStage: null }],
    ['a file still being read', { ...file, uploadStatus: 'PROCESSING' }],
    ['a failed file', { ...file, uploadStatus: 'FAILED' }],
  ])('does nothing for %s', async (_name, row) => {
    m.findFile.mockResolvedValue(row)
    expect(await indexStep('u', 'f')).toEqual({ state: 'ready' })
    expect(m.download).not.toHaveBeenCalled()
    expect(m.continueIndexing).not.toHaveBeenCalled()
  })

  it('prepares the pieces of the latest question first, and asks again at once', async () => {
    m.continueIndexing.mockResolvedValue(outcome({ stoppedBy: 'time' }))
    const step = await indexStep('u', 'f', 1234)
    expect(m.continueIndexing).toHaveBeenCalledWith(expect.objectContaining({ question: 'Who is Renfield?', budgetMs: 1234 }))
    expect(step).toMatchObject({ state: 'working', done: 100, total: 450, isComplete: false, retryAfterMs: 500 })
  })

  it('says it is complete, with nothing more to ask for', async () => {
    m.continueIndexing.mockResolvedValue(outcome({ done: 450, isComplete: true }))
    expect(await indexStep('u', 'f')).toMatchObject({ isComplete: true, retryAfterMs: 0 })
  })

  it('waits longer when another request holds the file', async () => {
    m.continueIndexing.mockResolvedValue(outcome({ isBusy: true }))
    const step = await indexStep('u', 'f')
    expect(step).toMatchObject({ isBusy: true })
    expect(step.state === 'working' && step.retryAfterMs).toBeGreaterThanOrEqual(10_000)
  })

  it('waits for a minute when the embedding limit is reached', async () => {
    m.continueIndexing.mockResolvedValue(outcome({ stoppedBy: 'error', isRateLimited: true, error: '429' }))
    expect(await indexStep('u', 'f')).toMatchObject({ isRateLimited: true, retryAfterMs: 60_000 })
  })

  it('works without a question when none was asked yet', async () => {
    m.findMessage.mockResolvedValue(null)
    m.continueIndexing.mockResolvedValue(outcome())
    await indexStep('u', 'f')
    expect(m.continueIndexing).toHaveBeenCalledWith(expect.objectContaining({ question: undefined }))
  })
})
