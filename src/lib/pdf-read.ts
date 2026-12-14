// Reads the text of a PDF, one document per page, and notes how each line looks:
// its font size, and whether it is split into cells like a table row. A PDF does
// not store spaces between things that are merely placed apart, so they are put
// back: "KY-55 | 315 kg", not "KY-55315 kg", which no search for KY-55 would find.

import { Document } from 'langchain/document'

export type LineLook = {
  /** font size of the biggest text on the line */
  size: number
  /** separate pieces with a wide gap between them */
  cells: number
}

/** Written between two cells of a line. */
export const CELL_GAP = ' | '

// gaps between two pieces of text, as parts of the font size
const WORD_GAP = 0.15
const COLUMN_GAP = 0.7

// a bullet or a number in front of a line is set apart, but is not a cell
const MARKER = /^\s*([•▪◦‣*–-]|\d+[.)]|\d+(\.\d+)+\.?|[A-Za-z][.)])\s*$/

type Item = { str: string; transform: number[]; width: number }
type Pdf = {
  numPages: number
  getPage: (n: number) => Promise<{ getTextContent: () => Promise<{ items: Item[] }> }>
}

const openPdf = async (blob: Blob) => {
  const loaded: unknown = await import('pdf-parse/lib/pdf.js/v1.10.100/build/pdf.js')
  const pdfjs = ((loaded as { default?: unknown }).default ?? loaded) as {
    getDocument: (options: object) => { promise: Promise<Pdf> }
  }
  return pdfjs.getDocument({
    data: new Uint8Array(await blob.arrayBuffer()),
    useWorkerFetch: false,
    isEvalSupported: false,
    useSystemFonts: true,
  }).promise
}

export const readPdf = async (blob: Blob) => {
  const pdf = await openPdf(blob)
  const documents: Document[] = []

  for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber++) {
    const { items } = await (await pdf.getPage(pageNumber)).getTextContent()
    if (!items.length) continue

    const lines = ['']
    let lastY: number | undefined
    // where the last visible text of the line ended
    let end: number | undefined
    const looks: LineLook[] = [{ size: 0, cells: 1 }]

    for (const item of items) {
      const [, , skew = 0, height = 0, x = 0, y = 0] = item.transform
      // a new height on the page starts a new line
      const isNewLine = !(lastY === y || !lastY)
      if (isNewLine) {
        lines.push('')
        looks.push({ size: 0, cells: 1 })
        end = undefined
      }
      lastY = y

      const last = lines.length - 1
      const look = looks[last]!
      if (!item.str.trim()) {
        lines[last] += item.str
        continue
      }

      const size = Math.hypot(skew, height)
      let text = item.str
      if (end !== undefined) {
        const gap = x - end
        if (gap > size * COLUMN_GAP && !MARKER.test(lines[last]!)) {
          lines[last] = lines[last]!.trimEnd() + CELL_GAP
          text = text.trimStart()
          look.cells++
        } else if (gap > size * WORD_GAP && !/\s$/.test(lines[last]!) && !/^\s/.test(text)) {
          text = ` ${text}`
        }
      }
      lines[last] += text
      look.size = Math.max(look.size, size)
      end = x + item.width
    }

    const text = lines.join('\n')
    documents.push(new Document({ pageContent: text, metadata: { loc: { pageNumber }, looks } }))
  }

  return documents
}
