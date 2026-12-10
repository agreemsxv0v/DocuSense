// Turns the markdown the model wrote for a PDF into a file, in the browser.
// Handles headings, paragraphs, bullet and numbered lists, tables and rules.
// The standard fonts only cover Latin text, so other characters are replaced.

import { PDFDocument, PDFFont, PDFPage, rgb, StandardFonts } from 'pdf-lib'

const PAGE = { width: 595.28, height: 841.89 }
const MARGIN = 54
const BODY = 11
const LINE = 1.4
const INK = rgb(0.1, 0.1, 0.12)
const MUTED = rgb(0.4, 0.4, 0.45)
const RULE = rgb(0.75, 0.75, 0.8)

type Block =
  | { type: 'heading'; level: number; text: string }
  | { type: 'paragraph'; text: string }
  | { type: 'item'; marker: string; text: string; depth: number }
  | { type: 'table'; rows: string[][] }
  | { type: 'rule' }

const REPLACEMENTS: Record<string, string> = {
  // look-alikes of letters and signs that the standard font does have
  'μ': 'µ', '≈': '~', '‑': '-', '‒': '-', '′': "'", '″': '"', '⁄': '/', '∕': '/',
  'α': 'alpha', 'β': 'beta', 'γ': 'gamma', 'δ': 'delta', 'Δ': 'Delta', 'Ω': 'ohm',
  '₀': '0', '₁': '1', '₂': '2', '₃': '3', '₄': '4', '₅': '5', '₆': '6', '₇': '7', '₈': '8', '₉': '9',
  '⁰': '0', '⁴': '4', '⁵': '5', '⁶': '6', '⁷': '7', '⁸': '8', '⁹': '9', '℃': '°C', '℉': '°F',
  '→': '->', '←': '<-', '≥': '>=', '≤': '<=', '≠': '!=', '−': '-', '×': 'x', '…': '...',
  ' ': ' ', ' ': ' ', ' ': ' ', '✓': 'yes', '✔': 'yes', '✗': 'no', '✘': 'no',
}

