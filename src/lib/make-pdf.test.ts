import { describe, expect, it } from 'vitest'
import { PDFDocument, StandardFonts } from 'pdf-lib'
import { drawable, makePdf, parseMarkdown, wrapText } from './make-pdf'

describe('parseMarkdown', () => {
  it('reads headings, lists, tables and rules', () => {
    const blocks = parseMarkdown(
      '# Title\nSome text\nmore text\n\n- one\n  - nested\n1. first\n\n| A | B |\n|---|---|\n| 1 | 2 |\n\n---'
    )
    expect(blocks.map((b) => b.type)).toEqual(['heading', 'paragraph', 'item', 'item', 'item', 'table', 'rule'])
    expect(blocks[1]).toMatchObject({ text: 'Some text more text' })
    expect(blocks[3]).toMatchObject({ depth: 1 })
    expect(blocks[4]).toMatchObject({ marker: '1.' })
    expect(blocks[5]).toEqual({ type: 'table', rows: [['A', 'B'], ['1', '2']] })
  })
})

describe('wrapText', () => {
  it('wraps and splits a word wider than the line', async () => {
    const doc = await PDFDocument.create()
    const font = await doc.embedFont(StandardFonts.Helvetica)
    const lines = wrapText('alpha beta gamma delta', font, 12, 60)
    expect(lines.length).toBeGreaterThan(1)
    for (const line of wrapText('x'.repeat(200), font, 12, 100)) {
      expect(font.widthOfTextAtSize(line, 12)).toBeLessThanOrEqual(100)
    }
  })
})

describe('makePdf', () => {
  it('makes a valid PDF and replaces characters it cannot draw', async () => {
    const markdown = '# Summary\nPrice is €5 → done, नमस्ते.\n\n' + '- point\n'.repeat(3) + '\n| Name | Total |\n|---|---|\n| A | 1 |'
    const bytes = await makePdf({ title: 'Test report', markdown, source: 'file.pdf' })
    const loaded = await PDFDocument.load(bytes)
    expect(loaded.getPageCount()).toBe(1)
    expect(loaded.getTitle()).toBe('Test report')
  })

  it('adds pages for long content', async () => {
    const markdown = Array.from({ length: 120 }, (_, i) => `Line number ${i} of the report.`).join('\n\n')
    const loaded = await PDFDocument.load(await makePdf({ title: 'Long', markdown }))
    expect(loaded.getPageCount()).toBeGreaterThan(2)
  })

  it('handles an empty body', async () => {
    const loaded = await PDFDocument.load(await makePdf({ title: 'Empty', markdown: '' }))
    expect(loaded.getPageCount()).toBe(1)
  })
})

describe('drawable', () => {
  it('keeps units readable instead of turning them into question marks', async () => {
    const doc = await PDFDocument.create()
    const font = await doc.embedFont(StandardFonts.Helvetica)
    expect(drawable('B12 164 pg/mL, 5.3 μIU/mL, 25 °C, H₂O, 10²', font)).toBe('B12 164 pg/mL, 5.3 µIU/mL, 25 °C, H2O, 10²')
    expect(drawable('नमस्ते', font)).toMatch(/^\?+$/)
  })
})

describe('narrow space', () => {
  it('wraps text into a width smaller than one letter without looping forever', async () => {
    const doc = await PDFDocument.create()
    const font = await doc.embedFont(StandardFonts.Helvetica)
    const lines = wrapText('Hemoglobin 14.5', font, 12, 2)
    expect(lines.join('').replace(/ /g, '')).toBe('Hemoglobin14.5')
  })

  it('makes a table with many columns and one very long cell', async () => {
    const header = '| Test | Value | Unit | Low | High | Status | Note | Flag | Extra |'
    const row = '| ALT | 20 | U/L | 0 | 45 | ok | ' + 'a very long note about this result '.repeat(8) + '| - | - |'
    const bytes = await makePdf({ title: 'Lab', markdown: [header, '|---|---|---|---|---|---|---|---|---|', row, row].join('\n') })
    expect((await PDFDocument.load(bytes)).getPageCount()).toBeGreaterThanOrEqual(1)
  }, 10_000)
})
