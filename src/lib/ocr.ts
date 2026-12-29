// Reads the text of scanned PDFs, whose pages are pictures with no text inside.
// Gemini looks at the pages and writes out what it sees. The text is saved with the
// file (File.extractedText), so a question never has to read the scan again.

import { Document } from 'langchain/document'
import { generateText, OCR_MODEL } from './gemini'

/** Pages are joined with this when saved, so blank pages keep their numbers. */
export const PAGE_BREAK = '\f'

const PAGES_PER_REQUEST = 15
// the file travels as base64 text inside the request, which Gemini limits to about 20 MB
export const MAX_SCAN_BYTES = 14 * 1024 * 1024
// the hosted request stops after 5 minutes: give up before that, with a clear reason
const DEADLINE_MS = 240_000

/** A failure with a reason that can be shown to the user as it is. */
export class ScanError extends Error {}

/** Pages in the PDF, whether or not they hold text. */
export const countPdfPages = async (blob: Blob) => {
  const loaded: unknown = await import('pdf-parse/lib/pdf.js/v1.10.100/build/pdf.js')
  const pdfjs = ((loaded as { default?: unknown }).default ?? loaded) as {
    getDocument: (data: Uint8Array) => Promise<{ numPages: number }>
  }
  const pdf = await pdfjs.getDocument(new Uint8Array(await blob.arrayBuffer()))
  return pdf.numPages
}

/** A scan has text on few or none of its pages. Blank pages in a normal file are fine. */
export const looksScanned = (pagesWithText: number, totalPages: number) =>
  totalPages > 0 && pagesWithText * 2 < totalPages

const instructions = (from: number, to: number) =>
  `Transcribe the text of pages ${from} to ${to} of this PDF exactly as written.
Start every page with a line "=== PAGE n ===", where n is the page number counted from 1 at the first page of the PDF, then write that page's text in reading order.
Keep paragraphs and line breaks as they are. Write a table with one row per line and its cells separated by " | ". Write [illegible] for a word you cannot read. If a page has no text, write [no text] under its heading.
Do not summarize, translate, correct, explain or add anything else.`

const HEADING = /^=== PAGE (\d+) ===[ \t]*$/gm

/** Splits what Gemini wrote into pages, keyed by page number. */
export const parsePages = (output: string, from: number, to: number) => {
  const marks = Array.from(output.matchAll(HEADING))
  const textAfter = (i: number) =>
    output
      .slice(marks[i]!.index! + marks[i]![0].length, marks[i + 1]?.index ?? output.length)
      .trim()
  const clean = (text: string) => (text === '[no text]' ? '' : text)

  const pages = new Map<number, string>()
  marks.forEach((mark, i) => {
    const page = Number(mark[1])
    if (page >= from && page <= to) pages.set(page, clean(textAfter(i)))
  })

  // it may have numbered the pages of this range from 1: take them in order
  if (!pages.size && marks.length && marks.length <= to - from + 1) {
    marks.forEach((_mark, i) => pages.set(from + i, clean(textAfter(i))))
  }
  return pages
}

/** The text of every page of a scanned PDF, in order. A page with no text is empty. */
export const transcribePdf = async (blob: Blob, totalPages: number) => {
  if (blob.size > MAX_SCAN_BYTES) {
    throw new ScanError('This scan is too large to read. A file under 14 MB works.')
  }

  const data = Buffer.from(await blob.arrayBuffer()).toString('base64')
  const started = Date.now()
  const pages: string[] = []

  // a few pages at a time, so the answer stays short enough to finish
  for (let from = 1; from <= totalPages; from += PAGES_PER_REQUEST) {
    if (Date.now() - started > DEADLINE_MS) {
      throw new ScanError('Reading the scanned pages took too long. Try a file with fewer pages.')
    }

    const to = Math.min(from + PAGES_PER_REQUEST - 1, totalPages)
    const output = await generateText(OCR_MODEL, {
      contents: [
        {
          role: 'user',
          parts: [{ inlineData: { mimeType: 'application/pdf', data } }, { text: instructions(from, to) }],
        },
      ],
      // more detail per page: small print and unusual words are misread otherwise
      generationConfig: { temperature: 0, mediaResolution: 'MEDIA_RESOLUTION_HIGH' },
    })

    const found = parsePages(output, from, to)
    if (found.size * 2 < to - from + 1) {
      throw new ScanError('The scanned pages could not be read.')
    }
    for (let page = from; page <= to; page++) pages.push(found.get(page) ?? '')
  }

  return pages
}

