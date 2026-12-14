// Files indexed before pieces followed the headings are indexed again, and their
// old pieces are never mixed with the new ones.

import { createHash } from 'node:crypto'
import { Document } from 'langchain/document'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const m = vi.hoisted(() => {
  type Saved = { id: string; values: number[]; metadata: { text: string } }
  return { spaces: new Map<string, Map<string, Saved>>(), embed: vi.fn() }
})

const space = (name: string) => {
  if (!m.spaces.has(name)) m.spaces.set(name, new Map())
  return m.spaces.get(name)!
}

// an index that keeps what it is given, apart by namespace, as Pinecone does
vi.mock('./pinecone', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./pinecone')>()),
  getIndex: async () => ({
    fetch: async ({ namespace, ids }: { namespace: string; ids: string[] }) => ({
      records: Object.fromEntries(ids.filter((id) => space(namespace).has(id)).map((id) => [id, space(namespace).get(id)])),
    }),
    upsert: async ({ namespace, records }: { namespace: string; records: { id: string; values: number[]; metadata: { text: string } }[] }) => {
      for (const record of records) space(namespace).set(record.id, record)
    },
    query: async ({ namespace, topK }: { namespace: string; topK: number }) => ({
      matches: Array.from(space(namespace).values()).slice(0, topK),
    }),
    deleteAll: async ({ namespace }: { namespace: string }) => void m.spaces.delete(namespace),
  }),
}))
vi.mock('./gemini', () => ({ EMBEDDING_BATCH: 20, embed: m.embed }))
vi.mock('uploadthing/server', () => ({ UTApi: class {} }))

import { deleteChunks } from './cleanup'
import { documentsFromExtractedText, PAGE_BREAK } from './ocr'
import { getContext, indexDocuments } from './indexing'
import { namespaceOf } from './pinecone'
import { splitByStructure } from './structure'

const page = (n: number, words: number) =>
  `Chapter ${n}\n` + Array.from({ length: words }, (_, i) => `word${n}x${i}`).join(' ')

// a file given as its text, so nothing has to be downloaded
const file = (id: string, pages: number) => ({
  id,
  name: 'a.pdf',
  url: '',
  extractedText: Array.from({ length: pages }, (_, i) => page(i + 1, 500)).join(PAGE_BREAK),
})

// as the app left a file before: pieces of another kind, under the file's own id
const indexTheOldWay = (id: string) => {
  for (let i = 0; i < 40; i++) space(id).set(`${id}-${i}`, { id: `${id}-${i}`, values: [1], metadata: { text: `OLD PIECE ${i}` } })
}

const newTexts = (id: string) => Array.from(space(namespaceOf(id)).values(), (r) => r.metadata.text)

beforeEach(() => {
  vi.stubEnv('PINECONE_API_KEY', 'test')
  m.spaces.clear()
  m.embed.mockReset()
  m.embed.mockImplementation(async (texts: string[]) => texts.map(() => [1]))
})

describe('a file indexed the old way', () => {
  it('is indexed again on its next question, and only new pieces are used', async () => {
    const small = file('s', 8) // about 35,000 characters
    indexTheOldWay('s')

    const context = await getContext([small], 'where is word3x7 written', () => {})

    expect(context.isComplete).toBe(false)
    expect(context.text).not.toContain('OLD PIECE')
    expect(newTexts('s')).toEqual(splitByStructure(documentsFromExtractedText(small.extractedText)))
    // left as it was: nothing reads it any more
    expect(space('s').size).toBe(40)
  })

  it('when large, is read whole at once and indexed after the answer', async () => {
    const big = file('b', 24) // about 110,000 characters
    indexTheOldWay('b')
    const later: (() => Promise<void>)[] = []

    const first = await getContext([big], 'where is word3x7 written', () => {}, [], (_id, work) => later.push(work))
    expect(first.isComplete).toBe(true)
    expect(first.text).not.toContain('OLD PIECE')
    expect(m.embed).not.toHaveBeenCalled()
    expect(later).toHaveLength(1)

    await later[0]!()
    const second = await getContext([big], 'where is word3x7 written', () => {})
    expect(second.isComplete).toBe(false)
    expect(second.text).not.toContain('OLD PIECE')
  })

  it('has both its old and its new pieces removed when deleted', async () => {
    indexTheOldWay('s')
    indexTheOldWay('s_v2')
    indexTheOldWay('s_v3')
    await indexDocuments('s', [new Document({ pageContent: page(1, 500) })])
    await deleteChunks('s')
    expect(m.spaces.size).toBe(0)
  })
})

describe('pieces already saved', () => {
  it('are saved again when they now read differently', async () => {
    const documents = [new Document({ pageContent: page(1, 500) })]
    space(namespaceOf('x')).set('x-0', { id: 'x-0', values: [1], metadata: { text: 'STALE' } })

    await indexDocuments('x', documents)

    expect(newTexts('x')).toEqual(splitByStructure(documents))
  })

  // If this fails, files are now cut differently. Raise CHUNKING in pinecone.ts, so
  // that pieces of the two kinds are never kept together, then put the new value here.
  it('are kept apart from pieces cut in another way', () => {
    const sample = [1, 2, 3].map(
      (n) => new Document({ pageContent: `# Part ${n}\n${page(n, 700)}\n| a | b |\n| 1 | 2 |`, metadata: { loc: { pageNumber: n } } })
    )
    const fingerprint = createHash('sha256').update(splitByStructure(sample).join('\f')).digest('hex').slice(0, 12)
    expect({ version: namespaceOf('f'), fingerprint }).toEqual({ version: 'f_v4', fingerprint: '3d54f7203dc4' })
  })
})
