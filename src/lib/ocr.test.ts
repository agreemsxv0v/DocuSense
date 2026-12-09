import { beforeEach, describe, expect, it, vi } from 'vitest'

const m = vi.hoisted(() => ({ generateText: vi.fn() }))
vi.mock('./gemini', () => ({ generateText: m.generateText, OCR_MODEL: 'test-model' }))

import {
  countPdfPages,
  documentsFromExtractedText,
  documentsFromPages,
  looksScanned,
  MAX_SCAN_BYTES,
  PAGE_BREAK,
  parsePages,
  ScanError,
  transcribePdf,
} from './ocr'

describe('looksScanned', () => {
  it('is true when few pages have text', () => {
    expect(looksScanned(0, 3)).toBe(true)
    expect(looksScanned(1, 3)).toBe(true)
  })
  it('is false for a normal file, even with a blank page', () => {
    expect(looksScanned(2, 3)).toBe(false)
    expect(looksScanned(9, 10)).toBe(false)
  })
  it('is false for an empty count', () => {
    expect(looksScanned(0, 0)).toBe(false)
  })
})

describe('parsePages', () => {
  it('splits by page heading and keeps numbers', () => {
    const pages = parsePages('=== PAGE 1 ===\nHello\n=== PAGE 2 ===\n[no text]\n=== PAGE 3 ===\nBye', 1, 3)
    expect(Array.from(pages)).toEqual([[1, 'Hello'], [2, ''], [3, 'Bye']])
  })
  it('ignores pages outside the range', () => {
    expect(Array.from(parsePages('=== PAGE 9 ===\nx\n=== PAGE 10 ===\ny', 1, 1))).toEqual([])
  })
  it('takes pages in order when numbered from 1 in a later range', () => {
    const pages = parsePages('=== PAGE 1 ===\nA\n=== PAGE 2 ===\nB', 16, 30)
    expect(Array.from(pages)).toEqual([[16, 'A'], [17, 'B']])
  })
})

describe('documentsFromPages', () => {
  it('skips blank pages but keeps numbering', () => {
    const docs = documentsFromPages(['one', '', 'three'])
    expect(docs.map((d) => d.metadata.loc.pageNumber)).toEqual([1, 3])
  })
  it('round-trips saved text', () => {
    const docs = documentsFromExtractedText(['a', '', 'c'].join(PAGE_BREAK))
    expect(docs.map((d) => [d.metadata.loc.pageNumber, d.pageContent])).toEqual([[1, 'a'], [3, 'c']])
  })
})

describe('transcribePdf', () => {
  beforeEach(() => {
    m.generateText.mockReset()
  })

  it('reads 40 pages in chunks of 15', async () => {
    m.generateText.mockImplementation(async (_model: string, body: any) => {
      const [, from, to] = /pages (\d+) to (\d+)/.exec(body.contents[0].parts[1].text)!.map(Number) as number[]
      let out = ''
      for (let p = from!; p <= to!; p++) out += `=== PAGE ${p} ===\ntext ${p}\n`
      return out
    })
    const pages = await transcribePdf(new Blob(['x']), 40)
    expect(m.generateText).toHaveBeenCalledTimes(3)
    expect(pages).toHaveLength(40)
    expect(pages[39]).toBe('text 40')
  })

  it('refuses a file that is too large', async () => {
    const big = { size: MAX_SCAN_BYTES + 1 } as Blob
    await expect(transcribePdf(big, 3)).rejects.toBeInstanceOf(ScanError)
    expect(m.generateText).not.toHaveBeenCalled()
  })

  it('fails when most pages are not found in the answer', async () => {
    m.generateText.mockResolvedValue('I cannot read this.')
    await expect(transcribePdf(new Blob(['x']), 4)).rejects.toBeInstanceOf(ScanError)
  })
})

describe('countPdfPages', () => {
  it('counts pages of a minimal PDF', async () => {
    const pdf =
      '%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n' +
      '2 0 obj<</Type/Pages/Kids[3 0 R 4 0 R]/Count 2>>endobj\n' +
      '3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 100 100]>>endobj\n' +
      '4 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 100 100]>>endobj\n' +
      'trailer<</Root 1 0 R/Size 5>>\n%%EOF'
    expect(await countPdfPages(new Blob([pdf]))).toBe(2)
  })
})
