// Reads the text of a PDF, one document per page, and notes how each line looks:
// its font size, and whether it is split into cells like a table row. The text
// itself is the same as LangChain's PDFLoader gives.

import { Document } from 'langchain/document'

export type LineLook = {
  /** font size of the biggest text on the line */
  size: number
  /** separate pieces with a wide gap between them */
  cells: number
}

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

    let text = ''
    let lastY: number | undefined
    let end = 0
    const looks: LineLook[] = [{ size: 0, cells: 1 }]

    for (const item of items) {
      const [, , skew = 0, height = 0, x = 0, y = 0] = item.transform
      // a new height on the page starts a new line
      const isNewLine = !(lastY === y || !lastY)
      if (isNewLine) looks.push({ size: 0, cells: 1 })
      text += isNewLine ? `\n${item.str}` : item.str
      lastY = y

      const look = looks[looks.length - 1]!
      if (!item.str.trim()) continue
      const size = Math.hypot(skew, height)
      if (look.size && x - end > size * 1.5) look.cells++
      look.size = Math.max(look.size, size)
      end = x + item.width
    }

    documents.push(new Document({ pageContent: text, metadata: { loc: { pageNumber }, looks } }))
  }

  return documents
}
