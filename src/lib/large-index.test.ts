// The preparing of a large file for search, against an index and a database kept in memory. The index can
// be made slow to show what was just saved, as the real one is, and the database applies the same
// conditions as the real updates do, in one step, so two requests cannot both win the lease.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

type Row = Record<string, unknown> & { id: string }
const m = vi.hoisted(() => ({
  rows: new Map<string, Record<string, unknown>>(),
  store: new Map<string, { values: number[]; metadata: { text: string }; visibleAt: number }>(),
  upserts: [] as string[][],
  embedded: [] as string[],
  // how long a saved piece takes to show in the list and in fetches
  delayMs: 0,
  // time that one embedding batch takes
  batchMs: 0,
  failAfterBatches: Infinity,
  batches: 0,
  onEmbed: undefined as undefined | (() => void),
}))

const matches = (row: Record<string, unknown>, where: Record<string, unknown>): boolean =>
  Object.entries(where).every(([key, want]) => {
    if (key === 'OR') return (want as Record<string, unknown>[]).some((option) => matches(row, option))
    const have = row[key]
    if (want === null) return have === null || have === undefined
    if (want instanceof Date || typeof want !== 'object') return (have as unknown) === want
    const { lt } = want as { lt?: Date }
    return lt !== undefined && have instanceof Date && have.getTime() < lt.getTime()
  })

vi.mock('@/db', () => ({
  db: {
    file: {
      // one synchronous step: the condition and the change cannot be split by another request
      updateMany: async ({ where, data }: { where: Record<string, unknown>; data: Record<string, unknown> }) => {
        let count = 0
        for (const row of Array.from(m.rows.values())) {
          if (matches(row, where)) {
            Object.assign(row, data)
            count++
          }
        }
        return { count }
      },
      findUnique: async ({ where }: { where: { id: string } }) => m.rows.get(where.id) ?? null,
    },
  },
}))

vi.mock('./gemini', () => ({
  EMBEDDING_BATCH: 20,
  embed: async (texts: string[]) => {
    m.batches++
    m.onEmbed?.()
    if (m.batches > m.failAfterBatches) throw new Error('429 quota')
    if (m.batchMs) vi.setSystemTime(Date.now() + m.batchMs)
    m.embedded.push(...texts)
    return texts.map(() => [1, 0])
  },
}))
vi.mock('./follow-up', () => ({ searchQuestion: async () => '' }))
vi.mock('./pinecone', () => ({
  namespaceOf: (id: string) => `${id}_v4`,
  getIndex: async () => ({
    fetch: async ({ ids }: { ids: string[] }) => ({
      records: Object.fromEntries(
        ids.filter((id) => (m.store.get(id)?.visibleAt ?? Infinity) <= Date.now()).map((id) => [id, m.store.get(id)!])
      ),
    }),
    upsert: async ({ records }: { records: { id: string; values: number[]; metadata: { text: string } }[] }) => {
      m.upserts.push(records.map((r) => r.id))
      for (const r of records) m.store.set(r.id, { ...r, visibleAt: Date.now() + m.delayMs })
    },
    listPaginated: async ({ prefix, paginationToken }: { prefix: string; paginationToken?: string }) => {
      const ids = Array.from(m.store.entries())
        .filter(([id, v]) => id.startsWith(prefix) && v.visibleAt <= Date.now())
        .map(([id]) => id)
        .sort()
      const from = Number(paginationToken ?? 0)
      const next = from + 100 < ids.length ? String(from + 100) : undefined
      return { vectors: ids.slice(from, from + 100).map((id) => ({ id })), pagination: next ? { next } : undefined }
    },
  }),
}))

import { LEASE_MS } from '@/config/large-index'
import { prismaLease } from './index-lease'
import { continueIndexing, embeddingOrder, listSaved } from './large-index'
import { toChunks } from './save-chunks'
import { documentsFromExtractedText } from './ocr'

// about 790,000 characters: 434 pieces, over what can be sent whole
const paragraph = (i: number) => `Paragraph ${i}. ${'lorem ipsum dolor sit amet '.repeat(5)}`
const text = Array.from({ length: 5_200 }, (_, i) => (i === 4_100 ? 'The vault code is ZX-9931 for the north door.' : paragraph(i))).join('\n\n')
const documents = documentsFromExtractedText(text)
const texts = toChunks(documents)
const TOTAL = texts.length
const row = (id = 'big') => m.rows.get(id)!
const run = (options: Partial<Parameters<typeof continueIndexing>[0]> = {}) =>
  continueIndexing({ file: { id: 'big' }, documents, budgetMs: 240_000, ...options })
const placesOf = (ids: string[]) => ids.map((id) => Number(id.split('-')[1]))

