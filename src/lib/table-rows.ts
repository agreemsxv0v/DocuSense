// A file listing rows of a spreadsheet is not typed out by the model: with a long
// one it gives up part way, and it can miscopy. Instead it writes which rows it
// wants, as [[ROWS: {...}]], and the rows are copied here from the file itself.

import type { Sheet } from './documents'
import { splitExports } from './export'

export type SpreadsheetFile = { name: string; sheets: Sheet[] }

type Condition = { column: string; op?: string; value: string | number }
type Wanted = {
  file?: string
  sheet?: string
  columns?: string[]
  where?: Condition[]
  sortBy?: string
  descending?: boolean
  limit?: number
}

/** Added to a question about a spreadsheet that may want a file. */
export const ROWS_INSTRUCTION = `

(If this asks for a file that lists rows of a spreadsheet, do not type the rows and do not run code to produce them. Between the PDF, WORD or CSV markers write this one line instead, and the app copies every matching row from the spreadsheet:
[[ROWS: {"columns":["Name","City"],"where":[{"column":"City","op":"=","value":"Pune"}],"sortBy":"Name","descending":false,"limit":10}]]
Use the spreadsheet's own column names. Leave out "where", "sortBy", "descending" and "limit" unless asked for. "op" is one of = != > < >= <= contains. With several files or sheets add "file" or "sheet". A file of totals or other calculated figures is written out as usual.)`

const ROWS_LINE = /^[ \t]*\[\[ROWS:[ \t]*(\{.*\})[ \t]*\]\][ \t]*$/gm

export const hasRowsRequest = (answer: string) => /\[\[ROWS:/.test(answer)

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()

const asNumber = (value: string) => {
  const text = value.replace(/,/g, '').trim()
  return text && !Number.isNaN(Number(text)) ? Number(text) : null
}

/** Numbers are compared as numbers, so 9 comes before 10. */
const compare = (a: string, b: string) => {
  const x = asNumber(a)
  const y = asNumber(b)
  return x !== null && y !== null ? x - y : a.trim().toLowerCase().localeCompare(b.trim().toLowerCase())
}

const matches = (cell: string, { op = '=', value }: Condition) => {
  const wanted = String(value)
  if (op === 'contains') return cell.toLowerCase().includes(wanted.toLowerCase())
  const order = compare(cell, wanted)
  if (op === '=' || op === '==') return order === 0
  if (op === '!=') return order !== 0
  if (op === '>') return cell.trim() !== '' && order > 0
  if (op === '<') return cell.trim() !== '' && order < 0
  if (op === '>=') return cell.trim() !== '' && order >= 0
  if (op === '<=') return cell.trim() !== '' && order <= 0
  throw new Error(`Unknown comparison ${op}`)
}

/** The header and rows asked for. Throws when the request does not fit the file. */
export const selectRows = (files: SpreadsheetFile[], wanted: Wanted) => {
  const file = wanted.file ? files.find((f) => same(f.name, wanted.file!)) : files[0]
  const sheet = wanted.sheet ? file?.sheets.find((s) => same(s.name, wanted.sheet!)) : file?.sheets[0]
  if (!sheet) throw new Error('No such sheet')
  const [header = [], ...all] = sheet.rows

  const column = (name: string) => {
    const i = header.findIndex((h) => same(h, name))
    if (i < 0) throw new Error(`No column called ${name}`)
    return i
  }

  let rows = all
  for (const condition of wanted.where ?? []) {
    const i = column(condition.column)
    rows = rows.filter((row) => matches(row[i] ?? '', condition))
  }
  if (wanted.sortBy) {
    const i = column(wanted.sortBy)
    const direction = wanted.descending ? -1 : 1
    rows = [...rows].sort((a, b) => direction * compare(a[i] ?? '', b[i] ?? ''))
  }
  if (wanted.limit && wanted.limit > 0) rows = rows.slice(0, wanted.limit)

  const shown = wanted.columns?.length ? wanted.columns.map(column) : header.map((_, i) => i)
  return {
    header: shown.map((i) => header[i] ?? ''),
    rows: rows.map((row) => shown.map((i) => row[i] ?? '')),
  }
}

const csvCell = (value: string) =>
  /[",\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value

const tableCell = (value: string) => value.replace(/\s*[\r\n]+\s*/g, ' ').replace(/\|/g, '/')

const asCsv = (rows: string[][]) => rows.map((row) => row.map(csvCell).join(',')).join('\n')

const asMarkdown = ([header = [], ...rows]: string[][]) =>
  [header, header.map(() => '---'), ...rows]
    .map((row) => `| ${row.map(tableCell).join(' | ')} |`)
    .join('\n')

/** Puts the real rows where the model asked for them, and says how many there are. */
export const fillRows = (answer: string, files: SpreadsheetFile[]) => {
  const kinds = splitExports(answer).files.map((file) => file.kind)
  const counts: number[] = []
  let failed = false

  const filled = answer.replace(ROWS_LINE, (_line, json: string, offset: number) => {
    // which kind of file this line is inside
    const before = answer.slice(0, offset)
    const isCsv =
      before.lastIndexOf('[[CSV:') >
      Math.max(before.lastIndexOf('[[PDF:'), before.lastIndexOf('[[WORD:'))
    try {
      const { header, rows } = selectRows(files, JSON.parse(json))
      counts.push(rows.length)
      return (isCsv ? asCsv : asMarkdown)([header, ...rows])
    } catch (error) {
      console.error('Could not fill in the rows', json, error)
      failed = true
      return ''
    }
  })

  // a line that could not even be read must not end up in the file
  const clean = filled.replace(/^[ \t]*\[\[ROWS:.*$/gm, () => {
    failed = true
    return ''
  })

  if (failed || !kinds.length) {
    return `${clean}\n\n**The rows could not be copied from your spreadsheet, so the file is not complete. Please ask again, naming the columns you want.**`
  }
  const total = counts.reduce((a, b) => a + b, 0)
  return counts.length
    ? `${clean}\n\n_${total.toLocaleString('en-US')} ${total === 1 ? 'row was' : 'rows were'} copied from your spreadsheet._`
    : clean
}
