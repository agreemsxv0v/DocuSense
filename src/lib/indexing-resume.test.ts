// Indexing a large file can stop part way: the free embedding quota runs out, a save fails, or the
// server is stopped after 5 minutes. These tests keep Pinecone in memory and check that a partly
// indexed file is never searched or called complete, that a later try embeds only what is missing,
// and that no piece is ever saved twice.

import { beforeEach, describe, expect, it, vi } from 'vitest'

type Saved = { values: number[]; metadata: { text: string } }
const m = vi.hoisted(() => ({
  store: new Map<string, Saved>(),
  upserts: [] as string[][],
  queries: 0,
  embeds: [] as { n: number; task: string }[],
  // how many batches of a document may be embedded before the quota is out
  quota: Infinity,
  // a batch number whose embedding never finishes, as when the server is stopped
  hangAt: -1,
  failUpsertAt: -1,
}))

vi.mock('./gemini', () => ({
  EMBEDDING_BATCH: 20,
  embed: async (texts: string[], task: string) => {
    m.embeds.push({ n: texts.length, task })
    if (task === 'RETRIEVAL_DOCUMENT') {
      const batch = m.embeds.filter((c) => c.task === 'RETRIEVAL_DOCUMENT').length
      if (batch === m.hangAt) return new Promise<number[][]>(() => {})
      if (batch > m.quota) throw new Error('429 quota')
    }
    return texts.map(() => [1, 0])
  },
}))
vi.mock('./follow-up', () => ({ searchQuestion: async () => '' }))
vi.mock('./pinecone', () => ({
  namespaceOf: (id: string) => `${id}_v4`,
  getIndex: async () => ({
    fetch: async ({ ids }: { ids: string[] }) => ({
      records: Object.fromEntries(ids.filter((id) => m.store.has(id)).map((id) => [id, m.store.get(id)!])),
    }),
    upsert: async ({ records }: { records: { id: string; values: number[]; metadata: { text: string } }[] }) => {
      if (m.failUpsertAt === m.upserts.length) throw new Error('save failed')
      m.upserts.push(records.map((r) => r.id))
      for (const r of records) m.store.set(r.id, { values: r.values, metadata: r.metadata })
    },
    query: async ({ topK }: { topK: number }) => {
      m.queries++
      return { matches: Array.from(m.store.values()).slice(0, topK).map((v) => ({ metadata: v.metadata })) }
    },
  }),
}))

import { getContext, indexDocuments } from './indexing'
import { documentsFromExtractedText } from './ocr'

// about 790,000 characters, over the 600,000 that can be sent whole, so it has to be indexed
const text = Array.from({ length: 5_200 }, (_, i) => `Paragraph ${i}. ${'lorem ipsum dolor sit amet '.repeat(5)}`).join('\n\n')
const documents = documentsFromExtractedText(text)
const file = { id: 'big', name: 'big.txt', url: '', extractedText: text }
const ask = (onIndexed: (id: string) => unknown, question = 'What does paragraph 40 say?') =>
  getContext([file], question, () => {}, [], undefined, onIndexed)
const documentBatches = () => m.embeds.filter((c) => c.task === 'RETRIEVAL_DOCUMENT').length

