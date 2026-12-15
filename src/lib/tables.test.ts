// Tables of a PDF: cells stay apart, column titles stay with their rows, and a
// name in a row can be found by searching for it.

import { PDFDocument, StandardFonts } from 'pdf-lib'
import { describe, expect, it } from 'vitest'
import { findQuotePieces } from './highlight'
import { loadDocuments } from './indexing'
import { makeDocx } from './make-docx'
import { combine, rankByKeywords } from './hybrid'
import { makePdf } from './make-pdf'
import { readPdf } from './pdf-read'
import { verifyQuotes } from './quotes'
import { splitByStructure } from './structure'

const MODELS = ['KY-50', 'KY-50S', 'KY-55', 'KY-500', 'KY-550']
const row = (name: string, i: number) => [name, `${300 + i * 13} kg`, `${(1.5 + i * 0.07).toFixed(2)} m/s`, `BL-${4400 + i}`]
const HEADER = ['Model', 'Max load', 'Belt speed', 'Spare belt']
const table = (names: string[]) =>
  [HEADER, HEADER.map(() => '---'), ...names.map(row)].map((cells) => `| ${cells.join(' | ')} |`).join('\n')

const read = async (bytes: Uint8Array) => readPdf(new Blob([Buffer.from(bytes)]))
const text = async (markdown: string) =>
  (await read(await makePdf({ title: 'Drives', markdown }))).map((d) => d.pageContent).join('\n')

/** Text placed by hand, as other programs lay out a page: [words, left, from the top]. */
const placed = async (...pages: [string, number, number][][]) => {
  const pdf = await PDFDocument.create()
  const font = await pdf.embedFont(StandardFonts.Helvetica)
  for (const items of pages) {
    const page = pdf.addPage([600, 800])
    for (const [words, x, top] of items) page.drawText(words, { x, y: 800 - top, size: 10, font })
  }
  return read(await pdf.save())
}

describe('reading a table', () => {
  it('keeps names, numbers and units of a row apart', async () => {
    const lines = (await text(table(MODELS))).split('\n')
    expect(lines).toContain('Model | Max load | Belt speed | Spare belt')
    expect(lines).toContain('KY-55 | 326 kg | 1.64 m/s | BL-4402')
  })

  it('does not break up words or make cells of bullets and section numbers', async () => {
    const [page] = await placed([
      ['4.1', 50, 100], ['Training', 90, 100],
      ['•', 50, 120], ['Wear gloves', 68, 120],
      // one word written in two pieces that touch
      ['Pal', 50, 140], ['letiser', 64.45, 140],
    ])
    expect(page!.pageContent).toBe('4.1 Training\n• Wear gloves\nPalletiser')
  })

  it('leaves ordinary sentences as they were', async () => {
    const sentence = 'The operator checks the guard and records the time before the shift starts.'
    expect(await text(sentence)).toContain(sentence)
  })

  it('can still be quoted and highlighted', async () => {
    const context = `[Page 1]\n${await text(table(MODELS))}`
    for (const quote of ['KY-55 | 326 kg | 1.64 m/s | BL-4402', 'KY-55 326 kg 1.64 m/s BL-4402']) {
      expect(verifyQuotes(`[[QUOTE: "${quote}"]]`, context)).toContain('[[QUOTE|ok|page 1|')
    }
    expect(findQuotePieces(['KY-55', '326 kg', '1.64 m/s', 'BL-4402'], 'KY-55 | 326 kg')).toEqual([0, 1])
  })
})

// Not fixed. These tests hold what happens today, so that a fix is noticed.
describe('known limits of tables', () => {
  it('reads a Word table one cell to a line', async () => {
    const blob = await makeDocx({ title: 'Drives', markdown: table(['KY-55']) })
    const lines = (await loadDocuments(blob, 'drives.docx'))[0]!.pageContent.split('\n').filter(Boolean)

    expect(lines).toEqual(expect.arrayContaining(['KY-55', '300 kg', '1.50 m/s', 'BL-4400']))
    expect(lines.some((line) => line.includes('KY-55') && line.includes('300 kg'))).toBe(false)
  })

  it('does not mark an empty cell of a PDF table, so later values move left', async () => {
    const at = (cells: string[], top: number): [string, number, number][] =>
      cells.flatMap((cell, i) => (cell ? [[cell, 50 + i * 130, top] as [string, number, number]] : []))
    const [page] = await placed([...at(HEADER, 100), ...at(['KY-55', '', '1.64 m/s', 'BL-4402'], 120)])

    // "1.64 m/s" now stands where the maximum load would be
    expect(page!.pageContent).toContain('KY-55 | 1.64 m/s | BL-4402')
  })
})

describe('searching a table', () => {
  const filler = (name: string) =>
    Array.from({ length: 14 }, (_, i) => `The drive ${name} is looked over on round ${i} by the crew.`).join(' ')
  const sections = ['KY-50', 'KY-500'].map((name) => `## ${name}\n\n${filler(name)}`).join('\n\n')

  it('finds a row by its exact machine name, not by one that looks alike', async () => {
    const chunks = splitByStructure(await read(await makePdf({ title: 'Drives', markdown: `## Ratings\n\n${table(MODELS)}\n\n${sections}` })))
    const holding = chunks.findIndex((chunk) => chunk.includes('KY-55 | 326 kg'))
    expect(rankByKeywords('What is the maximum load of the KY-55?', chunks, 3)).toContain(holding)

    // even when the search by meaning missed it
    const { passages } = combine('maximum load of the KY-55', chunks, [chunks.at(-1)!])
    expect(passages.some((passage) => passage.includes('KY-55 | 326 kg'))).toBe(true)
  })

  it('gives the column titles with every part of a long table', async () => {
    const names = Array.from({ length: 150 }, (_, i) => `KX-${700 + i}`)
    const chunks = splitByStructure(await read(await makePdf({ title: 'Drives', markdown: table(names) })))
    const parts = chunks.filter((chunk) => /KX-\d{3} \|/.test(chunk))
    expect(parts.length).toBeGreaterThan(2)
    for (const part of parts) expect(part).toContain('Model | Max load | Belt speed | Spare belt')
    for (const name of names) expect(chunks.some((chunk) => chunk.includes(`${name} |`))).toBe(true)
  })

  it('gives them to a table that runs on to a page without them', async () => {
    const line = (cells: string[], top: number): [string, number, number][] =>
      cells.map((cell, i) => [cell, 50 + i * 130, top])
    const documents = await placed(
      [...line(HEADER, 700), ...line(row('KY-50', 0), 720), ...line(row('KY-55', 2), 740)],
      [...line(row('KY-500', 3), 60), ...line(row('KY-550', 4), 80)]
    )
    const second = splitByStructure(documents).find((chunk) => chunk.includes('KY-500'))!
    expect(second).toContain('Model | Max load | Belt speed | Spare belt\nKY-500 | 339 kg')
  })
})
