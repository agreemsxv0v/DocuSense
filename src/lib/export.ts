// Files the user asked for in the chat, such as "give me this as a PDF".
//
// The model writes the content of the file between markers, in markdown for a PDF
// or a Word document, and as comma separated rows for a CSV:
//   [[PDF: Title]] ... [[/PDF]]   [[WORD: Title]] ... [[/WORD]]   [[CSV: name]] ... [[/CSV]]
// The page shows a download button for it instead of the raw text.

export type ExportKind = 'pdf' | 'word' | 'csv'

export type ExportFile = {
  kind: ExportKind
  title: string
  body: string
  /** false while the closing marker has not arrived yet */
  isComplete: boolean
  /** names and numbers in the file that are not in the document, found when it was saved */
  unverified: string[]
}

const OPEN = /\[\[(PDF|WORD|CSV):[ \t]*([^\]\n]*?)[ \t]*\]\]/i
// a marker that is still arriving
const PARTIAL_OPEN = /\[\[?(?:(?:P(?:D(?:F)?)?|W(?:O(?:R(?:D)?)?)?|C(?:S(?:V)?)?)(?::[^\]\n]*\]?)?)?$/i

const DEFAULT_TITLES: Record<ExportKind, string> = {
  pdf: 'DocuSense answer',
  word: 'DocuSense answer',
  csv: 'DocuSense table',
}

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

    const close = new RegExp(`\\[\\[/${kind}((?:\\|[^\\]|\\n]*)*)\\]\\]`, 'i').exec(rest)
    const body = close ? rest.slice(0, close.index) : rest
    files.push({
      kind,
      title: open[2]!.trim() || DEFAULT_TITLES[kind],
      body: body.replace(/^\s*\n/, '').trimEnd(),
      // rows of a spreadsheet are filled in once the whole answer has arrived
      isComplete: Boolean(close) && !body.includes('[[ROWS:'),
      unverified: close ? close[1]!.split('|').filter(Boolean) : [],
    })
    rest = close ? rest.slice(close.index + close[0].length) : ''
  }

  // hide a marker that is still arriving
  text += rest.replace(PARTIAL_OPEN, '')
  return { text: text.replace(/\n{3,}/g, '\n\n').trim(), files }
}

