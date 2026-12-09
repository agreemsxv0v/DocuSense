// Files the user asked for in the chat, such as "give me this as a PDF".
//
// The model writes the content of the file between markers, in markdown for a PDF
// and as comma separated rows for a CSV:
//   [[PDF: Title]] ... [[/PDF]]      [[CSV: name]] ... [[/CSV]]
// The page shows a download button for it instead of the raw text.

export type ExportKind = 'pdf' | 'csv'

export type ExportFile = {
  kind: ExportKind
  title: string
  body: string
  /** false while the closing marker has not arrived yet */
  isComplete: boolean
}

const OPEN = /\[\[(PDF|CSV):[ \t]*([^\]\n]*?)[ \t]*\]\]/i
// a marker that is still arriving
const PARTIAL_OPEN = /\[\[?(?:(?:P(?:D(?:F)?)?|C(?:S(?:V)?)?)(?::[^\]\n]*\]?)?)?$/i

const DEFAULT_TITLES: Record<ExportKind, string> = { pdf: 'DocuSense answer', csv: 'DocuSense table' }

/** Takes the file blocks out of an answer. What is left is the text to show in the chat. */
export const splitExports = (answer: string): { text: string; files: ExportFile[] } => {
  const files: ExportFile[] = []
  let text = ''
  let rest = answer

  for (;;) {
    const open = OPEN.exec(rest)
    if (!open) break

    const kind = open[1]!.toLowerCase() as ExportKind
    text += rest.slice(0, open.index)
    rest = rest.slice(open.index + open[0].length)

    const close = new RegExp(`\\[\\[/${kind}\\]\\]`, 'i').exec(rest)
    const body = close ? rest.slice(0, close.index) : rest
    files.push({
      kind,
      title: open[2]!.trim() || DEFAULT_TITLES[kind],
      body: body.replace(/^\s*\n/, '').trimEnd(),
      isComplete: Boolean(close),
    })
    rest = close ? rest.slice(close.index + close[0].length) : ''
  }

  // hide a marker that is still arriving
  text += rest.replace(PARTIAL_OPEN, '')
  return { text: text.replace(/\n{3,}/g, '\n\n').trim(), files }
}

/** A file name that is safe on every system, without the extension. */
export const fileNameFor = (title: string) =>
  title
    .normalize('NFKD')
    .replace(/[^\w\- ]+/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .slice(0, 60) || 'docusense'

/** An earlier answer for the model: the file's words are left out, only that it was made. */
export const summarizeExports = (answer: string) => {
  const { text, files } = splitExports(answer)
  const made = files.map((file) => `[A ${file.kind.toUpperCase()} file "${file.title}" was offered for download]`)
  return [text, ...made].filter(Boolean).join('\n')
}
