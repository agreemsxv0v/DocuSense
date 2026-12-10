// Which pieces of text on a PDF page hold a quote, so they can be highlighted.
// A page's text comes in many small pieces, often a word or a table cell each.

// spacing and punctuation differ between the quote and the page
const squash = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')

// a line this short could be anywhere on the page
const MIN_LINE = 4

/** Indexes of the pieces to highlight. Empty when the quote is not on the page. */
export const findQuotePieces = (pieces: string[], quote: string) => {
  const squashed = pieces.map(squash)
  const page = squashed.join('')
  const found = new Set<number>()

  const mark = (wanted: string) => {
    const from = wanted ? page.indexOf(wanted) : -1
    if (from < 0) return false
    const to = from + wanted.length
    let start = 0
    squashed.forEach((piece, i) => {
      const end = start + piece.length
      if (piece && start < to && end > from) found.add(i)
      start = end
    })
    return true
  }

  // "..." means words left out, and line breaks are sometimes written out as \n
  const parts = quote.replace(/\\[tnr]/g, '\n').split(/\.\.\.|…/)

  for (const part of parts) {
    if (mark(squash(part))) continue
    // the cells of a table row may be in another order on the page
    for (const line of part.split(/[\n|]/).map(squash)) {
      if (line.length >= MIN_LINE) mark(line)
    }
  }

  return Array.from(found).sort((a, b) => a - b)
}