/** One document per page that has text, numbered like the pages of a normal PDF. */
export const documentsFromPages = (pages: string[]) =>
  pages.flatMap((text, i) =>
    text.trim()
      ? [new Document({ pageContent: text, metadata: { loc: { pageNumber: i + 1 } } })]
      : []
  )

export const documentsFromExtractedText = (text: string) =>
  documentsFromPages(text.split(PAGE_BREAK))

// ---- pictures ----

/** What a picture really is, from its first bytes, so a renamed file is not sent as one. */
export const imageTypeOf = (bytes: Uint8Array): 'image/jpeg' | 'image/png' | 'image/webp' | null => {
  const starts = (...expected: number[]) => expected.every((byte, i) => bytes[i] === byte)
  if (starts(0xff, 0xd8, 0xff)) return 'image/jpeg'
  if (starts(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return 'image/png'
  // RIFF....WEBP
  const ascii = (from: number, to: number) => String.fromCharCode(...Array.from(bytes.slice(from, to)))
  if (bytes.length >= 12 && ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') return 'image/webp'
  return null
}

/** Starts what a picture shows, after its text, in the saved text of a picture. */
export const PICTURE_HEADING = '[What the picture shows]'
const PICTURE_MARK = /^=== PICTURE ===[ \t]*$/m

const pictureInstructions = `This picture was uploaded so that questions can be asked about it.
First write out all the text in the picture exactly as written, in reading order. Keep line breaks. Write a table with one row per line and its cells separated by " | ". Write [illegible] for a word you cannot read. If the picture has no text, write [no text].
Then write a line "=== PICTURE ===" and describe what the picture shows beyond its text: for example people, objects and places; a chart's kind, its axes and its values; a diagram's boxes and arrows; a form's filled-in fields and ticked boxes. Be specific and factual, and do not guess at what cannot be seen.
Do not add anything else.`

/** Joins what Gemini wrote about a picture into the text saved with the file. */
export const pictureText = (output: string) => {
  const mark = output.match(PICTURE_MARK)
  const text = (mark ? output.slice(0, mark.index) : output).trim()
  const shows = mark ? output.slice(mark.index! + mark[0].length).trim() : ''
  return [text === '[no text]' ? '' : text, shows ? `${PICTURE_HEADING}\n${shows}` : '']
    .filter(Boolean)
    .join('\n\n')
}

/** The text of a picture and a description of what it shows, read in one request. */
export const transcribeImage = async (blob: Blob, mimeType: string) => {
  if (blob.size > MAX_SCAN_BYTES) {
    throw new ScanError('This picture is too large to read. A file under 14 MB works.')
  }
  const data = Buffer.from(await blob.arrayBuffer()).toString('base64')
  const output = await generateText(OCR_MODEL, {
    contents: [{ role: 'user', parts: [{ inlineData: { mimeType, data } }, { text: pictureInstructions }] }],
    // more detail: small print and unusual words are misread otherwise
    generationConfig: { temperature: 0, mediaResolution: 'MEDIA_RESOLUTION_HIGH' },
  })
  const text = pictureText(output)
  if (!text) throw new ScanError('Nothing could be read from this picture. It may be blank or too unclear.')
  return text
}

/** A picture is one document with no page number: it has no pages. */
export const documentsFromPicture = (text: string) =>
  text.trim() ? [new Document({ pageContent: text, metadata: {} })] : []
