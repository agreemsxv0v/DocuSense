// Turns the markdown the model wrote for a Word document into a .docx file, in the
// browser. Handles headings, paragraphs, bold, bullet and numbered lists, tables and
// rules. Unlike the PDF, Word draws every language, so no characters are replaced.

import {
  AlignmentType,
  BorderStyle,
  Document,
  HeadingLevel,
  LevelFormat,
  Packer,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from 'docx'
import { parseMarkdown } from './make-pdf'

const HEADINGS = [HeadingLevel.HEADING_1, HeadingLevel.HEADING_2, HeadingLevel.HEADING_3]
const LEVELS = [0, 1, 2, 3]

const plain = (text: string) =>
  text
    .replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g, '$1 ($2)')
    .replace(/(^|[^\w*])[*_]([^*_\n]+)[*_](?=[^\w*]|$)/g, '$1$2')
    .replace(/`([^`]*)`/g, '$1')
    .replace(/<br\s*\/?>/gi, ' ')

/** The text as Word runs, keeping the **bold** parts bold. */
const runs = (text: string, isBold = false) =>
  text
    .split(/(\*\*.+?\*\*|__.+?__)/)
    .filter(Boolean)
    .map((part) => {
      const marked = /^(\*\*|__)(.+)\1$/.exec(part)
      return new TextRun({ text: plain(marked ? marked[2]! : part), bold: isBold || Boolean(marked) })
    })

const table = (rows: string[][]) => {
  const columns = Math.max(...rows.map((row) => row.length))
  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: rows.map(
      (row, r) =>
        new TableRow({
          // a long table repeats its titles on every page
          tableHeader: r === 0,
          children: Array.from(
            { length: columns },
            (_, c) =>
              new TableCell({
                shading: r === 0 ? { fill: 'F0F0F5' } : undefined,
                margins: { top: 60, bottom: 60, left: 90, right: 90 },
                children: [new Paragraph({ children: runs(row[c] ?? '', r === 0) })],
              })
          ),
        })
    ),
  })
}

export type DocxInput = { title: string; markdown: string; source?: string; date?: Date }

export const makeDocx = async ({ title, markdown, source, date = new Date() }: DocxInput) => {
  const stamp = date.toISOString().slice(0, 10)
  const body: (Paragraph | Table)[] = [
    new Paragraph({ heading: HeadingLevel.TITLE, children: [new TextRun(title)] }),
    new Paragraph({
      spacing: { after: 240 },
      children: [new TextRun({ text: source ? `${source}  |  ${stamp}` : stamp, size: 18, color: '666673' })],
    }),
  ]

  // each numbered list starts again from its own first number
  let list = 0
  let inList = false

  for (const block of parseMarkdown(markdown)) {
    const isNumbered = block.type === 'item' && block.marker !== '•'
    if (isNumbered && !inList) list++
    // bullets under a numbered line do not end the numbering
    inList = isNumbered || (inList && block.type === 'item' && block.depth > 0)

    if (block.type === 'heading') {
      body.push(new Paragraph({ heading: HEADINGS[block.level - 1], children: runs(block.text) }))
    } else if (block.type === 'paragraph') {
      body.push(new Paragraph({ spacing: { after: 120 }, children: runs(block.text) }))
    } else if (block.type === 'item') {
      body.push(
        new Paragraph({
          children: runs(block.text),
          ...(isNumbered
            ? { numbering: { reference: 'numbers', level: block.depth, instance: list } }
            : { bullet: { level: block.depth } }),
        })
      )
    } else if (block.type === 'table') {
      // the empty line keeps two tables from being joined into one
      body.push(table(block.rows), new Paragraph({}))
    } else {
      body.push(
        new Paragraph({ border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: 'BFBFCC' } } })
      )
    }
  }

  const doc = new Document({
    title,
    creator: 'DocuSense',
    styles: { default: { document: { run: { font: 'Calibri', size: 22 } } } },
    numbering: {
      config: [
        {
          reference: 'numbers',
          levels: LEVELS.map((level) => ({
            level,
            format: LevelFormat.DECIMAL,
            text: `%${level + 1}.`,
            alignment: AlignmentType.LEFT,
            style: { paragraph: { indent: { left: 720 * (level + 1), hanging: 360 } } },
          })),
        },
      ],
    },
    sections: [{ children: body }],
  })

  return Packer.toBlob(doc)
}
