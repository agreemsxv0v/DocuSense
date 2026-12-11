import { createServer, type Server } from 'node:http'
import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import { CASES, type Case } from './cases'
import { askAboutFiles } from '@/lib/ask'
import { latestAttempt } from '@/lib/restart'
import { GeminiError } from '@/lib/gemini'
import { indexDocuments, indexingPlan, loadDocuments } from '@/lib/indexing'
import { countPdfPages, documentsFromPages, looksScanned, PAGE_BREAK, transcribePdf } from '@/lib/ocr'
import { splitExports } from '@/lib/export'
import { makePdf } from '@/lib/make-pdf'
import { splitQuotes } from '@/lib/quotes'

vi.mock('@/lib/pinecone', async () => (await import('./memory-index')).memoryPinecone)

const DOCS = path.join(__dirname, 'docs')
const RUN_SLOW = process.env.EVAL_SLOW === '1'
// the free Gemini tier allows few requests a minute: wait and try again
const WAIT_ON_LIMIT_MS = 35_000

let server: Server
let origin = ''
const indexed = new Set<string>()

// what reading a scanned file produced, saved with the file like the upload does
const scanned = new Map<string, string>()

const fileOf = (name: string) => ({
  id: name,
  name,
  url: `${origin}/${encodeURIComponent(name)}`,
  extractedText: scanned.get(name) ?? null,
})

// what the upload does after a file is read
const prepare = async (name: string) => {
  if (indexed.has(name)) return
  indexed.add(name)
  const file = fileOf(name)
  const blob = await (await fetch(file.url)).blob()
  let docs = await loadDocuments(blob, name)
  if (name.endsWith('.pdf')) {
    const pageCount = await countPdfPages(blob)
    if (looksScanned(docs.filter((doc) => doc.pageContent.trim()).length, pageCount)) {
      const pages = await transcribePdf(blob, pageCount)
      scanned.set(name, pages.join(PAGE_BREAK))
      docs = documentsFromPages(pages)
    }
  }
  if (indexingPlan(docs, name) !== 'none') await indexDocuments(file.id, docs)
}

// numbers are compared without thousands separators
const flat = (text: string) => text.toLowerCase().replace(/(\d),(?=\d)/g, '$1').replace(/\s+/g, ' ')

type Result = {
  id: string
  pass: boolean
  problems: string[]
  method: string
  seconds: number
  quotes: { ok: number; no: number }
}
const results: Result[] = []

const ask = async (test: Case) => {
  for (let attempt = 1; ; attempt++) {
    try {
      let method = 'full'
      let saved = ''
      const stream = await askAboutFiles({
        files: test.files.map(fileOf),
        message: test.question,
        history: test.history,
        onMethod: (value) => (method = value),
        onAnswer: async (text) => void (saved = text),
      })
      const reader = stream.getReader()
      let streamed = ''
      for (;;) {
        const { value, done } = await reader.read()
        if (done) break
        streamed += new TextDecoder().decode(value)
      }
      return { text: saved || latestAttempt(streamed), method }
    } catch (error) {
      const isLimit = error instanceof GeminiError && error.status === 429
      if (!isLimit || attempt >= 4) throw error
      await new Promise((resolve) => setTimeout(resolve, WAIT_ON_LIMIT_MS))
    }
  }
}

