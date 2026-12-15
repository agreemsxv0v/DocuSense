// Quotes that prove an answer, and the check that they are really in the document.
//
// The model ends an answer with lines such as [[QUOTE: "exact words"]]. Before the
// answer is saved, the server looks for those words in the text the model was given
// and rewrites each tag with the result:
//   [[QUOTE|ok|page 3|exact words]]   found, and where
//   [[QUOTE|no||exact words]]         not found anywhere: the model made it up or changed it

const MODEL_TAG = /\[\[QUOTE:\s*["“]?([\s\S]*?)["”]?\s*\]\]/g
const CHECKED_TAG = /\[\[QUOTE\|(ok|no)\|([^|\]]*)\|([\s\S]*?)\]\]/g
// a tag that is still arriving, or is cut off
const UNFINISHED_TAG = /\[\[?(?:Q(?:U(?:O(?:T(?:E[\s\S]*)?)?)?)?)?$/

const MAX_QUOTES = 3
// a few characters would match almost anywhere
const MIN_LENGTH = 6
// without spaces to separate words, it takes more to be sure
const MIN_GLUED_LENGTH = 15

const normalize = (text: string) =>
  text
    .toLowerCase()
    .replace(/[‘’“”"'`*_]/g, '')
    .replace(/[‐-―]/g, '-')
    // a table row is quoted with tabs or bars between its cells, sometimes written out as \t
    .replace(/\\[tnr]|\|/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()

const unspaced = (text: string) => text.replace(/ /g, '')

type Segment = { file?: string; page?: number; text: string }

// the model is given "=== FILE: name ===" headings (several files) and "[Page 3]" lines (PDFs)
const MARKERS = /^(?:=== FILE: (.+?) ===|\[Page (\d+)\])[ \t]*$/gm

const toSegments = (context: string): Segment[] => {
  const segments: Segment[] = []
  let file: string | undefined
  let page: number | undefined
  let from = 0

  const close = (to: number) => {
    const text = normalize(context.slice(from, to))
    if (text) segments.push({ file, page, text })
  }

  for (const match of Array.from(context.matchAll(MARKERS))) {
    close(match.index!)
    if (match[1] !== undefined) {
      file = match[1]
      page = undefined
    } else {
      page = Number(match[2])
    }
    from = match.index! + match[0].length
  }
  close(context.length)
  return segments
}

const where = (segment: Segment) =>
  [segment.file, segment.page ? `page ${segment.page}` : '']
    .filter(Boolean)
    .join(', ')
    // these characters separate the parts of a checked tag
    .replace(/[|\]]/g, ' ')

/** Looks for a quote in the text given to the model. "..." in a quote means words left out. */
export const findQuote = (segments: Segment[], quote: string) => {
  const parts = normalize(quote)
    .split(/\s*(?:\.\.\.|…)\s*/)
    .filter(Boolean)
  if (parts.join('').length < MIN_LENGTH) return null

  const search = (wanted: string[], read: (text: string) => string) => {
    const holdsAll = (text: string) => wanted.every((part) => text.includes(part))

    const segment = segments.find(({ text }) => holdsAll(read(text)))
    if (segment) return { where: where(segment) }

    // the words may run across a page break
    return holdsAll(read(segments.map(({ text }) => text).join(' '))) ? { where: '' } : null
  }

  const found = search(parts, (text) => text)
  if (found) return found

  // text taken from a PDF often loses the space where a line wraps ("addressof"),
  // so the same letters in the same order count too
  const glued = parts.map(unspaced)
  return glued.join('').length >= MIN_GLUED_LENGTH ? search(glued, unspaced) : null
}

// "is not in the document", "is not mentioned in the file", "the document contains nothing about", "has no information"
const NOT_FOUND: RegExp[] = [
  /^\W*not (?:in|found in|mentioned in|stated in|given in)\b[^.]{0,20}\b(?:document|file|pdf|text|content)\b/i,
  /\b(?:is|are|was|were|be|isn't|aren't)\b[^.]{0,30}\bnot\b[^.]{0,40}\b(?:in|found in|mentioned in|stated in|given in|present in|covered in|part of)\b[^.]{0,20}\b(?:document|file|pdf|text|content|parts)\b/i,
  /\b(?:isn't|aren't|wasn't|weren't)\b[^.]{0,40}\b(?:in|found in|mentioned in|stated in|given in|present in|covered in)\b[^.]{0,20}\b(?:document|file|pdf|text|content|parts)\b/i,
  /\b(?:document|file|pdf|text|content)\b[^.]{0,40}\b(?:contains?|has|have|says?|mentions?|includes?|states?|gives?|provides?)\s+(?:nothing|no\b)/i,
  /\b(?:document|file|pdf|text|content)\b[^.]{0,40}\b(?:does not|doesn't|do not|did not|didn't|never)\s+(?:contain|mention|say|include|state|give|provide|specify|list|cover|have)\b/i,
  /\bno (?:mention|information|reference|details?) (?:of|about|on|regarding)\b/i,
  /\bnothing (?:about|on|regarding)\b/i,
]

/**
 * True when an answer is the statement that something is not in the document. Only its first sentence
 * counts, so an answer that gives facts and then notes a missing detail is not one.
 */
export const saysNotInDocument = (answer: string) => {
  const text = answer
    .replace(/\[\[SOURCE:[^\]]*\]\]/gi, '')
    .replace(MODEL_TAG, '')
    .replace(CHECKED_TAG, '')
    .replace(/\s+/g, ' ')
    .trim()
  // a guess at a typo comes first: "Assuming you meant X, the document has nothing about it."
  const first = (text.replace(/^assuming you meant[^.,]*[.,]\s*/i, '').split(/(?<=[.!?])\s+/)[0] ?? '')
  return NOT_FOUND.some((pattern) => pattern.test(first))
}

/**
 * Takes the quotes out of an answer that says something is not in the document. A quote that exists in
 * the document proves nothing about what is not there, and it would be shown as found.
 */
export const withoutQuotesIfNotFound = (answer: string) =>
  saysNotInDocument(answer) ? answer.replace(CHECKED_TAG, '').replace(MODEL_TAG, '').replace(UNFINISHED_TAG, '').trimEnd() : answer

/** Marks every quote in an answer as found or not found in the text the model was given. */
export const verifyQuotes = (answer: string, context: string) => {
  const segments = toSegments(context)
  let count = 0

  return answer.replace(MODEL_TAG, (_tag, quote: string) => {
    if (++count > MAX_QUOTES) return ''
    const clean = quote.replace(/\s+/g, ' ').trim().replace(/\]\]/g, '] ]')
    const found = findQuote(segments, clean)
    return found
      ? `[[QUOTE|ok|${found.where}|${clean}]]`
      : `[[QUOTE|no||${clean}]]`
  })
}

/**
 * The page a checked quote was found on, and its file in a chat about several.
 * `where` reads "page 3" or "report.pdf, page 3"; files without pages give null.
 */
export const quotePage = (where: string) => {
  const match = where.match(/^(?:(.+), )?page (\d+)$/)
  return match ? { fileName: match[1], page: Number(match[2]) } : null
}

/** A file name as it appears in `where`. */
export const nameInQuote = (fileName: string) => fileName.replace(/[|\]]/g, ' ')

export type Quote = {
  /** pending: written by the model but not checked yet, so it is not shown */
  status: 'ok' | 'no' | 'pending'
  where: string
  text: string
}

/** Takes the quote tags out of an answer, for showing them apart from the text. */
export const splitQuotes = (answer: string): { text: string; quotes: Quote[] } => {
  const quotes: Quote[] = []

  const text = answer
    .replace(CHECKED_TAG, (_tag, status: 'ok' | 'no', where: string, quote: string) => {
      quotes.push({ status, where, text: quote.trim() })
      return ''
    })
    .replace(MODEL_TAG, (_tag, quote: string) => {
      quotes.push({ status: 'pending', where: '', text: quote.trim() })
      return ''
    })
    .replace(UNFINISHED_TAG, '')

  return { text: text.trimEnd(), quotes }
}
