// A follow-up of a large file is rewritten before it is searched for, and a rewrite can lose the very name
// being asked about ("Jonathan Harker" became a question about "Dracula", a word that is in every piece).
// When the file is only partly prepared and the rewrite finds nothing, the question as asked is searched
// for too. Pinecone is kept in memory, and the rewrite is a fixed answer: Gemini is never called.

import { beforeEach, describe, expect, it, vi } from 'vitest'

type Saved = { values: number[]; metadata: { text: string } }
const m = vi.hoisted(() => ({
  store: new Map<string, Saved>(),
  // what the rewrite of the question says, or nothing to keep the question as it is
  rewrite: undefined as string | undefined,
  rewrites: 0,
}))

vi.mock('./gemini', () => ({
  EMBEDDING_BATCH: 20,
  embed: async (texts: string[]) => texts.map(() => [1, 0]),
}))
vi.mock('./follow-up', () => ({
  searchQuestion: async (question: string) => {
    m.rewrites++
    return m.rewrite ?? question
  },
}))
vi.mock('./pinecone', () => ({
  namespaceOf: (id: string) => `${id}_v4`,
  getIndex: async () => ({
    fetch: async ({ ids }: { ids: string[] }) => ({
      records: Object.fromEntries(ids.filter((id) => m.store.has(id)).map((id) => [id, m.store.get(id)!])),
    }),
    upsert: async ({ records }: { records: { id: string; values: number[]; metadata: { text: string } }[] }) => {
      for (const r of records) m.store.set(r.id, { values: r.values, metadata: r.metadata })
    },
    listPaginated: async ({ prefix }: { prefix: string }) => ({
      vectors: Array.from(m.store.keys()).filter((id) => id.startsWith(prefix)).map((id) => ({ id })),
    }),
    query: async ({ topK }: { topK: number }) => ({
      matches: Array.from(m.store.values()).slice(0, topK).map((v) => ({ metadata: v.metadata })),
    }),
  }),
}))

import { combineWithFallback } from './hybrid'
import { getContext, indexDocuments } from './indexing'
import { documentsFromExtractedText } from './ocr'

// "Dracula" is in every paragraph, as the name is in the section line of every piece of the real book, so
// a question about it tells the pieces apart no better than no word at all. The name of the man being
// asked about is in 17 paragraphs, far apart: more pieces than a partial search may use.
const text = Array.from(
  { length: 5_200 },
  (_, i) =>
    `Paragraph ${i}. Dracula castle ${'lorem ipsum dolor sit amet '.repeat(5)}` +
    (i % 300 === 150 ? ' Jonathan Harker writes in his journal.' : '')
).join('\n\n')
const documents = documentsFromExtractedText(text)
const file = { id: 'book', name: 'book.txt', url: '', extractedText: text }

let logs: Record<string, unknown>[] = []
const ask = async (question: string, rewrite?: string) => {
  m.rewrite = rewrite
  logs = []
  const context = await getContext([file], question, () => {}, [], undefined, undefined)
  return context
}
const lastLog = () => logs.at(-1) as { notReady: boolean; files: Record<string, unknown>[] }

beforeEach(() => {
  m.store.clear()
  m.rewrite = undefined
  m.rewrites = 0
  logs = []
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.spyOn(console, 'info').mockImplementation((line: string) => {
    logs.push(JSON.parse(line))
  })
})

