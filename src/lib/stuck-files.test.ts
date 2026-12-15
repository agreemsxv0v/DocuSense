import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const { updateMany, transaction } = vi.hoisted(() => ({
  updateMany: vi.fn((args: unknown) => args),
  transaction: vi.fn(async (queries: unknown[]) => queries),
}))
vi.mock('@/db', () => ({ db: { file: { updateMany }, $transaction: transaction } }))

import { failStuckFiles, STUCK_AFTER_MS } from './stuck-files'

describe('failStuckFiles', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-01-01T12:00:00Z'))
    updateMany.mockClear()
    transaction.mockClear()
  })
  afterEach(() => vi.useRealTimers())

  const run = async () => {
    await failStuckFiles('user-1')
    return updateMany.mock.calls.map(([args]) => args as any)
  }

  it('measures from the last progress, not from the upload', async () => {
    const [toSuccess, toFailed] = await run()
    const cutoff = new Date(Date.now() - STUCK_AFTER_MS)
    expect(toSuccess.where.updatedAt).toEqual({ lt: cutoff })
    expect(toFailed.where.updatedAt).toEqual({ lt: cutoff })
    expect(toSuccess.where.createdAt).toBeUndefined()
  })

  it('keeps a file that was being indexed usable', async () => {
    const [toSuccess] = await run()
    expect(toSuccess.where).toMatchObject({
      userId: 'user-1',
      uploadStatus: 'PROCESSING',
      processingStage: 'INDEXING',
    })
    // usable, but not shown as fully ready: its index is not known to be complete
    expect(toSuccess.data).toEqual({ uploadStatus: 'SUCCESS', processingStage: 'PARTIAL' })
  })

  it('fails the others, with a reason', async () => {
    const [, toFailed] = await run()
    expect(toFailed.where).toMatchObject({ userId: 'user-1', uploadStatus: 'PROCESSING' })
    expect(toFailed.where.processingStage).toBeUndefined()
    expect(toFailed.data.uploadStatus).toBe('FAILED')
    expect(toFailed.data.failureReason).toMatch(/upload it again/)
  })

  it('runs both updates together, success first', async () => {
    await run()
    expect(transaction).toHaveBeenCalledTimes(1)
    const [first] = updateMany.mock.calls[0] as any
    expect(first.data.uploadStatus).toBe('SUCCESS')
  })
})
