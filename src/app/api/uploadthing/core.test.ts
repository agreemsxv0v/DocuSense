import { beforeEach, describe, expect, it, vi } from 'vitest'

const m = vi.hoisted(() => ({
  getUser: vi.fn(),
  getUserSubscriptionPlan: vi.fn(),
  loadDocuments: vi.fn(),
  indexDocuments: vi.fn(),
  continueIndexing: vi.fn(),
  indexingPlan: vi.fn(),
  deleteChunks: vi.fn(),
  countPdfPages: vi.fn(),
  transcribePdf: vi.fn(),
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
vi.mock('@/lib/ocr', async () => {
  const real = await vi.importActual<typeof import('@/lib/ocr')>('@/lib/ocr')
  return { ...real, countPdfPages: m.countPdfPages, transcribePdf: m.transcribePdf }
})
vi.mock('@/lib/large-index', () => ({ continueIndexing: m.continueIndexing }))
vi.mock('@/lib/cleanup', () => ({ deleteChunks: m.deleteChunks }))

import { MAX_PDF_CHARS, MAX_PDF_PAGES, MAX_TEXT_CHARS, MAX_UPLOAD_MB } from '@/config/limits'
import { middleware, onUploadComplete } from './core'

const pdf = { files: [{ name: 'report.pdf' }] }

describe('upload middleware', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    m.getUser.mockResolvedValue({ id: 'u1' })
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
})

describe('onUploadComplete', () => {
  const metadata = { userId: 'u1' } as never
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
    m.continueIndexing.mockImplementation(async () => {
      m.calls.push('indexing')
      return { done: 1, total: 1, isComplete: true, isBusy: false }
    })
  })

  it('saves the fingerprint of the bytes that arrived, so the same file is found next time', async () => {
    m.loadDocuments.mockResolvedValue([{ pageContent: 'short' }])
    m.indexingPlan.mockReturnValue('none')
    await run()
    // SHA-256 of "x", the bytes the download gives in these tests
    expect(m.updateMany).toHaveBeenCalledWith({
      where: { id: 'f1' },
      data: { contentHash: '2d711642b726b04401627ca9fbac32f5c8530fb1903cc4db02258717921a4881' },
    })
  })

  it('still reads the file when the fingerprint cannot be saved', async () => {
    m.loadDocuments.mockResolvedValue([{ pageContent: 'short' }])
    m.indexingPlan.mockReturnValue('none')
    m.updateMany.mockRejectedValue(new Error('column contentHash does not exist'))
    vi.spyOn(console, 'error').mockImplementation(() => {})
    await run()
    expect(m.calls).toContain('status:SUCCESS')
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

  it('keeps a very large file processing while its first slice is indexed', async () => {
    m.loadDocuments.mockResolvedValue(text(480_000))
    m.indexingPlan.mockReturnValue('required')
    await run()

    expect(m.calls).toEqual(['status:INDEXING', 'indexing', 'status:SUCCESS'])
    // each batch reports progress, and only the first 60 pieces are done now
    expect(m.continueIndexing).toHaveBeenCalledWith(
      expect.objectContaining({ file: { id: 'f1' }, upTo: 60, isUrgent: false, onBatch: expect.any(Function) })
    )
  })

  it('fails a text file over the character limit without indexing it', async () => {
    m.loadDocuments.mockResolvedValue(text(MAX_TEXT_CHARS + 1))
    await run()

    expect(statuses()).toEqual(['status:FAILED'])
    expect(m.indexDocuments).not.toHaveBeenCalled()
  })

  it('takes a text file of exactly the character limit', async () => {
    m.loadDocuments.mockResolvedValue(text(MAX_TEXT_CHARS))
    m.indexingPlan.mockReturnValue('none')
    await run()

    expect(statuses()).toEqual(['status:SUCCESS'])
  })

  it('does not process the same upload twice', async () => {
    m.findFirst.mockResolvedValue({ id: 'f1' })
    await run()

    expect(m.create).not.toHaveBeenCalled()
    expect(m.loadDocuments).not.toHaveBeenCalled()
  })

  describe('scanned PDFs', () => {
    const scan = { key: 'k2', name: 'scan.pdf', ufsUrl: 'http://storage/k2' }
    const blank = [{ pageContent: '' }]

    beforeEach(() => {
      vi.stubEnv('GEMINI_API_KEY', 'key')
      m.indexingPlan.mockReturnValue('none')
    })

    it('reads a scan and saves the text with the file', async () => {
      m.loadDocuments.mockResolvedValue(blank)
      m.countPdfPages.mockResolvedValue(3)
      m.transcribePdf.mockResolvedValue(['a', '', 'c'])
      await run(scan)

      expect(m.update).toHaveBeenCalledWith(
        expect.objectContaining({ data: { uploadStatus: 'SUCCESS', processingStage: null, extractedText: 'a\f\fc' } })
      )
    })

    it('checks the page limit before reading a scan', async () => {
      m.loadDocuments.mockResolvedValue(blank)
      m.countPdfPages.mockResolvedValue(MAX_PDF_PAGES + 1)
      await run(scan)

      expect(m.transcribePdf).not.toHaveBeenCalled()
      expect(statuses()).toEqual(['status:FAILED'])
    })

    it('fails clearly with no key', async () => {
      vi.stubEnv('GEMINI_API_KEY', '')
      m.loadDocuments.mockResolvedValue(blank)
      m.countPdfPages.mockResolvedValue(2)
      await run(scan)

      expect(m.transcribePdf).not.toHaveBeenCalled()
      expect(m.update).toHaveBeenLastCalledWith(
        expect.objectContaining({ data: expect.objectContaining({ uploadStatus: 'FAILED' }) })
      )
    })

    it('does not read a PDF that has text', async () => {
      m.loadDocuments.mockResolvedValue([{ pageContent: 'x' }, { pageContent: 'y' }])
      m.countPdfPages.mockResolvedValue(2)
      await run(scan)

      expect(m.transcribePdf).not.toHaveBeenCalled()
      expect(statuses()).toEqual(['status:SUCCESS'])
    })
  })
})

describe('the PDF limits, the same for every user', () => {
  const pdf = { key: 'k3', name: 'manual.pdf', ufsUrl: 'http://storage/k3' }
  const run = () => onUploadComplete({ metadata: { userId: 'u1' } as never, file: pdf })
  const pages = (count: number, chars: number) =>
    Array.from({ length: count }, () => ({ pageContent: 'a'.repeat(chars) }))
  const statuses = () => m.calls.filter((call) => call.startsWith('status:'))
  const reason = () =>
    (m.update.mock.calls.find(([arg]) => arg.data.uploadStatus === 'FAILED')?.[0] as { data: { failureReason: string } } | undefined)?.data
      .failureReason

  beforeEach(() => {
    vi.resetAllMocks()
    vi.unstubAllEnvs()
    m.calls.length = 0
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.spyOn(console, 'log').mockImplementation(() => {})
    vi.stubGlobal('fetch', async () => ({ ok: true, blob: async () => new Blob(['x']) }))
    m.findFirst.mockResolvedValue(null)
    m.create.mockResolvedValue({ id: 'f1', name: 'manual.pdf' })
    m.findUnique.mockResolvedValue({ id: 'f1' })
    m.update.mockImplementation(async ({ data }: { data: { uploadStatus?: string; processingStage?: string } }) => {
      m.calls.push(`status:${data.uploadStatus ?? data.processingStage}`)
    })
    m.updateMany.mockResolvedValue({ count: 1 })
    m.indexDocuments.mockResolvedValue(undefined)
    m.continueIndexing.mockResolvedValue({ done: 1, total: 1, isComplete: true, isBusy: false })
    m.indexingPlan.mockReturnValue('none')
  })

  it('is 5 MB, 1,000 pages and 1,500,000 characters', () => {
    expect([MAX_UPLOAD_MB, MAX_PDF_PAGES, MAX_PDF_CHARS]).toEqual([5, 1_000, 1_500_000])
  })

  it('takes a PDF of exactly 1,000 pages', async () => {
    m.loadDocuments.mockResolvedValue(pages(MAX_PDF_PAGES, 100))
    m.countPdfPages.mockResolvedValue(MAX_PDF_PAGES)
    await run()
    expect(statuses()).toEqual(['status:SUCCESS'])
  })

  it('fails a PDF of 1,001 pages, saying so', async () => {
    m.loadDocuments.mockResolvedValue(pages(10, 100))
    m.countPdfPages.mockResolvedValue(MAX_PDF_PAGES + 1)
    await run()
    expect(statuses()).toEqual(['status:FAILED'])
    expect(reason()).toMatch(/1,001 pages.*up to 1,000/)
    expect(m.indexDocuments).not.toHaveBeenCalled()
  })

  it('takes a PDF of exactly the character limit', async () => {
    m.loadDocuments.mockResolvedValue(pages(1_000, MAX_PDF_CHARS / 1_000))
    m.countPdfPages.mockResolvedValue(1_000)
    await run()
    expect(statuses()).toEqual(['status:SUCCESS'])
  })

  it('fails a PDF over the character limit even with few pages, before any indexing', async () => {
    m.loadDocuments.mockResolvedValue(pages(400, 3_750 + 1))
    m.countPdfPages.mockResolvedValue(400)
    await run()
    expect(statuses()).toEqual(['status:FAILED'])
    expect(reason()).toMatch(/1,500,400 characters.*up to 1,500,000/)
    expect(m.indexDocuments).not.toHaveBeenCalled()
  })

  it('holds a scanned PDF to the character limit by the text found in it', async () => {
    vi.stubEnv('GEMINI_API_KEY', 'key')
    m.loadDocuments.mockResolvedValue([{ pageContent: '' }])
    m.countPdfPages.mockResolvedValue(500)
    m.transcribePdf.mockResolvedValue(Array.from({ length: 500 }, () => 'a'.repeat(3_001)))
    await run()
    expect(statuses()).toEqual(['status:OCR', 'status:FAILED'])
  })

  it('does not depend on the plan: no subscription lookup happens', async () => {
    m.loadDocuments.mockResolvedValue(pages(900, 100))
    m.countPdfPages.mockResolvedValue(900)
    await run()
    expect(statuses()).toEqual(['status:SUCCESS'])
    expect(m.getUserSubscriptionPlan).not.toHaveBeenCalled()
  })
})

describe('the upload size limit, the same for every user', () => {
  const MB = 1024 * 1024
  const file = (size: number) => ({ files: [{ name: 'report.pdf', size }] })

  beforeEach(() => {
    vi.resetAllMocks()
    m.getUser.mockResolvedValue({ id: 'u1' })
  })

  it('lets a file of exactly 5 MB and smaller ones in', async () => {
    await expect(middleware(file(MAX_UPLOAD_MB * MB))).resolves.toEqual({ userId: 'u1' })
    await expect(middleware(file(4.5 * MB))).resolves.toEqual({ userId: 'u1' })
  })

  it('refuses a file over 5 MB, even by one byte', async () => {
    await expect(middleware(file(5 * MB + 1))).rejects.toThrow(/over 5 MB/)
    await expect(middleware(file(7 * MB))).rejects.toThrow(/over 5 MB/)
  })

  it('refuses before any sign-in lookup, and one large file among several', async () => {
    await expect(middleware({ files: [{ name: 'a.pdf', size: MB }, { name: 'b.pdf', size: 6 * MB }] })).rejects.toThrow(/5 MB/)
    expect(m.getUser).not.toHaveBeenCalled()
  })

  it('does not look up a subscription', async () => {
    await middleware(file(MB))
    expect(m.getUserSubscriptionPlan).not.toHaveBeenCalled()
  })
})

describe('the real size of the downloaded file', () => {
  const MB = 1024 * 1024
  const names = ['a.pdf', 'a.docx', 'a.txt', 'a.csv', 'a.xlsx']
  const bytes = (size: number) => new Blob([new Uint8Array(size)])
  const statuses = () => m.calls.filter((call) => call.startsWith('status:'))
  const failure = () =>
    (m.update.mock.calls.find(([arg]) => arg.data.uploadStatus === 'FAILED')?.[0] as { data: { failureReason: string } } | undefined)?.data
      .failureReason

  const run = (name: string, size: number) => {
    vi.stubGlobal('fetch', async () => ({ ok: true, blob: async () => bytes(size) }))
    return onUploadComplete({ metadata: { userId: 'u1' } as never, file: { key: `k-${name}`, name, ufsUrl: 'http://storage/x' } })
  }

  beforeEach(() => {
    vi.resetAllMocks()
    vi.unstubAllEnvs()
    m.calls.length = 0
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.spyOn(console, 'log').mockImplementation(() => {})
    m.findFirst.mockResolvedValue(null)
    m.create.mockResolvedValue({ id: 'f1', name: 'a' })
    m.findUnique.mockResolvedValue({ id: 'f1' })
    m.update.mockImplementation(async ({ data }: { data: { uploadStatus?: string; processingStage?: string } }) => {
      m.calls.push(`status:${data.uploadStatus ?? data.processingStage}`)
    })
    m.updateMany.mockResolvedValue({ count: 1 })
    m.loadDocuments.mockResolvedValue([{ pageContent: 'some text' }])
    m.countPdfPages.mockResolvedValue(1)
    m.indexingPlan.mockReturnValue('none')
  })

  it.each(names)('takes a %s of exactly 5 MB', async (name) => {
    await run(name, 5 * MB)
    expect(m.loadDocuments).toHaveBeenCalled()
    expect(statuses()).toEqual(['status:SUCCESS'])
  })

  it.each(names)('refuses a %s one byte over 5 MB, whatever the browser reported, before reading it', async (name) => {
    await run(name, 5 * MB + 1)
    expect(m.loadDocuments).not.toHaveBeenCalled()
    expect(m.indexDocuments).not.toHaveBeenCalled()
    expect(statuses()).toEqual(['status:FAILED'])
    expect(failure()).toMatch(/5\.0 MB.*largest.*5 MB|It is 5\.0 MB/)
  })

  it('says the real size of a much larger file', async () => {
    await run('a.pdf', 9 * MB)
    expect(failure()).toBe('It is 9.0 MB. The largest that can be uploaded is 5 MB.')
  })
})

describe('what a file is shown as once it is read', () => {
  const stored = { key: 'k9', name: 'huge.txt', ufsUrl: 'http://storage/k9' }
  const run = () => onUploadComplete({ metadata: { userId: 'u1' } as never, file: stored })
  const successUpdate = () =>
    m.update.mock.calls.map(([arg]) => arg.data).find((data: { uploadStatus?: string }) => data.uploadStatus === 'SUCCESS')

  beforeEach(() => {
    vi.resetAllMocks()
    m.calls.length = 0
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.spyOn(console, 'log').mockImplementation(() => {})
    vi.stubGlobal('fetch', async () => ({ ok: true, blob: async () => new Blob(['x']) }))
    m.findFirst.mockResolvedValue(null)
    m.create.mockResolvedValue({ id: 'f1', name: 'huge.txt' })
    m.findUnique.mockResolvedValue({ id: 'f1' })
    m.update.mockResolvedValue({})
    m.updateMany.mockResolvedValue({ count: 1 })
    m.loadDocuments.mockResolvedValue([{ pageContent: 'a'.repeat(450_000) }])
  })

  it('is ready, with no step left over, when a large file was fully indexed', async () => {
    m.indexingPlan.mockReturnValue('required')
    // every piece was embedded
    m.continueIndexing.mockResolvedValue({ done: 3, total: 3, isComplete: true, isBusy: false })
    await run()
    expect(successUpdate()).toEqual({ uploadStatus: 'SUCCESS', processingStage: null })
  })

  it('makes a large file usable after only a first slice, and shows it as partly prepared', async () => {
    m.indexingPlan.mockReturnValue('required')
    m.continueIndexing.mockResolvedValue({ done: 60, total: 480, isComplete: false, isBusy: false, stoppedBy: 'pieces' })
    await run()
    // 60 pieces, not all 480, which is about a minute of embedding instead of eight
    expect(m.continueIndexing).toHaveBeenCalledWith(expect.objectContaining({ upTo: 60 }))
    expect(successUpdate()).toEqual({ uploadStatus: 'SUCCESS', processingStage: 'PARTIAL' })
  })

  it('is only partly indexed when indexing of a large file stopped (quota, or an error)', async () => {
    m.indexingPlan.mockReturnValue('required')
    m.continueIndexing.mockResolvedValue({ done: 20, total: 480, isComplete: false, isBusy: false, stoppedBy: 'error', error: '429 quota' })
    await run()
    expect(successUpdate()).toEqual({ uploadStatus: 'SUCCESS', processingStage: 'PARTIAL' })
  })

  it('is ready when it is sent whole, as indexing is not needed', async () => {
    m.indexingPlan.mockReturnValue('none')
    await run()
    expect(successUpdate()).toEqual({ uploadStatus: 'SUCCESS', processingStage: null })
  })
})
