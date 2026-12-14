// The search test: is the passage that answers a question among those found, and
// how high? No answer is written, so it costs no answer quota, and embeddings are
// saved, so running it again with unchanged passages costs nothing.
// Run it with: npm run eval:search

import { createHash } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { beforeAll, describe, expect, it, vi } from 'vitest'

import { handbook, manual, SEARCH_CASES, type SearchCase } from './search-cases'
import { getContext, indexDocuments, loadDocuments } from '@/lib/indexing'
import { makePdf } from '@/lib/make-pdf'
import { findLikelyTypos } from '@/lib/question'

vi.mock('@/lib/pinecone', async () => (await import('./memory-index')).memoryPinecone)

vi.mock('@/lib/gemini', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/lib/gemini')>()
  const SAVED = path.join(__dirname, '.embeddings.json')
  const saved: Record<string, number[]> = existsSync(SAVED) ? JSON.parse(readFileSync(SAVED, 'utf8')) : {}
  const key = (type: string, text: string) => createHash('sha256').update(`${type}\n${text}`).digest('hex')

  const embed: typeof real.embed = async (texts, type, isUrgent) => {
    const missing = texts.filter((text) => !saved[key(type, text)])
    if (missing.length) {
      const vectors = await real.embed(missing, type, isUrgent)
      missing.forEach((text, i) => (saved[key(type, text)] = vectors[i]!))
      writeFileSync(SAVED, JSON.stringify(saved))
    }
    return texts.map((text) => saved[key(type, text)]!)
  }
  return { ...real, embed }
})

const PDFS = { manual: manual(), handbook: handbook() }

type File = { id: string; name: string; url: string }
const files = {} as Record<SearchCase['doc'], File>

// spacing differs from how a PDF was laid out, so it is left out of comparisons
const flat = (text: string) => text.toLowerCase().replace(/\s+/g, '')

type Row = SearchCase & {
  /** place of the first passage that holds the fact, from 1; 0 when none does */
  factAt: number
  /** and of the first that also says what the fact is about */
  answerAt: number
  passages: number
}
const rows: Row[] = []

describe('search', () => {
  beforeAll(async () => {
    const real = globalThis.fetch
    const made = new Map<string, Uint8Array>()

    for (const [name, markdown] of Object.entries(PDFS) as [SearchCase['doc'], string][]) {
      const bytes = await makePdf({ title: `Sample ${name}`, markdown, date: new Date('2026-01-01') })
      const url = `https://search-test.invalid/${name}.pdf`
      files[name] = { id: name, name: `${name}.pdf`, url }
      made.set(url, bytes)
      // indexing is part of the upload, so it is done before the questions
      await indexDocuments(name, await loadDocuments(new Blob([Buffer.from(bytes)]), `${name}.pdf`))
    }

    // the files are not stored anywhere: asking for one gives the bytes made above
    vi.stubGlobal('fetch', (input: RequestInfo | URL, init?: RequestInit) => {
      const bytes = made.get(String(input))
      return bytes ? Promise.resolve(new Response(Buffer.from(bytes))) : real(input, init)
    })
  })

  it('finds the passages for each question', async () => {
    for (const test of SEARCH_CASES) {
      const context = await getContext([files[test.doc]], test.question, () => {})
      // the app reads everything when searching looks unsafe: nothing to score then
      if (context.isComplete) {
        const typos = findLikelyTypos(test.question, PDFS[test.doc])
        console.log(`NOT SEARCHED: ${test.question}`, JSON.stringify(typos))
        continue
      }

      const passages = context.text.split('\n\n---\n\n').map(flat)
      const first = (needs: string[]) =>
        passages.findIndex((passage) => needs.every((need) => passage.includes(flat(need)))) + 1

      rows.push({
        ...test,
        factAt: first([test.fact]),
        answerAt: first([test.fact, ...(test.about ? [test.about] : [])]),
        passages: passages.length,
      })
    }

    const percent = (list: Row[], good: (row: Row) => boolean) =>
      `${Math.round((list.filter(good).length / list.length) * 100)}%`
    const line = (label: string, list: Row[]) =>
      `| ${label} | ${list.length} | ${percent(list, (r) => r.factAt > 0)} | ${percent(list, (r) => r.answerAt > 0)} | ${percent(list, (r) => r.answerAt > 0 && r.answerAt <= 3)} | ${(list.reduce((sum, r) => sum + (r.answerAt ? 1 / r.answerAt : 0), 0) / list.length).toFixed(2)} |`

    const kinds = Array.from(new Set(rows.map((row) => row.kind)))
    const report = [
      '# Search test',
      '',
      '**Fact found**: a found passage holds the fact. **Answer found**: the same passage also says',
      'what the fact is about. **Top 3**: that passage is one of the first three. **Rank score**:',
      '1.00 when it is always first, 0.50 when it is typically second.',
      '',
      '| Questions | Count | Fact found | Answer found | Top 3 | Rank score |',
      '|---|---|---|---|---|---|',
      line('**All**', rows),
      ...kinds.map((kind) => line(kind, rows.filter((row) => row.kind === kind))),
      '',
      '| Question | Fact at | Answer at | Passages |',
      '|---|---|---|---|',
      ...rows.map((r) => `| ${r.question} | ${r.factAt || '-'} | ${r.answerAt || '**missed**'} | ${r.passages} |`),
      '',
    ].join('\n')

    writeFileSync(path.join(__dirname, 'search-score.md'), report)
    console.log(report)
  })
})
