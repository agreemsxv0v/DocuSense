// The partial-search test: when only part of a large file is prepared, how often are the passages that
// answer a question still found? It uses the embeddings saved by the search test, so it makes no request
// and costs nothing (a question or a piece without a saved embedding is left out and counted).
// Run it with: GEMINI_API_KEY=offline npx vitest run --config vitest.eval.config.ts eval/partial.eval
//
// Compared, at several shares of the file prepared:
//   current   nothing can be searched until every piece is saved, so the answer waits for all of them
//   in order  the pieces saved are the first ones of the file (a try that has run for a while)
//   priority  the pieces that match the question's words are saved first, then the rest in order
// Both partial ways search the whole file by its words, and the saved pieces by meaning.

import { createHash } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { describe, it } from 'vitest'

import { SEARCH_CASES } from './search-cases'
import { HARD_CASES, type Need } from './search-hard-cases'
import { DOCS, type DocName } from './search-files'
import { combine, KEYWORD_EXTRA } from '@/lib/hybrid'
import { loadDocuments } from '@/lib/indexing'
import { embeddingOrder } from '@/lib/large-index'
import { toChunks } from '@/lib/save-chunks'

const TOP_K = 8
const SHARES = [0.05, 0.1, 0.25, 0.5]

const saved: Record<string, number[]> = JSON.parse(readFileSync(path.join(__dirname, '.embeddings.json'), 'utf8'))
const vectorOf = (type: string, text: string) => saved[createHash('sha256').update(`${type}\n${text}`).digest('hex')]

const cosine = (a: number[], b: number[]) => {
  let dot = 0, x = 0, y = 0
  for (let i = 0; i < a.length; i++) (dot += a[i]! * b[i]!), (x += a[i]! * a[i]!), (y += b[i]! * b[i]!)
  return dot / (Math.sqrt(x * y) || 1)
}

const flat = (text: string) => text.toLowerCase().replace(/\s+/g, '')
const names = (passage: string, about: string) => {
  const escaped = about.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/ /g, '\\s*')
  const end = /\d[a-z]?$/i.test(about) ? '(?![0-9a-z])' : ''
  return new RegExp(`${escaped}${end}`).test(passage.toLowerCase())
}
const holds = (passage: string, { fact, about }: Need) => flat(passage).includes(flat(fact)) && (!about || names(passage, about))

type Case = { group: string; doc: DocName; question: string; needs: Need[] }
const CASES: Case[] = [
  ...SEARCH_CASES.map((c): Case => ({ group: c.kind, doc: c.doc, question: c.question, needs: [{ fact: c.fact, about: c.about }] })),
  ...HARD_CASES.map((c): Case => ({ group: c.group, doc: c.doc, question: c.question, needs: c.needs })),
]

// the way the app puts it together for a file that is not complete (see bestParts in indexing.ts)
const search = (texts: string[], vectors: Map<number, number[]>, question: string, query: number[], isComplete: boolean) => {
  const byMeaning = Array.from(vectors.entries())
    .map(([i, v]) => ({ i, score: cosine(query, v) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, TOP_K)
    .map(({ i }) => texts[i]!)
  const partial = TOP_K + KEYWORD_EXTRA
  const options = isComplete ? undefined : { keywordLimit: partial, extra: Math.max(KEYWORD_EXTRA, partial - byMeaning.length) }
  return combine(question, texts, byMeaning, undefined, options).passages
}

type Result = 'answered' | 'misleading' | 'nothing'
const judge = (passages: string[], needs: Need[]): Result => {
  if (!passages.length) return 'nothing'
  const found = needs.every((need) => passages.some((p) => holds(p, need)))
  return found ? 'answered' : 'misleading'
}

describe('partial search', () => {
  it('compares searching a partly prepared file with waiting for all of it', async () => {
    const texts: Partial<Record<DocName, string[]>> = {}
    for (const doc of Array.from(new Set(CASES.map((c) => c.doc)))) {
      const documents = await loadDocuments(new Blob([await DOCS[doc].make()]), DOCS[doc].name)
      texts[doc] = toChunks(documents)
    }

    type Row = { group: string; full: Result; at: Record<string, Record<'order' | 'priority', Result>> }
    const rows: Row[] = []
    let skipped = 0
    for (const test of CASES) {
      const all = texts[test.doc]!
      const query = vectorOf('RETRIEVAL_QUERY', test.question)
      const vectors = all.map((t) => vectorOf('RETRIEVAL_DOCUMENT', t))
      if (!query || vectors.some((v) => !v)) {
        skipped++
        continue
      }
      const vectorAt = (places: number[]) => new Map(places.map((i) => [i, vectors[i]!]))
      const everyPlace = all.map((_, i) => i)
      const row: Row = { group: test.group, full: judge(search(all, vectorAt(everyPlace), test.question, query, true), test.needs), at: {} }

      for (const share of SHARES) {
        const count = Math.max(1, Math.ceil(all.length * share))
        const order = everyPlace.slice(0, count)
        const priority = embeddingOrder(all, new Set(everyPlace), test.question).slice(0, count)
        row.at[share] = {
          order: judge(search(all, vectorAt(order), test.question, query, count >= all.length), test.needs),
          priority: judge(search(all, vectorAt(priority), test.question, query, count >= all.length), test.needs),
        }
      }
      rows.push(row)
    }

    const percent = (list: Row[], pick: (r: Row) => Result, want: Result) =>
      list.length ? `${Math.round((list.filter((r) => pick(r) === want).length / list.length) * 100)}%` : '-'
    const cell = (list: Row[], pick: (r: Row) => Result) =>
      `${percent(list, pick, 'answered')} / ${percent(list, pick, 'misleading')} / ${percent(list, pick, 'nothing')}`
    const line = (label: string, list: Row[]) =>
      `| ${label} | ${list.length} | ${cell(list, (r) => r.full)} | ${SHARES.map((s) => `${cell(list, (r) => r.at[s]!.order)} | ${cell(list, (r) => r.at[s]!.priority)}`).join(' | ')} |`

    const heads = SHARES.map((s) => `${s * 100}% in order | ${s * 100}% priority`).join(' | ')
    const table = [
      `| Questions | Count | All prepared | ${heads} |`,
      `|---|---|---|${'---|'.repeat(SHARES.length * 2)}`,
    ]
    const groups = Array.from(new Set(rows.map((r) => r.group)))
    const report = [
      '# Partial search test',
      '',
      'Each cell is: **answered** / passages found but without the answer (the model is told not to guess) /',
      'no passage at all (the user is told the file is still being prepared). The share is of the pieces of each',
      'document (these documents have 12 to 81 pieces; a real large book has about 450). "Current" waits for every piece, so it answers 0% until the whole file is prepared.',
      `Questions left out for lack of a saved embedding: ${skipped}.`,
      '',
      ...table,
      line('**All questions**', rows),
      ...groups.map((g) => line(g, rows.filter((r) => r.group === g))),
      '',
      '## Documents',
      '',
      '| Document | Pieces |',
      '|---|---|',
      ...Object.entries(texts).map(([doc, t]) => `| ${doc} | ${t!.length} |`),
      '',
    ].join('\n')
    writeFileSync(path.join(__dirname, 'partial-score.md'), report)
    console.log(report)
  }, 300_000)
})