describe('a large file that is not prepared yet, asked after a rewrite lost the name', () => {
  it('finds nothing with the rewrite alone, which is how the not-ready reply came about', async () => {
    const context = await ask('Who is Dracula?')
    expect(context.partial).toEqual([{ name: 'book.txt', done: 0, total: expect.any(Number) }])
    expect(context.found).toEqual([])
  })

  it('finds 11 passages for the question as asked', async () => {
    const context = await ask('Jonathan Harker')
    expect(context.found).toHaveLength(11)
    expect(context.text).toContain('Jonathan Harker')
  })

  it('searches the original when the rewrite finds nothing, so the answer is not "not ready"', async () => {
    const context = await ask('Jonathan Harker', 'Who is Dracula?')
    expect(m.rewrites).toBe(1)
    expect(context.found).toHaveLength(11)
    expect(context.text).toContain('Jonathan Harker')
    expect(context.partial).toHaveLength(1)
    expect(lastLog()).toMatchObject({ notReady: false })
    expect(lastLog().files[0]).toMatchObject({ rewrittenHits: 0, fallbackRan: true, fallbackHits: 11 })
  })

  it('keeps the not-ready outcome when neither search finds anything', async () => {
    const context = await ask('Who is the zebra keeper?', 'Who is Dracula?')
    expect(context.found).toEqual([])
    expect(context.partial).toHaveLength(1)
    expect(lastLog()).toMatchObject({ notReady: true })
    expect(lastLog().files[0]).toMatchObject({ rewrittenHits: 0, fallbackRan: true, fallbackHits: 0 })
  })

  it('does not search again when the rewrite already found passages', async () => {
    const context = await ask('Who is Dracula?', 'Jonathan Harker')
    expect(context.found).toHaveLength(11)
    expect(lastLog().files[0]).toMatchObject({ rewrittenHits: 11, fallbackRan: false, fallbackHits: 0 })
  })

  it('does not search again when the original asks for the same words', async () => {
    await ask('Zebra keeper?', 'zebra  KEEPER')
    expect(lastLog().files[0]).toMatchObject({ fallbackRan: false })
  })

  it('leaves an ordinary follow-up as it was: the rewrite finds what it asks for', async () => {
    const context = await ask('and what about it?', 'What does Paragraph 4100 say?')
    expect(context.text).toContain('Paragraph 4100.')
    expect(lastLog().files[0]).toMatchObject({ fallbackRan: false })
  })

  it('writes no words of the question or the file in the log', async () => {
    await ask('Jonathan Harker', 'Who is Dracula?')
    const line = JSON.stringify(logs)
    expect(line).not.toMatch(/harker|dracula|jonathan|lorem|paragraph/i)
    expect(Object.keys(lastLog().files[0]!).sort()).toEqual(['done', 'fallbackHits', 'fallbackRan', 'rewrittenHits', 'total'])
  })
})

describe('a file that is completely prepared', () => {
  it('is searched as before, with no second search', async () => {
    await indexDocuments('book', documents)
    const context = await ask('Jonathan Harker', 'Who is Dracula?')
    expect(context.partial).toEqual([])
    expect(context.isComplete).toBe(false)
    expect(context.found.length).toBeGreaterThan(0)
    // too large to send whole, so asking for the whole document cannot help
    expect(context).toMatchObject({ isTooLarge: true })
    expect(lastLog().files[0]).toMatchObject({ done: null, fallbackRan: false, fallbackHits: 0 })
    expect(lastLog()).toMatchObject({ notReady: false })
  })
})

describe('combineWithFallback', () => {
  const texts = ['[Page 1]\nalpha beta', '[Page 2]\ngamma delta alpha', '[Page 3]\nepsilon', '[Page 4]\nzeta eta']
  const partly = { keywordLimit: 11, extra: 11 }

  it('uses only the first search when it found something', () => {
    const result = combineWithFallback('alpha', 'epsilon', texts, [], undefined, partly)
    expect(result.fallback).toEqual({ ran: false, hits: 0 })
    expect(result.passages).toEqual([texts[0], texts[1]])
  })

  it('adds the page and the passages of the original when the first found nothing', () => {
    const result = combineWithFallback('omega', 'epsilon', texts, [], undefined, partly)
    expect(result.fallback).toEqual({ ran: true, hits: 1 })
    expect(result.found.map((f) => f.page)).toEqual([3])
  })

  it('returns each passage once, also when meaning found one that the words find', () => {
    const result = combineWithFallback('omega', 'alpha', texts, [texts[1]!], undefined, partly)
    // the first search found the one by meaning, so there is nothing to repeat
    expect(result.fallback.ran).toBe(false)
    expect(new Set(result.passages).size).toBe(result.passages.length)
    const again = combineWithFallback('omega', 'alpha gamma', texts, [], undefined, partly)
    // both words of the original are looked for: the page that holds the rarer one comes alone
    expect(again.fallback.ran).toBe(true)
    expect(again.passages).toEqual([texts[1]])
    expect(new Set(again.passages).size).toBe(again.passages.length)
  })

  it('never repeats the search for a file that is completely prepared', () => {
    const result = combineWithFallback('omega', 'epsilon', texts, [], undefined)
    expect(result.fallback).toEqual({ ran: false, hits: 0 })
    expect(result.passages).toEqual([])
  })
})
