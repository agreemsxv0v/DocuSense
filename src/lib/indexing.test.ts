import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Document } from 'langchain/document'

const m = vi.hoisted(() => ({
  embed: vi.fn(),
  fetch: vi.fn(),
  upsert: vi.fn(),
  searchQuestion: vi.fn(),
}))

vi.mock('./gemini', () => ({ EMBEDDING_BATCH: 20, embed: m.embed }))
vi.mock('./follow-up', () => ({ searchQuestion: m.searchQuestion }))
vi.mock('./pinecone', () => ({
  namespaceOf: (fileId: string) => fileId,
  getIndex: async () => ({ fetch: m.fetch, upsert: m.upsert, listPaginated: async () => ({ vectors: [] }) }),
}))

import { getContext, indexDocuments, indexingPlan } from './indexing'

// about 30 chunks of roughly 2000 characters, so two batches of 20
const documents = [new Document({ pageContent: ('lorem ipsum dolor sit amet. ').repeat(2300) })]

describe('indexDocuments', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    m.embed.mockImplementation(async (texts: string[]) => texts.map(() => [1, 0]))
    m.fetch.mockResolvedValue({ records: {} })
  })

  it('reports progress after every batch it embeds', async () => {
    const onBatch = vi.fn()
    const { texts } = await indexDocuments('f1', documents, false, onBatch)

    expect(texts.length).toBeGreaterThan(20)
    expect(onBatch).toHaveBeenCalledTimes(Math.ceil(texts.length / 20))
    expect(m.embed).toHaveBeenCalledTimes(onBatch.mock.calls.length)
  })

  it('does not report batches that an earlier try already saved', async () => {
    const { texts } = await indexDocuments('f1', documents)
    m.embed.mockClear()
    m.fetch.mockImplementation(async ({ ids }: { ids: string[] }) => ({
      records: Object.fromEntries(
        ids.map((id) => [id, { values: [1, 0], metadata: { text: texts[Number(id.split('-')[1])] } }])
      ),
    }))
    const onBatch = vi.fn()
    await indexDocuments('f1', documents, false, onBatch)

    expect(m.embed).not.toHaveBeenCalled()
    expect(onBatch).not.toHaveBeenCalled()
  })

  it('stops, and keeps what is saved, when embedding fails', async () => {
    m.embed.mockResolvedValueOnce([...Array(20)].map(() => [1, 0])).mockRejectedValueOnce(new Error('429'))
    const onBatch = vi.fn()

    await expect(indexDocuments('f1', documents, false, onBatch)).rejects.toThrow('429')
    expect(m.upsert).toHaveBeenCalledTimes(1)
    expect(onBatch).toHaveBeenCalledTimes(1)
  })

  it('works without a progress callback', async () => {
    await expect(indexDocuments('f1', documents)).resolves.toBeDefined()
  })
})

describe('indexingPlan', () => {
  const text = (length: number) => [new Document({ pageContent: 'a'.repeat(length) })]

  beforeEach(() => {
    vi.stubEnv('GEMINI_API_KEY', 'key')
    vi.stubEnv('PINECONE_API_KEY', 'key')
  })

  it('leaves short files alone, as they are sent whole', () => {
    expect(indexingPlan(text(5_000), 'note.txt')).toBe('none')
    expect(indexingPlan(text(19_999), 'note.txt')).toBe('none')
  })

  it('indexes mid-size files in the background, up to the point they stop fitting', () => {
    expect(indexingPlan(text(20_000), 'report.txt')).toBe('background')
    expect(indexingPlan(text(200_000), 'report.docx')).toBe('background')
    expect(indexingPlan(text(600_000), 'report.pdf')).toBe('background')
  })

  it('requires indexing for files too big to send whole', () => {
    expect(indexingPlan(text(600_001), 'manual.txt')).toBe('required')
    expect(indexingPlan(text(600_001), 'big.csv')).toBe('required')
  })

  it('keeps mid-size spreadsheets whole', () => {
    expect(indexingPlan(text(300_000), 'orders.csv')).toBe('none')
    expect(indexingPlan(text(300_000), 'staff.XLSX')).toBe('none')
  })

  it('does nothing without the AI keys', () => {
    vi.stubEnv('PINECONE_API_KEY', '')
    expect(indexingPlan(text(700_000), 'manual.txt')).toBe('none')
    expect(indexingPlan(text(100_000), 'report.txt')).toBe('none')
  })
})

describe('getContext with a scanned file', () => {
  it('uses the saved text without downloading, and notes it came from a scan', async () => {
    const fetchSpy = vi.fn()
    vi.stubGlobal('fetch', fetchSpy)
    const file = { id: 'f1', name: 'scan.pdf', url: 'http://x', extractedText: 'Total 10\f\fPhone 555' }
    const { text } = await getContext([file], 'what is the phone number', () => {})

    expect(fetchSpy).not.toHaveBeenCalled()
    expect(text).toContain('scanned images')
    expect(text).toContain('[Page 1]\nTotal 10')
    expect(text).toContain('[Page 3]\nPhone 555')
  })
})

describe('getContext with a picture', () => {
  it('uses the saved text without downloading or page numbers, and notes it is a picture', async () => {
    const fetchSpy = vi.fn()
    vi.stubGlobal('fetch', fetchSpy)
    const file = { id: 'p1', name: 'receipt.JPG', url: 'http://x', extractedText: 'Total 10\n\n[What the picture shows]\nA shop receipt.' }
    const { text } = await getContext([file], 'what is the total', () => {})

    expect(fetchSpy).not.toHaveBeenCalled()
    expect(text).toContain('this file is a picture')
    expect(text).not.toContain('scanned images')
    expect(text).not.toContain('[Page')
    expect(text).toContain('Total 10')
    expect(text).toContain('[What the picture shows]\nA shop receipt.')
  })
})

describe('getContext with a file too large to read whole', () => {
  it('searches for what a follow-up question means', async () => {
    vi.resetAllMocks()
    m.searchQuestion.mockResolvedValue('Tell me more about the laptop budget')
    m.embed.mockImplementation(async (texts: string[]) => texts.map(() => [1, 0]))
    m.fetch.mockResolvedValue({ records: {} })
    const history = [{ isUserMessage: true, text: 'What is the laptop budget?' }]
    const file = { id: 'big', name: 'big.txt', url: '', extractedText: 'lorem ipsum dolor. '.repeat(33_000) }

    await getContext([file], 'Tell me more about that', () => {}, history)

    expect(m.searchQuestion).toHaveBeenCalledWith('Tell me more about that', history)
    expect(m.embed.mock.calls[0]![0]).toEqual(['Tell me more about the laptop budget'])
  })
})