describe('preparing a large file for search', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-01-01T12:00:00Z'))
    m.rows.clear()
    m.rows.set('big', { id: 'big', processingStage: 'PARTIAL', chunksTotal: null, chunksDone: null, indexLeaseOwner: null, indexLeaseUntil: null })
    m.store.clear()
    m.upserts.length = 0
    m.embedded.length = 0
    m.delayMs = 0
    m.batchMs = 0
    m.failAfterBatches = Infinity
    m.batches = 0
    m.onEmbed = undefined
  })
  afterEach(() => vi.useRealTimers())

  it('makes enough pieces to need several batches', () => {
    expect(TOTAL).toBeGreaterThan(400)
  })

  describe('when it runs to the end', () => {
    it('saves every piece once, records the progress, shows the file as ready and lets go', async () => {
      const result = await run()
      expect(result).toMatchObject({ done: TOTAL, total: TOTAL, isComplete: true, isBusy: false })
      expect(m.embedded.length).toBe(TOTAL)
      expect(new Set(m.upserts.flat()).size).toBe(TOTAL)
      expect(row()).toMatchObject({ chunksDone: TOTAL, chunksTotal: TOTAL, processingStage: null, indexLeaseOwner: null, indexLeaseUntil: null })
    })

    it('leaves a file that is not complete shown as partly prepared, with its progress', async () => {
      const result = await run({ upTo: 60 })
      expect(result).toMatchObject({ done: 60, isComplete: false, stoppedBy: 'pieces' })
      expect(row()).toMatchObject({ chunksDone: 60, chunksTotal: TOTAL, processingStage: 'PARTIAL', indexLeaseOwner: null })
    })
  })

  describe('which pieces come first', () => {
    it('puts the pieces with the words of the question first, then the others from the start', () => {
      const missing = new Set(texts.map((_, i) => i))
      const order = embeddingOrder(texts, missing, 'What is the vault code for the north door?')
      const vault = texts.findIndex((t) => t.includes('ZX-9931'))
      expect(order[0]).toBe(vault)
      expect(new Set(order).size).toBe(TOTAL)
      // the rest follow in order
      const rest = order.filter((place, i) => i >= 40 && !order.slice(0, 40).includes(place))
      expect(rest).toEqual([...rest].sort((a, b) => a - b))
    })

    it('skips pieces that are saved already', () => {
      const missing = new Set([5, 6, 7])
      expect(embeddingOrder(texts, missing, 'vault code')).toEqual([5, 6, 7])
    })

    it('embeds the piece the question asks about in the first batch, and every piece only once', async () => {
      const vault = texts.findIndex((t) => t.includes('ZX-9931'))
      await run({ question: 'What is the vault code for the north door?', upTo: 20 })
      expect(placesOf(m.upserts[0]!)).toContain(vault)

      await run({ question: 'What is the vault code for the north door?' })
      const ids = m.upserts.flat()
      expect(new Set(ids).size).toBe(ids.length)
      expect(m.store.size).toBe(TOTAL)
    })
  })

  describe('when time or the quota runs out', () => {
    it('stops starting batches after the budget, and the next try embeds only what is missing', async () => {
      m.batchMs = 30_000
      const first = await run({ budgetMs: 100_000 })
      expect(first.stoppedBy).toBe('time')
      expect(first.isComplete).toBe(false)
      const savedFirst = m.store.size
      expect(savedFirst).toBe(80)

      m.batchMs = 0
      const second = await run()
      expect(second.isComplete).toBe(true)
      expect(m.embedded.length).toBe(TOTAL)
      const ids = m.upserts.flat()
      expect(new Set(ids).size).toBe(TOTAL)
    })

    it('keeps what was saved on a rate limit, says so, and lets go of the file', async () => {
      m.failAfterBatches = 3
      const result = await run()
      expect(result).toMatchObject({ done: 60, isComplete: false, stoppedBy: 'error', isRateLimited: true })
      expect(row()).toMatchObject({ chunksDone: 60, indexLeaseOwner: null, processingStage: 'PARTIAL' })

      m.failAfterBatches = Infinity
      const again = await run()
      expect(again.isComplete).toBe(true)
      expect(m.embedded.length).toBe(TOTAL)
    })

    it('does not call a file complete after an interruption, however many tries', async () => {
      for (let i = 0; i < 4; i++) {
        m.batches = 0
        m.failAfterBatches = 2
        const result = await run()
        expect(result.isComplete).toBe(false)
        expect(row().processingStage).toBe('PARTIAL')
      }
      expect(m.store.size).toBe(160)
    })
  })

  describe('with the right to prepare the file', () => {
    it('gives it to one of two requests that ask at the same moment', async () => {
      const [a, b] = await Promise.all([run({ owner: 'a' }), run({ owner: 'b' })])
      expect([a.isBusy, b.isBusy].sort()).toEqual([false, true])
      expect(m.embedded.length).toBe(TOTAL)
      expect(new Set(m.upserts.flat()).size).toBe(TOTAL)
    })

    it('gives it to one of many requests, and nothing is embedded twice', async () => {
      const results = await Promise.all(Array.from({ length: 8 }, (_, i) => run({ owner: `o${i}` })))
      expect(results.filter((r) => !r.isBusy)).toHaveLength(1)
      expect(m.embedded.length).toBe(TOTAL)
    })

    it('reports a busy file with its last known progress, and embeds nothing', async () => {
      row().indexLeaseOwner = 'someone'
      row().indexLeaseUntil = new Date(Date.now() + LEASE_MS)
      const result = await run({ owner: 'me', file: { id: 'big', chunksDone: 120 } })
      expect(result).toMatchObject({ isBusy: true, done: 120, total: TOTAL, isComplete: false })
      expect(m.batches).toBe(0)
    })

    it('stops when someone has taken the file over, and does not touch what they hold', async () => {
      // while 'a' embeds its second batch, its right has run out and 'b' has been given it
      m.onEmbed = () => {
        if (m.batches === 2) {
          row().indexLeaseOwner = 'b'
          row().indexLeaseUntil = new Date(Date.now() + LEASE_MS)
        }
      }
      const result = await run({ owner: 'a' })

      expect(result.stoppedBy).toBe('lease')
      // it did not start a third batch, as it was no longer the one allowed to
      expect(m.batches).toBe(2)
      // and it did not let go of, or renew, the right that 'b' holds
      expect(row()).toMatchObject({ indexLeaseOwner: 'b' })
      expect(row().chunksDone).not.toBe(TOTAL)
    })

    it('is not given up by someone else, and not renewed by someone else', async () => {
      expect(await prismaLease.acquire('big', 'a')).toBe(true)
      expect(await prismaLease.acquire('big', 'b')).toBe(false)
      expect(await prismaLease.renew('big', 'b', { done: 5, total: 9 })).toBe(false)
      await prismaLease.release('big', 'b')
      expect(row().indexLeaseOwner).toBe('a')
      expect(row().chunksDone).toBeNull()
      expect(await prismaLease.renew('big', 'a', { done: 5, total: 9 })).toBe(true)
      expect(row()).toMatchObject({ chunksDone: 5, chunksTotal: 9 })
      await prismaLease.release('big', 'a')
      expect(row().indexLeaseOwner).toBeNull()
    })

    it('lets the holder ask again, and anyone once it has run out', async () => {
      expect(await prismaLease.acquire('big', 'a')).toBe(true)
      expect(await prismaLease.acquire('big', 'a')).toBe(true)
      vi.setSystemTime(Date.now() + LEASE_MS + 1)
      expect(await prismaLease.acquire('big', 'b')).toBe(true)
      expect(row().indexLeaseOwner).toBe('b')
    })

    it('does not touch another file', async () => {
      m.rows.set('other', { id: 'other', indexLeaseOwner: null, indexLeaseUntil: null })
      await prismaLease.acquire('big', 'a')
      expect(m.rows.get('other')!.indexLeaseOwner).toBeNull()
    })
  })

  describe('when the index is slow to show what was saved', () => {
    it('shows nothing for a few seconds, then everything', async () => {
      m.delayMs = 8_000
      await run({ upTo: 60 })
      expect((await listSaved('big')).size).toBe(0)
      vi.setSystemTime(Date.now() + 8_001)
      expect((await listSaved('big')).size).toBe(60)
    })

    it('waits for the list to catch up when it takes over just after a holder, and embeds nothing twice', async () => {
      m.delayMs = 8_000
      await run({ upTo: 60 })
      expect(m.embedded.length).toBe(60)

      const second = run()
      await vi.advanceTimersByTimeAsync(20_000)
      const result = await second
      expect(result.isComplete).toBe(true)
      // 60 were embedded by the first, the other pieces by the second, and none of them twice
      expect(m.embedded.length).toBe(TOTAL)
      expect(new Set(m.embedded).size).toBe(new Set(texts).size)
    })

    it('does not wait for ever for pieces that the index never shows', async () => {
      row().chunksTotal = TOTAL
      row().chunksDone = 100
      const second = run()
      await vi.advanceTimersByTimeAsync(60_000)
      const result = await second
      // the count recorded was not true of this index, so it carried on and finished
      expect(result.isComplete).toBe(true)
    })

    it('ignores a count recorded for a file that was cut into a different number of pieces', async () => {
      row().chunksTotal = 999
      row().chunksDone = 500
      const before = Date.now()
      const result = await run()
      expect(result.isComplete).toBe(true)
      expect(Date.now() - before).toBeLessThan(5_000)
    })

    it('never counts a piece that is not shown as saved as complete, only the ones it wrote itself', async () => {
      m.delayMs = 60_000
      const result = await run({ upTo: 40 })
      // it knows what it saved even though the list shows none of it yet
      expect(result.done).toBe(40)
      expect((await listSaved('big')).size).toBe(0)
    })
  })

  describe('with pieces from an older cut of the same file', () => {
    it('does not count saved pieces beyond the end of the file', async () => {
      m.store.set(`big-${TOTAL + 5}`, { values: [1, 0], metadata: { text: 'old' }, visibleAt: 0 })
      const result = await run()
      expect(result.isComplete).toBe(true)
      expect(result.done).toBe(TOTAL)
    })
  })
})
