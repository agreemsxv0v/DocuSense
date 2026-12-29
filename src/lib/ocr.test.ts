import { beforeEach, describe, expect, it, vi } from 'vitest'

const m = vi.hoisted(() => ({ generateText: vi.fn() }))
vi.mock('./gemini', () => ({ generateText: m.generateText, OCR_MODEL: 'test-model' }))

import {
  countPdfPages,
  documentsFromExtractedText,
  documentsFromPages,
  documentsFromPicture,
  imageTypeOf,
  looksScanned,
  MAX_SCAN_BYTES,
  PAGE_BREAK,
  parsePages,
  pictureText,
  ScanError,
  transcribeImage,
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

describe('imageTypeOf', () => {
  const bytes = (...values: number[]) => new Uint8Array(values)
  const ascii = (text: string) => Array.from(text, (c) => c.charCodeAt(0))

  it('knows JPEG, PNG and WEBP by their first bytes', () => {
    expect(imageTypeOf(bytes(0xff, 0xd8, 0xff, 0xe0, 0, 0))).toBe('image/jpeg')
    expect(imageTypeOf(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0))).toBe('image/png')
    expect(imageTypeOf(bytes(...ascii('RIFF'), 1, 2, 3, 4, ...ascii('WEBP'), ...ascii('VP8 ')))).toBe('image/webp')
  })

  it('refuses anything else, such as text renamed to .jpg, a GIF or an empty file', () => {
    expect(imageTypeOf(bytes(...ascii('hello world')))).toBeNull()
    expect(imageTypeOf(bytes(...ascii('GIF89a')))).toBeNull()
    expect(imageTypeOf(bytes(...ascii('RIFF'), 1, 2, 3, 4, ...ascii('WAVE')))).toBeNull()
    expect(imageTypeOf(bytes())).toBeNull()
  })
})

describe('pictureText', () => {
  it('keeps the text, then what the picture shows under its heading', () => {
    expect(pictureText('Total: 10\nDate: 3 May\n=== PICTURE ===\nA shop receipt on a table.')).toBe(
      'Total: 10\nDate: 3 May\n\n[What the picture shows]\nA shop receipt on a table.'
    )
  })

  it('leaves out [no text] for a picture without words', () => {
    expect(pictureText('[no text]\n=== PICTURE ===\nA red bicycle by a wall.')).toBe(
      '[What the picture shows]\nA red bicycle by a wall.'
    )
  })

  it('keeps all of it as text when the description is missing', () => {
    expect(pictureText('  Only words here  ')).toBe('Only words here')
  })

  it('is empty when nothing was found', () => {
    expect(pictureText('[no text]\n=== PICTURE ===\n')).toBe('')
  })
})

describe('transcribeImage', () => {
  beforeEach(() => m.generateText.mockReset())

  it('sends the picture with its type in one request, and returns its text and description', async () => {
    m.generateText.mockResolvedValue('Invoice 42\n=== PICTURE ===\nA bar chart of sales by month.')
    const text = await transcribeImage(new Blob(['fake']), 'image/png')

    expect(m.generateText).toHaveBeenCalledTimes(1)
    const [, body] = m.generateText.mock.calls[0] as [string, { contents: { parts: { inlineData?: { mimeType: string; data: string } }[] }[] }]
    expect(body.contents[0]!.parts[0]!.inlineData).toEqual({ mimeType: 'image/png', data: Buffer.from('fake').toString('base64') })
    expect(text).toBe('Invoice 42\n\n[What the picture shows]\nA bar chart of sales by month.')
  })

  it('fails clearly when nothing could be read', async () => {
    m.generateText.mockResolvedValue('[no text]\n=== PICTURE ===')
    await expect(transcribeImage(new Blob(['x']), 'image/jpeg')).rejects.toThrow(ScanError)
  })

  it('refuses a picture that is too large, without asking', async () => {
    const big = { size: MAX_SCAN_BYTES + 1 } as Blob
    await expect(transcribeImage(big, 'image/jpeg')).rejects.toThrow(/too large/)
    expect(m.generateText).not.toHaveBeenCalled()
  })
})

describe('documentsFromPicture', () => {
  it('is one document without a page number', () => {
    const docs = documentsFromPicture('Total 10')
    expect(docs).toHaveLength(1)
    expect(docs[0]!.pageContent).toBe('Total 10')
    expect(docs[0]!.metadata).toEqual({})
  })

  it('is nothing for empty text', () => {
    expect(documentsFromPicture('  ')).toEqual([])
  })
})
