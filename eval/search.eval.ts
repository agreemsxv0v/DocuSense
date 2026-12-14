// The search test: are the passages that answer a question among those found, and
// how high? No answer is written, so it costs no answer quota, and embeddings are
// saved, so running it again with unchanged passages costs nothing.
// Run it with: npm run eval:search

import { writeFileSync } from 'node:fs'
import path from 'node:path'
import { beforeAll, describe, expect, it, vi } from 'vitest'

import { SEARCH_CASES } from './search-cases'
import { HARD_CASES, type Need } from './search-hard-cases'
import { DOCS, fileOf, prepareFiles, type DocName } from './search-files'
import { getContext } from '@/lib/indexing'

vi.mock('@/lib/pinecone', async () => (await import('./memory-index')).memoryPinecone)
vi.mock('@/lib/gemini', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/lib/gemini')>()
  return { ...real, embed: (await import('./saved-embeddings')).savingEmbed(real) }
})

type Case = { set: 'first 30' | 'new'; group: string; doc: DocName; question: string; needs: Need[] }

const CASES: Case[] = [
  ...SEARCH_CASES.map((c): Case => ({
    set: 'first 30',
    group: c.kind,
    doc: c.doc,
    question: c.question,
    needs: [{ fact: c.fact, about: c.about }],
  })),
  ...HARD_CASES.map((c): Case => ({ set: 'new', ...c })),
]

// spacing differs from how a file was laid out, so it is left out of comparisons
const flat = (text: string) => text.toLowerCase().replace(/\s+/g, '')

/** "KX-50" is not found in "KX-500" or "KX-50S". */
const names = (passage: string, about: string) => {
  const escaped = about.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/ /g, '\\s*')
  const end = /\d[a-z]?$/i.test(about) ? '(?![0-9a-z])' : ''
  return new RegExp(`${escaped}${end}`).test(passage.toLowerCase())
}

const holds = (passage: string, { fact, about }: Need) =>
  flat(passage).includes(flat(fact)) && (!about || names(passage, about))

type Row = Case & {
  /** place of the passage by which every fact is there, from 1; 0 when one is missing */
  factAt: number
  /** the same, but each fact beside what says which thing it is about */
  answerAt: number
  passages: number
  isWhole: boolean
}

describe('search', () => {
  let files: Awaited<ReturnType<typeof prepareFiles>>
  beforeAll(async () => {
    files = await prepareFiles(Object.keys(DOCS) as DocName[])
  })

  it('finds the passages for each question', async () => {
    // a fact that is not in its document would look like a fault of the search
    for (const test of CASES) {
      for (const { fact } of test.needs) {
        expect(flat(files[test.doc].text), `${test.doc} lacks "${fact}"`).toContain(flat(fact))
      }
    }

    const rows: Row[] = []
    for (const test of CASES) {
      const context = await getContext([fileOf(test.doc)], test.question, () => {})
      // the app reads everything when searching looks unsafe: nothing to score then
      if (context.isComplete) {
        rows.push({ ...test, factAt: 0, answerAt: 0, passages: 0, isWhole: true })
        continue
      }

      const passages = context.text.split('\n\n---\n\n')
      // the last of the places where each fact first turns up
      const place = (needs: Need[]) => {
        const places = needs.map((need) => passages.findIndex((passage) => holds(passage, need)) + 1)
        return places.includes(0) ? 0 : Math.max(...places)
      }

      rows.push({
        ...test,
        factAt: place(test.needs.map(({ fact }) => ({ fact }))),
        answerAt: place(test.needs),
        passages: passages.length,
        isWhole: false,
      })
    }

    const line = (label: string, list: Row[]) => {
      const searched = list.filter((row) => !row.isWhole)
      const percent = (good: (row: Row) => boolean) =>
        searched.length ? `${Math.round((searched.filter(good).length / searched.length) * 100)}%` : '-'
      const rank = searched.reduce((sum, r) => sum + (r.answerAt ? 1 / r.answerAt : 0), 0) / (searched.length || 1)
      return `| ${label} | ${list.length} | ${list.length - searched.length} | ${percent((r) => r.factAt > 0)} | ${percent((r) => r.answerAt > 0)} | ${percent((r) => r.answerAt > 0 && r.answerAt <= 3)} | ${percent((r) => r.answerAt === 1)} | ${rank.toFixed(2)} |`
    }
    const head = [
      '| Questions | Count | Read whole | Fact found | Answer found | Top 3 | First | Rank score |',
      '|---|---|---|---|---|---|---|---|',
    ]
    const of = (set: Case['set']) => rows.filter((row) => row.set === set)
    const groups = (list: Row[]) =>
      Array.from(new Set(list.map((row) => row.group))).map((group) =>
        line(group, list.filter((row) => row.group === group))
      )

    const report = [
      '# Search test',
      '',
      '**Fact found**: the found passages hold every fact asked for. **Answer found**: and each is beside',
      'what says which thing it is about. **Top 3 / First**: that happens within the first 3 passages, or',
      'in the first one. **Read whole**: the app did not search, so the question is not scored.',
      '',
      '## Summary',
      '',
      ...head,
      line('First 30 (regression)', of('first 30')),
      line('New, harder', of('new')),
      line('**All**', rows),
      '',
      '## New questions by kind',
      '',
      ...head,
      ...groups(of('new')),
      '',
      '## First 30 by kind',
      '',
      ...head,
      ...groups(of('first 30')),
      '',
      '## Documents',
      '',
      '| File | Characters |',
      '|---|---|',
      ...(Object.keys(DOCS) as DocName[]).map(
        (doc) => `| ${DOCS[doc].name} | ${files[doc].text.length.toLocaleString('en-US')} |`
      ),
      '',
      '## Every question',
      '',
      '| Question | Kind | Fact at | Answer at | Passages |',
      '|---|---|---|---|---|',
      ...rows.map((r) =>
        r.isWhole
          ? `| ${r.question} | ${r.group} | read whole | read whole | - |`
          : `| ${r.question} | ${r.group} | ${r.factAt || '**missed**'} | ${r.answerAt || '**missed**'} | ${r.passages} |`
      ),
      '',
    ].join('\n')

    writeFileSync(path.join(__dirname, 'search-score.md'), report)
    console.log(report.split('## Every question')[0])
    console.log(
      report
        .split('\n')
        .filter((l) => /\*\*missed\*\*|read whole \|/.test(l))
        .join('\n')
    )
  }, 900_000)
})