/** 900 B, 88 KB, 1.4 MB */
export const formatSize = (bytes: number) => {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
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

// ---- checking a file against the document ----
//
// A file is written by the model, so a name can be changed on the way (a company
// written as CGM when the document says CGI). Before the answer is saved, each name
// and number in a file is looked up in the document text. Those that are not there
// are written into the closing marker, as [[/PDF|CGM|OCI]], and shown as a warning.

const WORD = /[\p{L}\p{N}]+(?:['’][\p{L}]+)?/gu
const NUMBER = /\d[\d,]*(?:\.\d+)?/g
const EMAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g
const MAX_UNVERIFIED = 12

// ordinary words that a summary uses for its own headings and labels
const PLAIN_WORDS = new Set(
  `about action actions address amount amounts answer answers area article available average basic benefit benefits
  budget category change changes city company contact contents context cost costs country date dates department
  description detail details document documents duration education email employee employees end example experience
  expertise
  extra fact facts feature features file files final first following general group health history important index
  information item items key language languages last list location main manager member members month months name
  names note notes number numbers option options order orders overview page pages part parts payment people period
  person phone plan policy price prices process profile project projects question questions range rate reason
  record records region report reports requirement requirements result results resume review role rules salary
  scope second section sections service services skill skills source status step steps summary table team term terms
  third time title tools total type types update value values week weeks work year years
  abnormal analysis assessment conclusion finding findings future highlights indicators insights interpretation
  level levels measurement measurements normal observation observations parameter parameters physical
  recommendation recommendations suggested test tests utilities utility vital vitals`
    .split(/\s+/)
    .filter(Boolean)
)

const singular = (word: string) => (word.length > 3 ? word.replace(/s$/, '') : word)

/** The word, and what it may look like as one or as many: "topologies" is also "topology". */
const forms = (word: string) => [
  word,
  singular(word),
  `${word}s`,
  `${word}es`,
  word.replace(/ies$/, 'y'),
  word.replace(/(s|x|ch|sh)es$/, '$1'),
  word.replace(/y$/, 'ies'),
]

const lower = (text: string) =>
  text
    .toLowerCase()
    .replace(/(\d),(?=\d)/g, '$1')
    .replace(/[’]/g, "'")

const withoutPossessive = (word: string) => word.replace(/'s$/, '')

/** Names, abbreviations, numbers and addresses in the text that the document does not contain. */
export const findUnverified = (text: string, source: string, question = '') => {
  const raw = `${source}\n${question}`
  const known = lower(raw)
  const words = new Set(
    Array.from(known.matchAll(WORD), (match) => withoutPossessive(match[0]))
  )
  const missing: string[] = []
  const flag = (term: string) => {
    if (!missing.includes(term)) missing.push(term)
  }

  for (const match of Array.from(text.matchAll(EMAIL))) {
    if (!known.includes(match[0].toLowerCase())) flag(match[0])
  }

  for (const match of Array.from(text.matchAll(NUMBER))) {
    const number = match[0].replace(/,/g, '').replace(/\.$/, '')
    // one digit is too common to mean anything, and list numbers are not facts
    if (number.length < 2) continue
    if (!new RegExp(`(^|[^\\d.])${number.replace('.', '\\.')}(?![\\d]|\\.\\d)`).test(known)) flag(number)
  }

  for (const match of Array.from(text.matchAll(WORD))) {
    const word = match[0]
    const base = withoutPossessive(word)
    const key = base.toLowerCase()
    if (forms(key).some((form) => words.has(form))) continue
    if (PLAIN_WORDS.has(key) || PLAIN_WORDS.has(singular(key))) continue
    const isAcronym = /^\p{Lu}{2,}$/u.test(base)
    const isName = /^\p{Lu}\p{Ll}+$/u.test(base)
    if (!isAcronym && !isName) continue

    // PDF text often runs words together ("CGIMarch 2025", "EngineeringCGPA"), so the
    // word is looked for inside such runs too, where a capital letter starts a new word
    const inRun = new RegExp(`${isAcronym ? '(?<!\\p{Lu})' : ''}${base}(?!\\p{Ll})`, 'u')
    if (inRun.test(raw)) continue

    // a capital letter that starts a line, a cell or a sentence says nothing
    if (isName) {
      const before = text.slice(0, match.index).replace(/[ \t*_]+$/, '')
      if (!before || /[\n|,:.!?;(•>#-]$/.test(before)) continue
    }
    flag(base)
  }

  return missing.slice(0, MAX_UNVERIFIED).map((term) => term.replace(/[|\]]/g, ''))
}

const WHOLE_BLOCK = /(\[\[(PDF|WORD|CSV):([^\]\n]*)\]\])([\s\S]*?)\[\[\/\2((?:\|[^\]|\n]*)*)\]\]/gi

/** Notes in each finished file which of its names and numbers are not in the document. */
export const verifyExports = (answer: string, source: string, question = '') =>
  closeOpenBlock(answer).replace(WHOLE_BLOCK, (_all, open: string, kind: string, title: string, body: string) => {
    // a line asking for spreadsheet rows is not part of the file
    const written = body.replace(/^[ \t]*\[\[ROWS:.*$/gm, '')
    const missing = findUnverified(`${title}\n${written}`, source, question)
    return `${open}${body}[[/${kind}${missing.map((term) => `|${term}`).join('')}]]`
  })

/** A file whose closing marker the model forgot gets one, so it still becomes a download. */
export const closeOpenBlock = (answer: string) => {
  const last = splitExports(answer).files.at(-1)
  if (!last) return answer
  const kind = last.kind.toUpperCase()
  const block = answer.slice(answer.toUpperCase().lastIndexOf(`[[${kind}:`))
  return block.toUpperCase().includes(`[[/${kind}`) ? answer : `${answer.trimEnd()}\n[[/${kind}]]`
}
