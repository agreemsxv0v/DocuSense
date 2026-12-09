import { beforeEach, describe, expect, it, vi } from 'vitest'

const m = vi.hoisted(() => ({
  getUser: vi.fn(),
  getUserSubscriptionPlan: vi.fn(),
  loadDocuments: vi.fn(),
  indexDocuments: vi.fn(),
  indexingPlan: vi.fn(),
  deleteChunks: vi.fn(),
  findFirst: vi.fn(),
  findUnique: vi.fn(),
  create: vi.fn(),
  update: vi.fn(),
  updateMany: vi.fn(),
  calls: [] as string[],
}))

vi.mock('@kinde-oss/kinde-auth-nextjs/server', () => ({
  getKindeServerSession: () => ({ getUser: m.getUser }),
}))
vi.mock('@/db', () => ({
  db: {
    file: {
      findFirst: m.findFirst,
      findUnique: m.findUnique,
      create: m.create,
      update: m.update,
      updateMany: m.updateMany,
    },
  },
}))
vi.mock('@/lib/stripe', () => ({ getUserSubscriptionPlan: m.getUserSubscriptionPlan }))
vi.mock('@/lib/indexing', () => ({
  loadDocuments: m.loadDocuments,
  indexDocuments: m.indexDocuments,
  indexingPlan: m.indexingPlan,
}))
vi.mock('@/lib/cleanup', () => ({ deleteChunks: m.deleteChunks }))

import { middleware, onUploadComplete, proMiddleware } from './core'

const pdf = { files: [{ name: 'report.pdf' }] }

describe('upload middleware', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    m.getUser.mockResolvedValue({ id: 'u1' })
    m.getUserSubscriptionPlan.mockResolvedValue({ isSubscribed: false })
  })

  it('lets a signed-in user upload a supported file', async () => {
    await expect(middleware(pdf)).resolves.toMatchObject({ userId: 'u1' })
  })

  it('needs a signed-in user', async () => {
    m.getUser.mockResolvedValue(null)
    await expect(middleware(pdf)).rejects.toThrow(/sign in/i)
  })

  it('refuses unsupported files', async () => {
    await expect(middleware({ files: [{ name: 'movie.mp4' }] })).rejects.toThrow(/supported/)
  })

  describe('the Pro route', () => {
    it('refuses a free user, even when the page picked it', async () => {
      await expect(proMiddleware(pdf)).rejects.toThrow(/Pro plan/)
    })

    it('accepts a subscriber', async () => {
      m.getUserSubscriptionPlan.mockResolvedValue({ isSubscribed: true })
      await expect(proMiddleware(pdf)).resolves.toMatchObject({ userId: 'u1' })
    })

    it('still needs a signed-in user', async () => {
      m.getUser.mockResolvedValue(null)
      await expect(proMiddleware(pdf)).rejects.toThrow(/sign in/i)
    })
  })
})

describe('onUploadComplete', () => {
  const metadata = { userId: 'u1', subscriptionPlan: { isSubscribed: false } } as never
  const stored = { key: 'k1', name: 'report.txt', ufsUrl: 'http://storage/k1' }
  const run = (file = stored) => onUploadComplete({ metadata, file })
  const text = (length: number) => [{ pageContent: 'a'.repeat(length) }]
  const statuses = () => m.calls.filter((call) => call.startsWith('status:'))

  beforeEach(() => {
    vi.resetAllMocks()
    m.calls.length = 0
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.spyOn(console, 'log').mockImplementation(() => {})
    vi.stubGlobal('fetch', async () => ({ ok: true, blob: async () => new Blob(['x']) }))
    m.findFirst.mockResolvedValue(null)
    m.create.mockResolvedValue({ id: 'f1', name: 'report.txt' })
    m.findUnique.mockResolvedValue({ id: 'f1' })
    m.update.mockImplementation(async ({ data }: { data: { uploadStatus?: string; processingStage?: string } }) => {
      m.calls.push(`status:${data.uploadStatus ?? data.processingStage}`)
    })
    m.updateMany.mockResolvedValue({ count: 1 })
    m.indexDocuments.mockImplementation(async () => {
      m.calls.push('indexing')
    })
  })

  it('makes a short file usable and does not index it', async () => {
    m.loadDocuments.mockResolvedValue(text(5_000))
    m.indexingPlan.mockReturnValue('none')
    await run()

    expect(statuses()).toEqual(['status:SUCCESS'])
    expect(m.indexDocuments).not.toHaveBeenCalled()
  })

  it('makes a mid-size file usable first, then indexes it', async () => {
    m.loadDocuments.mockResolvedValue(text(200_000))
    m.indexingPlan.mockReturnValue('background')
    await run()

    // usable before the slow indexing starts, and never shown as indexing
    expect(m.calls).toEqual(['status:SUCCESS', 'indexing'])
    expect(m.indexDocuments).toHaveBeenCalledWith('f1', expect.anything())
  })

  it('keeps a mid-size file usable when the background indexing fails', async () => {
    m.loadDocuments.mockResolvedValue(text(200_000))
    m.indexingPlan.mockReturnValue('background')
    m.indexDocuments.mockRejectedValue(new Error('429'))
    await run()

    expect(statuses()).toEqual(['status:SUCCESS'])
    expect(statuses()).not.toContain('status:FAILED')
  })

  it('removes the index entries of a file deleted during background indexing', async () => {
    m.loadDocuments.mockResolvedValue(text(200_000))
    m.indexingPlan.mockReturnValue('background')
    m.findUnique.mockResolvedValue(null)
    await run()

    expect(m.deleteChunks).toHaveBeenCalledWith('f1')
  })

  it('keeps a very large file processing until it is indexed', async () => {
    m.loadDocuments.mockResolvedValue(text(480_000))
    m.indexingPlan.mockReturnValue('required')
    await run()

    expect(m.calls).toEqual(['status:INDEXING', 'indexing', 'status:SUCCESS'])
    // each batch reports progress
    expect(m.indexDocuments).toHaveBeenCalledWith('f1', expect.anything(), false, expect.any(Function))
  })

  it('fails a file over the plan limit without indexing it', async () => {
    m.loadDocuments.mockResolvedValue(text(500_001))
    await run()

    expect(statuses()).toEqual(['status:FAILED'])
    expect(m.indexDocuments).not.toHaveBeenCalled()
  })

  it('does not process the same upload twice', async () => {
    m.findFirst.mockResolvedValue({ id: 'f1' })
    await run()

    expect(m.create).not.toHaveBeenCalled()
    expect(m.loadDocuments).not.toHaveBeenCalled()
  })
})