const inline = (text: string) =>
  text
    .replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g, '$1 ($2)')
    .replace(/(\*\*|__)(.*?)\1/g, '$2')
    .replace(/(^|[^\w*])[*_]([^*_\n]+)[*_](?=[^\w*]|$)/g, '$1$2')
    .replace(/`([^`]*)`/g, '$1')
    .replace(/<br\s*\/?>/gi, ' ')

/** Text the standard font can draw: other characters become "?". */
export const drawable = (text: string, font: PDFFont) => {
  const known = new Set(font.getCharacterSet())
  return Array.from(inline(text))
    .map((char) => {
      const mapped = REPLACEMENTS[char] ?? char
      return Array.from(mapped).every((c) => known.has(c.codePointAt(0)!)) ? mapped : '?'
    })
    .join('')
}

const isTableRow = (line: string) => /^\s*\|.*\|\s*$/.test(line)
const isSeparator = (line: string) => /^\s*\|[\s:|-]+\|\s*$/.test(line)
const cells = (line: string) =>
  line.trim().replace(/^\||\|$/g, '').split('|').map((cell) => cell.trim())

export const parseMarkdown = (markdown: string): Block[] => {
  const blocks: Block[] = []
  const lines = markdown.replace(/\r\n?/g, '\n').split('\n')
  let paragraph: string[] = []

  const endParagraph = () => {
    if (paragraph.length) blocks.push({ type: 'paragraph', text: paragraph.join(' ') })
    paragraph = []
  }

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!
    const heading = /^\s{0,3}(#{1,6})\s+(.*?)\s*#*\s*$/.exec(line)
    const item = /^(\s*)([-*+•]|\d+[.)])\s+(.*)$/.exec(line)

    if (!line.trim()) {
      endParagraph()
    } else if (heading) {
      endParagraph()
      blocks.push({ type: 'heading', level: Math.min(heading[1]!.length, 3), text: heading[2]! })
    } else if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) {
      endParagraph()
      blocks.push({ type: 'rule' })
    } else if (isTableRow(line)) {
      endParagraph()
      const rows: string[][] = []
      while (i < lines.length && isTableRow(lines[i]!)) {
        if (!isSeparator(lines[i]!)) rows.push(cells(lines[i]!))
        i++
      }
      i--
      if (rows.length) blocks.push({ type: 'table', rows })
    } else if (item) {
      endParagraph()
      const marker = /^\d/.test(item[2]!) ? item[2]! : '•'
      blocks.push({ type: 'item', marker, text: item[3]!, depth: Math.min(Math.floor(item[1]!.length / 2), 3) })
    } else {
      paragraph.push(line.trim())
    }
  }
  endParagraph()
  return blocks
}

/** Breaks text into lines that fit the width; a word wider than a line is split. */
export const wrapText = (text: string, font: PDFFont, size: number, width: number) => {
  const lines: string[] = []
  let current = ''

  const fits = (value: string) => font.widthOfTextAtSize(value, size) <= width

  for (const word of text.split(/\s+/).filter(Boolean)) {
    const attempt = current ? `${current} ${word}` : word
    if (fits(attempt)) {
      current = attempt
      continue
    }
    if (current) lines.push(current)
    current = ''

    let piece = word
    // a single character that is wider than the line is kept as it is: cutting it
    // further would never end
    while (piece.length > 1 && !fits(piece)) {
      let cut = piece.length - 1
      while (cut > 1 && !fits(piece.slice(0, cut))) cut--
      lines.push(piece.slice(0, cut))
      piece = piece.slice(cut)
    }
    current = piece
  }
  if (current) lines.push(current)
  return lines
}

export type PdfInput = { title: string; markdown: string; source?: string; date?: Date }

export const makePdf = async ({ title, markdown, source, date = new Date() }: PdfInput) => {
  const doc = await PDFDocument.create()
  doc.setTitle(title)
  doc.setProducer('DocuSense')
  doc.setCreationDate(date)
  const regular = await doc.embedFont(StandardFonts.Helvetica)
  const bold = await doc.embedFont(StandardFonts.HelveticaBold)

  const textWidth = PAGE.width - MARGIN * 2
  let page: PDFPage = doc.addPage([PAGE.width, PAGE.height])
  let y = PAGE.height - MARGIN

  const newPage = () => {
    page = doc.addPage([PAGE.width, PAGE.height])
    y = PAGE.height - MARGIN
  }
  const ensure = (height: number) => {
    if (y - height < MARGIN) newPage()
  }
  const lineText = (
    text: string,
    x: number,
    size: number,
    font: PDFFont,
    color = INK
  ) => page.drawText(text, { x, y: y - size, size, font, color })

  // title block
  const titleLines = wrapText(drawable(title, bold), bold, 20, textWidth)
  for (const line of titleLines) {
    ensure(26)
    lineText(line, MARGIN, 20, bold)
    y -= 26
  }
  const stamp = date.toISOString().slice(0, 10)
  const subtitle = drawable(source ? `${source}  |  ${stamp}` : stamp, regular)
  for (const line of wrapText(subtitle, regular, 9, textWidth)) {
    lineText(line, MARGIN, 9, regular, MUTED)
    y -= 13
  }
  y -= 4
  page.drawLine({ start: { x: MARGIN, y }, end: { x: PAGE.width - MARGIN, y }, thickness: 1, color: RULE })
  y -= 14

  const paragraph = (text: string, x: number, width: number, font = regular, size = BODY) => {
    for (const line of wrapText(drawable(text, font), font, size, width)) {
      ensure(size * LINE)
      lineText(line, x, size, font)
      y -= size * LINE
    }
  }

  const table = (rows: string[][]) => {
    const columns = Math.max(...rows.map((row) => row.length))
    const size = 9.5
    const pad = 4
    const weights = Array.from({ length: columns }, (_, c) =>
      Math.min(40, Math.max(6, ...rows.map((row) => (row[c] ?? '').length)))
    )
    const total = weights.reduce((a, b) => a + b, 0)
    // every column keeps room for a few letters, however long the other cells are
    const minimum = 40
    const widths = weights.map(
      (weight) => (weight / total) * (textWidth - columns * minimum) + minimum
    )

    const wrapRow = (row: string[], font: PDFFont) =>
      widths.map((width, c) => wrapText(drawable(row[c] ?? '', font), font, size, width - pad * 2))
    const heightOf = (wrapped: string[][]) =>
      Math.max(...wrapped.map((lines) => lines.length), 1) * size * LINE + pad * 2
    const rowHeight = (row: string[]) => heightOf(wrapRow(row, regular))

    const drawRow = (row: string[], isHeader: boolean) => {
      const font = isHeader ? bold : regular
      const wrapped = wrapRow(row, font)
      const height = heightOf(wrapped)
      ensure(height)

      let x = MARGIN
      wrapped.forEach((lines, c) => {
        page.drawRectangle({
          x, y: y - height, width: widths[c]!, height,
          borderColor: RULE, borderWidth: 0.5,
          color: isHeader ? rgb(0.94, 0.94, 0.96) : undefined,
        })
        lines.forEach((line, n) =>
          page.drawText(line, {
            x: x + pad, y: y - pad - size - n * size * LINE + 2, size, font, color: INK,
          })
        )
        x += widths[c]!
      })
      y -= height
    }

    rows.forEach((row, r) => {
      const isOnNewPage = r > 0 && y - rowHeight(row) < MARGIN
      if (isOnNewPage) {
        // a long table repeats its titles on every page
        newPage()
        drawRow(rows[0]!, true)
      }
      drawRow(row, r === 0)
    })
    y -= 8
  }

  for (const block of parseMarkdown(markdown)) {
    if (block.type === 'heading') {
      const size = [0, 16, 13.5, 12][block.level]!
      y -= block.level === 1 ? 8 : 5
      ensure(size * LINE + 6)
      paragraph(block.text, MARGIN, textWidth, bold, size)
      y -= 3
    } else if (block.type === 'paragraph') {
      paragraph(block.text, MARGIN, textWidth)
      y -= 6
    } else if (block.type === 'item') {
      const indent = block.depth * 16
      const markerWidth = 18
      ensure(BODY * LINE)
      lineText(drawable(block.marker, regular), MARGIN + indent, BODY, regular)
      paragraph(block.text, MARGIN + indent + markerWidth, textWidth - indent - markerWidth)
      y -= 2
    } else if (block.type === 'table') {
      table(block.rows)
    } else {
      ensure(12)
      y -= 4
      page.drawLine({ start: { x: MARGIN, y }, end: { x: PAGE.width - MARGIN, y }, thickness: 0.5, color: RULE })
      y -= 8
    }
  }

  const pages = doc.getPages()
  pages.forEach((p, i) => {
    const label = `Page ${i + 1} of ${pages.length}`
    p.drawText(label, {
      x: PAGE.width - MARGIN - regular.widthOfTextAtSize(label, 8),
      y: MARGIN / 2,
      size: 8,
      font: regular,
      color: MUTED,
    })
  })

  return doc.save()
}