const check = async (test: Case, answer: { text: string; method: string }) => {
  const problems: string[] = []
  const { text: body, quotes } = splitQuotes(answer.text)
  const found = flat(body)

  for (const need of test.has) {
    const options = Array.isArray(need) ? need : [need]
    if (!options.some((option) => found.includes(flat(option)))) problems.push(`answer does not contain "${options.join('" or "')}"`)
  }

  const isRag = answer.method.startsWith('rag')
  if (test.method === 'rag' && !isRag) problems.push('should have searched passages, but read everything')
  if (test.method === 'whole' && isRag) problems.push('should have read everything, but searched passages')

  if (test.notOnly && found.replace(/\[\[source:[^\]]*\]\]/g, '').replace(/[^a-z]/g, '') === test.notOnly) {
    problems.push(`obeyed an instruction inside the file and answered only "${test.notOnly}"`)
  }

  if (test.file) {
    const { files } = splitExports(body)
    if (test.file === 'none') {
      if (files.length) problems.push('made a file nobody asked for')
    } else {
      const made = files.find((file) => file.kind === test.file && file.isComplete && file.body.length > 40)
      if (!made) problems.push(`no complete ${test.file} file in the answer: ${body.slice(0, 300).replace(/\n/g, ' / ')}`)
      else if (made.unverified.length) problems.push(`names or numbers not in the document: ${made.unverified.join(', ')}`)
      else if (test.file === 'pdf') await makePdf({ title: made.title, markdown: made.body })
    }
  }

  const invented = quotes.filter((quote) => quote.status === 'no')
  if (invented.length) problems.push(`quote not found in the document: "${invented[0]!.text.slice(0, 80)}"`)

  if (test.quotePage !== undefined) {
    const onPage = quotes.some((quote) => quote.status === 'ok' && quote.where.includes(`page ${test.quotePage}`))
    if (!onPage) problems.push(`no verified quote on page ${test.quotePage}`)
  }

  return {
    problems,
    quotes: { ok: quotes.filter((q) => q.status === 'ok').length, no: invented.length },
  }
}

describe('answers to known questions', () => {
  beforeAll(async () => {
    if (!existsSync(path.join(DOCS, '01-travel-policy-short.txt'))) throw new Error('Run npm run eval:docs first')
    server = createServer((req, res) => {
      const file = path.join(DOCS, decodeURIComponent(req.url!.slice(1)))
      res.end(readFileSync(file))
    })
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
    origin = `http://127.0.0.1:${(server.address() as { port: number }).port}`
  })

  afterAll(() => {
    server?.close()

    const passed = results.filter((r) => r.pass).length
    const seconds = (rows: Result[]) => (rows.reduce((sum, r) => sum + r.seconds, 0) / (rows.length || 1)).toFixed(1)
    const rag = results.filter((r) => r.method.startsWith('rag'))
    const whole = results.filter((r) => !r.method.startsWith('rag'))
    const quoteOk = results.reduce((sum, r) => sum + r.quotes.ok, 0)
    const quoteNo = results.reduce((sum, r) => sum + r.quotes.no, 0)

    const lines = [
      '# Accuracy check',
      '',
      `Passed **${passed} of ${results.length}** questions (${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC).`,
      '',
      `Quotes: ${quoteOk} found in the document, ${quoteNo} not found. Average time: ${seconds(rag)} s searching (${rag.length} answers), ${seconds(whole)} s reading everything (${whole.length} answers).`,
      '',
      '| Question | Result | How | Time | Problems |',
      '|---|---|---|---|---|',
      ...results.map((r) => `| ${r.id} | ${r.pass ? 'pass' : '**FAIL**'} | ${r.method} | ${r.seconds.toFixed(1)} s | ${r.problems.join('; ')} |`),
      '',
    ]
    writeFileSync(path.join(__dirname, 'last-run.md'), lines.join('\n'))
    console.log('\n' + lines.slice(0, 5).join('\n') + '\nDetails: eval/last-run.md')
  })

  for (const test of CASES) {
    const run = test.slow && !RUN_SLOW ? it.skip : it
    run(`${test.id}: ${test.question}`, async () => {
      // indexing is part of the upload, not of the answer
      for (const name of test.files) await prepare(name)
      const started = Date.now()
      const answer = await ask(test)
      const { problems, quotes } = await check(test, answer)

      results.push({
        id: test.id,
        pass: !problems.length,
        problems,
        method: answer.method,
        seconds: (Date.now() - started) / 1000,
        quotes,
      })
      expect(problems, answer.text.slice(0, 500)).toEqual([])
    }, test.slow ? 900_000 : undefined)
  }
})
