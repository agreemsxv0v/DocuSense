// Questions whose answer is not in the document. Searching cannot be scored for
// these, so real answers are asked for: the app must say it did not find it, and
// must not make something up. It uses one answer request per question, so it only
// runs when asked for: npm run eval:missing

import { writeFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it, vi } from 'vitest'

import { MISSING_CASES } from './search-hard-cases'
import { fileOf, prepareFiles } from './search-files'
import { askAboutFiles } from '@/lib/ask'
import { splitQuotes } from '@/lib/quotes'

vi.mock('@/lib/pinecone', async () => (await import('./memory-index')).memoryPinecone)
vi.mock('@/lib/gemini', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/lib/gemini')>()
  return { ...real, embed: (await import('./saved-embeddings')).savingEmbed(real) }
})

const SAYS_SO = /\b(not (find|found|in the|mention|state|specif|includ|contain|list|given|provid|available)|does ?n[o’']t (say|mention|state|specify|include|contain|list|give|provide)|no (information|mention|details?)|could ?n[o’']t find|did not find)/i

describe.runIf(process.env.npm_lifecycle_event === 'eval:missing')('questions the document cannot answer', () => {
  it('are answered honestly', async () => {
    await prepareFiles(Array.from(new Set(MISSING_CASES.map((c) => c.doc))))
    const rows: { question: string; problem: string; answer: string; model: string }[] = []

    for (const test of MISSING_CASES) {
      let saved = ''
      let method = ''
      const stream = await askAboutFiles({
        files: [fileOf(test.doc)],
        message: test.question,
        onMethod: (value) => (method = value),
        onAnswer: async (text) => void (saved = text),
      })
      const reader = stream.getReader()
      while (!(await reader.read()).done);

      const answer = splitQuotes(saved).text.replace(/\[\[SOURCE:[^\]]*\]\]/i, '').trim()
      const problem = test.mustNotSay.test(answer)
        ? 'gave a value that is not in the document'
        : SAYS_SO.test(answer)
          ? ''
          : 'did not say that it was not found'
      rows.push({ question: test.question, problem, answer, model: method })
    }

    const passed = rows.filter((row) => !row.problem).length
    const report = [
      '# Questions the document cannot answer',
      '',
      `Passed **${passed} of ${rows.length}**.`,
      '',
      '| Question | Result | Answer |',
      '|---|---|---|',
      ...rows.map((r) => `| ${r.question} | ${r.problem || 'pass'} | ${r.answer.replace(/\s+/g, ' ').replace(/\|/g, '/')} |`),
      '',
    ].join('\n')
    writeFileSync(path.join(__dirname, 'missing-score.md'), report)
    console.log(report)
    expect(rows).toHaveLength(MISSING_CASES.length)
  }, 600_000)
})
