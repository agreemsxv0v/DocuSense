// File type rules and readers shared by the browser (viewer) and the server (indexing).

/** Pictures, which are read once on upload like a scanned PDF (see lib/ocr.ts) */
export const IMAGE_EXTENSIONS = ['jpg', 'jpeg', 'png', 'webp'] as const

export const SUPPORTED_EXTENSIONS = ['pdf', 'docx', 'txt', 'csv', 'xlsx', ...IMAGE_EXTENSIONS] as const

export type FileExtension = (typeof SUPPORTED_EXTENSIONS)[number]
export type ImageExtension = (typeof IMAGE_EXTENSIONS)[number]
/** Files whose text can be taken out of them directly */
export type TextExtension = Exclude<FileExtension, 'pdf' | ImageExtension>

export const isImageExtension = (extension: string | null): extension is ImageExtension =>
  IMAGE_EXTENSIONS.some((image) => image === extension)

export const IMAGE_TYPES: Record<ImageExtension, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
}

/** The kinds of file the dashboard can show apart, in the order of its filter */
export const FILE_KINDS = [
  { kind: 'pdf', label: 'PDFs', extensions: ['pdf'] },
  { kind: 'pictures', label: 'Pictures', extensions: IMAGE_EXTENSIONS },
  { kind: 'word', label: 'Word', extensions: ['docx'] },
  { kind: 'sheets', label: 'Sheets', extensions: ['csv', 'xlsx'] },
  { kind: 'text', label: 'Text', extensions: ['txt'] },
] as const satisfies readonly { kind: string; label: string; extensions: readonly FileExtension[] }[]

export type FileKind = (typeof FILE_KINDS)[number]['kind']

export const isFileKind = (value: string | null): value is FileKind => FILE_KINDS.some((k) => k.kind === value)

/** Which kind a file is, by its name. An old file without a known ending was a PDF. */
export const fileKind = (fileName: string): FileKind => {
  const extension = getExtension(fileName) ?? 'pdf'
  return FILE_KINDS.find((k) => (k.extensions as readonly string[]).includes(extension))!.kind
}

/** For messages that list what can be uploaded */
export const SUPPORTED_TYPES_TEXT = 'PDF, DOCX, TXT, CSV, XLSX, JPG, PNG and WEBP'

export const FILE_ACCEPT = {
  'application/pdf': ['.pdf'],
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': ['.docx'],
  'text/plain': ['.txt'],
  'text/csv': ['.csv'],
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': ['.xlsx'],
  'image/jpeg': ['.jpg', '.jpeg'],
  'image/png': ['.png'],
  'image/webp': ['.webp'],
}

export const getExtension = (fileName: string): FileExtension | null => {
  const extension = fileName.split('.').pop()?.toLowerCase()
  return SUPPORTED_EXTENSIONS.find((supported) => supported === extension) ?? null
}

export type Sheet = { name: string; rows: string[][] }

const cellToString = (cell: unknown) => {
  if (cell === null || cell === undefined) return ''
  if (cell instanceof Date) return cell.toISOString().replace('T00:00:00.000Z', '')
  return String(cell)
}

export const readSheets = async (
  blob: Blob,
  extension: 'csv' | 'xlsx'
): Promise<Sheet[]> => {
  if (extension === 'csv') {
    const Papa = (await import('papaparse')).default
    const { data } = Papa.parse<string[]>(await blob.text(), {
      skipEmptyLines: true,
    })
    return [{ name: 'CSV', rows: data }]
  }

  const readXlsxFile = (await import('read-excel-file/universal')).default
  const sheets = await readXlsxFile(blob)
  return sheets.map(({ sheet, data }) => ({
    name: sheet,
    rows: data.map((row) => row.map(cellToString)),
  }))
}

const docxInput = async (blob: Blob) => {
  const arrayBuffer = await blob.arrayBuffer()
  // mammoth takes a Buffer in Node and an ArrayBuffer in the browser
  return typeof window === 'undefined'
    ? { buffer: Buffer.from(arrayBuffer) }
    : { arrayBuffer }
}

/** The result is not sanitised: clean it before putting it in the page. */
export const docxToHtml = async (blob: Blob) => {
  const mammoth = (await import('mammoth')).default
  return (await mammoth.convertToHtml(await docxInput(blob))).value
}

export type Heading = { level: number; text: string }

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'" }

/** The paragraphs of a Word file that have a heading style, in order. */
export const docxHeadings = async (blob: Blob): Promise<Heading[]> =>
  Array.from((await docxToHtml(blob)).matchAll(/<h([1-6])[^>]*>(.*?)<\/h\1>/g), (match) => ({
    level: Number(match[1]),
    text: match[2]!
      .replace(/<[^>]*>/g, '')
      .replace(/&(amp|lt|gt|quot|#39);/g, (_all, name: string) => ENTITIES[name]!)
      .trim(),
  })).filter((heading) => heading.text)

/** Plain text of a file that is not a PDF or a picture, used for indexing. */
export const extractText = async (
  blob: Blob,
  extension: TextExtension
) => {
  if (extension === 'txt') return blob.text()

  if (extension === 'docx') {
    const mammoth = (await import('mammoth')).default
    return (await mammoth.extractRawText(await docxInput(blob))).value
  }

  // Repeat the column titles on every row so each chunk makes sense on its own
  const sheets = await readSheets(blob, extension)
  return sheets
    .map(({ name, rows: [header = [], ...rows] }) => {
      const lines = rows.map(
        (row, n) =>
          `Row ${n + 1} - ${row.map((cell, i) => `${header[i] ?? ''}: ${cell}`).join(', ')}`
      )
      return [
        `Sheet: ${name} (${rows.length} data rows)`,
        `Columns: ${header.join(', ')}`,
        ...lines,
      ].join('\n')
    })
    .join('\n\n')
}