describe('interrupted indexing of a large file', () => {
  beforeEach(() => {
    m.store.clear()
    m.upserts.length = 0
    m.embeds.length = 0
    m.queries = 0
    m.quota = Infinity
    m.hangAt = -1
    m.failUpsertAt = -1
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  it('makes more pieces than fit in one embedding batch', async () => {
    const { texts } = await indexDocuments('big', documents)
    expect(texts.length).toBeGreaterThan(400)
    expect(m.store.size).toBe(texts.length)
  })

  describe('when the quota runs out', () => {
    it('keeps the whole batches saved before, in order, each id once', async () => {
      m.quota = 5
      await expect(indexDocuments('big', documents)).rejects.toThrow('429')
      const ids = m.upserts.flat()
      expect(ids).toEqual(Array.from({ length: 100 }, (_, i) => `big-${i}`))
    })

    it('never searches the partial index, and does not call it complete', async () => {
      m.quota = 5
      await expect(indexDocuments('big', documents)).rejects.toThrow('429')
      const onIndexed = vi.fn()
      m.queries = 0
      await expect(ask(onIndexed)).rejects.toThrow('429')
      expect(m.queries).toBe(0)
      expect(onIndexed).not.toHaveBeenCalled()
      // and what was saved is still just what was saved: nothing was added to look finished
      expect(m.store.size).toBe(100)
    })

    it('fails the same way on every question while the quota is out, saving nothing twice', async () => {
      m.quota = 5
      await expect(indexDocuments('big', documents)).rejects.toThrow('429')
      for (let i = 0; i < 3; i++) await expect(ask(vi.fn())).rejects.toThrow('429')
      const ids = m.upserts.flat()
      expect(new Set(ids).size).toBe(ids.length)
      expect(m.store.size).toBe(100)
    })
  })

  describe('when it resumes', () => {
    it('embeds only the missing pieces, then reports the file complete and searches it', async () => {
      m.quota = 5
      await expect(indexDocuments('big', documents)).rejects.toThrow('429')
      m.quota = Infinity
      m.upserts.length = 0
      m.embeds.length = 0

      const onIndexed = vi.fn()
      const context = await ask(onIndexed)
      const resumed = m.upserts.flat()

      expect(resumed.every((id) => Number(id.split('-')[1]) >= 100)).toBe(true)
      expect(resumed.length).toBe(m.store.size - 100)
      expect(new Set(resumed).size).toBe(resumed.length)
      expect(onIndexed).toHaveBeenCalledTimes(1)
      expect(onIndexed).toHaveBeenCalledWith('big')
      expect(context.isComplete).toBe(false)
    })

    it('searches the finished index on the next question and embeds only the question', async () => {
      await ask(vi.fn())
      m.embeds.length = 0
      m.queries = 0
      m.upserts.length = 0
      const onIndexed = vi.fn()
      await ask(onIndexed, 'What does paragraph 41 say?')

      expect(m.queries).toBe(1)
      expect(m.embeds.every((c) => c.task === 'RETRIEVAL_QUERY')).toBe(true)
      expect(m.upserts).toEqual([])
      // a file shown as partly indexed is cleared once the index is seen to be complete
      expect(onIndexed).toHaveBeenCalledWith('big')
    })

    it('resumes in steps across several questions and ends with every piece once', async () => {
      const { texts } = await indexDocuments('big', documents)
      m.store.clear()
      m.upserts.length = 0
      // each question gets three batches done before the quota stops it again
      for (const quota of [3, 3, 3, Infinity]) {
        m.embeds.length = 0
        m.quota = quota
        await ask(vi.fn()).catch(() => {})
      }
      const ids = m.upserts.flat()
      expect(ids.length).toBe(texts.length)
      expect(new Set(ids).size).toBe(texts.length)
      expect(m.store.size).toBe(texts.length)
    })
  })

  describe('when the server is stopped part way', () => {
    it('keeps the finished batches and starts the next try after them', async () => {
      m.hangAt = 6
      const killed = Symbol('stopped')
      const outcome = await Promise.race([
        indexDocuments('big', documents),
        new Promise((resolve) => setTimeout(() => resolve(killed), 100)),
      ])
      expect(outcome).toBe(killed)
      // five batches were saved; the sixth never finished, so none of it is half saved
      expect(m.store.size).toBe(100)

      m.hangAt = -1
      m.upserts.length = 0
      const { texts } = await indexDocuments('big', documents)
      expect(m.upserts.flat()[0]).toBe('big-100')
      expect(m.store.size).toBe(texts.length)
    })
  })

  describe('when a save fails', () => {
    it('leaves no half batch, and the next try repeats only that batch', async () => {
      m.failUpsertAt = 3
      await expect(indexDocuments('big', documents)).rejects.toThrow('save failed')
      expect(m.store.size).toBe(60)

      m.failUpsertAt = -1
      m.upserts.length = 0
      const { texts } = await indexDocuments('big', documents)
      expect(m.upserts.flat()[0]).toBe('big-60')
      expect(m.store.size).toBe(texts.length)
    })
  })

  describe('with two indexers at once (an upload and a question)', () => {
    it('leaves every piece once, whichever finishes first', async () => {
      await Promise.all([indexDocuments('big', documents), indexDocuments('big', documents)])
      const { texts } = await indexDocuments('big', documents)
      expect(m.store.size).toBe(texts.length)
      expect(new Set(m.store.keys()).size).toBe(texts.length)
      expect(Array.from(m.store.keys()).sort()).toEqual(Array.from({ length: texts.length }, (_, i) => `big-${i}`).sort())
    })

    it('does not embed again what a finished run saved', async () => {
      await indexDocuments('big', documents)
      m.embeds.length = 0
      await indexDocuments('big', documents)
      expect(documentBatches()).toBe(0)
    })
  })
})
