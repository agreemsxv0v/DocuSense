// Cuts a document into pieces for searching along its own structure, not every so
// many characters. A piece never continues into the next chapter, table rows stay
// together, and each piece says which headings it is under: "replace the filter
// every 30 days" is no use unless the search also knows which machine that is.

import type { Document } from 'langchain/document'
import type { Heading } from './documents'
import type { LineLook } from './pdf-read'

export const CHUNK_SIZE = 2000
export const CHUNK_OVERLAP = 200

/** Written before the headings a piece is under. */
export const SECTION_LABEL = 'Section: '

// a piece this short is joined to the next one of the same rank instead
const SMALLEST = 300
const MAX_PATH = 200

type Line = {
  text: string
  level?: number
  isRow?: boolean
  /** a header or footer that every page has */
  isRepeated?: boolean
}

const NAMED = /^(chapter|section|part|appendix|article)\s+[\dIVX]+\b/i
const NUMBERED = /^(\d+(?:\.\d+)+)\.?\s+\p{Lu}/u
const ENDS_LIKE_A_SENTENCE = /[.,;:!?]$/

/** How deep a heading is, judging by its words alone. 0 when it is not one. */
const levelFromWords = (text: string) => {
  if (text.length > 80 || ENDS_LIKE_A_SENTENCE.test(text)) return 0
  if (NAMED.test(text)) return 1
  const numbered = NUMBERED.exec(text)
  if (numbered) return numbered[1]!.split('.').length
  const letters = text.replace(/[^\p{L}]/gu, '')
  const isCapitals = letters.length >= 4 && letters === letters.toUpperCase() && letters !== letters.toLowerCase()
  return isCapitals && text.length <= 60 && !/[|\d]{3}/.test(text) ? 1 : 0
}

/** A short line of its own before a longer paragraph, as in a Word or text file. */
const looksLikeTitle = (lines: string[], i: number) => {
  const text = lines[i]!.trim()
  if (!/^\p{Lu}/u.test(text) || text.length > 70 || text.split(/\s+/).length > 9) return false
  if (ENDS_LIKE_A_SENTENCE.test(text) || /\||^Row \d+ -|^\S+:\s/.test(text)) return false
  if (i > 0 && lines[i - 1]!.trim()) return false
  const next = lines.slice(i + 1).find((line) => line.trim())
  return Boolean(next && next.trim().length > 80)
}

// "2 Training" is the parent of the "2.1 Renewal" that comes after it
const PARENT = /^(\d+)[.)]?\s+\p{Lu}/u

const isParent = (lines: string[], i: number) => {
  const text = lines[i]!.trim()
  const number = PARENT.exec(text)?.[1]
  if (!number || text.length > 80 || ENDS_LIKE_A_SENTENCE.test(text)) return false
  // the next numbered heading below it is one of its own
  const child = lines.slice(i + 1).map((line) => NUMBERED.exec(line.trim())?.[1]).find(Boolean)
  return child?.split('.')[0] === number
}

// Word's automatic numbering is not part of the text: "3. Night shift" is read as
// "Night shift". So a plain title just before a "3.1" is the parent of that group.
const startsGroup = (lines: string[], i: number) => {
  const next = lines.slice(i + 1).map((line) => NUMBERED.exec(line.trim())?.[1]).find(Boolean)
  return /^\d+\.1$/.test(next ?? '')
}

/** The size most of the text is written in. */
const bodySize = (documents: Document[]) => {
  const characters = new Map<number, number>()
  for (const doc of documents) {
    const looks = doc.metadata?.looks as LineLook[] | undefined
    doc.pageContent.split('\n').forEach((text, i) => {
      const size = Math.round((looks?.[i]?.size ?? 0) * 2) / 2
      if (size) characters.set(size, (characters.get(size) ?? 0) + text.length)
    })
  }
  return Array.from(characters).sort((a, b) => b[1] - a[1])[0]?.[0] ?? 0
}

/** Headers and footers: the same line, numbers aside, on most pages. */
const repeatedLines = (documents: Document[]) => {
  const pages = new Map<string, number>()
  const key = (text: string) => text.trim().replace(/\d+/g, '#')
  for (const doc of documents) {
    for (const line of Array.from(new Set(doc.pageContent.split('\n').map(key)))) {
      pages.set(line, (pages.get(line) ?? 0) + 1)
    }
  }
  return (text: string) => documents.length >= 3 && pages.get(key(text))! > documents.length * 0.6
}

/** Every page as lines, with headings and table rows marked. */
const readLines = (documents: Document[]) => {
  const body = bodySize(documents)
  const isRepeated = repeatedLines(documents)

  // bigger text is a heading; the biggest size is the highest level
  const isBig = (size: number) => body > 0 && size >= body * 1.12
  const sizes = Array.from(
    new Set(
      documents.flatMap((doc) =>
        ((doc.metadata?.looks ?? []) as LineLook[])
          .map((look) => Math.round(look.size * 2) / 2)
          .filter(isBig)
      )
    )
  ).sort((a, b) => b - a)

  return documents.map((doc) => {
    const looks = doc.metadata?.looks as LineLook[] | undefined
    const texts = doc.pageContent.split('\n')
    // a Word file's own heading styles, met in the order of the text
    const styled = (doc.metadata?.headings ?? []) as Heading[]
    let next = 0

    return texts.map((raw, i): Line => {
      const text = raw.trim()
      const look = looks?.[i]
      const isRow = (look?.cells ?? 1) > 1 || /^\|.*\|$|\S \| \S/.test(text)
      if (isRepeated(text)) return { text: raw, isRepeated: true }
      if (!text || isRow || !/\p{L}/u.test(text)) return { text: raw, isRow }

      if (text === styled[next]?.text) return { text, level: styled[next++]!.level }

      const marked = /^(#{1,6})\s+(.*)$/.exec(text)
      if (marked) return { text: marked[2]!, level: marked[1]!.length }

      const size = Math.round((look?.size ?? 0) * 2) / 2
      if (isBig(size) && text.length <= 120) return { text, level: sizes.indexOf(size) + 1 }

      if (isParent(texts, i)) return { text, level: sizes.length + 1 }
      const fromWords = levelFromWords(text)
      // below the headings that are bigger than the text
      if (fromWords) return { text, level: sizes.length + fromWords }
      // with real heading styles there is nothing to guess
      if (!looks && !styled.length && looksLikeTitle(texts, i)) return { text, level: sizes.length + (startsGroup(texts, i) ? 1 : 2) }
      return { text: raw }
    })
  })
}

const columns = (row: string) => row.split('|').length

/** The first row of the table that a page ends with, if it ends with one. */
const tableAtTheFoot = (lines: Line[]) => {
  const body = lines.filter((line) => line.text.trim() && !line.isRepeated)
  let start = body.length
  while (start > 0 && body[start - 1]!.isRow) start--
  return body[start]?.text
}

/** A line longer than a whole piece, broken after sentences where it can be. */
const shorten = (text: string, size: number) => {
  const pieces: string[] = []
  let rest = text
  while (rest.length > size) {
    const window = rest.slice(0, size)
    const sentence = window.lastIndexOf('. ') + 1
    const space = window.lastIndexOf(' ')
    const cut = sentence > size / 2 ? sentence : space > 0 ? space : size
    pieces.push(rest.slice(0, cut).trim())
    rest = rest.slice(cut).trim()
  }
  return [...pieces, rest]
}

export const splitByStructure = (documents: Document[], size = CHUNK_SIZE, overlap = CHUNK_OVERLAP) => {
  const chunks: string[] = []
  // the headings in force, carried from one page to the next
  let headings: { level: number; text: string }[] = []
  // the column titles of a table that reached the foot of the last page
  let openTable: string | undefined

  readLines(documents).forEach((lines, pageIndex) => {
    const page = documents[pageIndex]!.metadata?.loc?.pageNumber
    const before = chunks.length

    let buffer: Line[] = []
    let length = 0
    let path = ''
    let hasBody = false

    const emit = (kept: Line[]) => {
      const body = kept.map((line) => line.text).join('\n').trim()
      if (!body) return
      const top = page ? `[Page ${page}]\n` : ''
      chunks.push(`${top}${path ? `${SECTION_LABEL}${path}\n` : ''}${body}`)
    }
    const start = (carried: Line[]) => {
      buffer = carried
      length = carried.reduce((total, line) => total + line.text.length + 1, 0)
      hasBody = carried.some((line) => !line.level)
      path = ''
    }
    const add = (line: Line) => {
      buffer.push(line)
      length += line.text.length + 1
    }
    const setPath = () => {
      path = headings.map((h) => h.text).join(' > ').slice(-MAX_PATH)
    }

    // a table going on from the page before gets its column titles again
    const first = lines.find((line) => line.text.trim() && !line.isRepeated)
    const goesOn =
      openTable && first?.isRow && first.text !== openTable && columns(first.text) === columns(openTable)
    const pageLines: Line[] = goesOn ? [{ text: openTable!, isRow: true }, ...lines] : lines
    openTable = tableAtTheFoot(pageLines)

    for (const line of pageLines) {
      if (line.level) {
        // a heading of the same rank or higher starts a new topic, one below it goes on
        const isNewTopic = line.level <= (headings.at(-1)?.level ?? 0)
        if (hasBody && length >= (isNewTopic ? SMALLEST : size / 2)) {
          emit(buffer)
          start([])
        } else if (hasBody && isNewTopic) {
          // a very short piece is not left alone: it is named after both
          path = `${path}; ${line.text}`
        }
        headings = [...headings.filter((h) => h.level < line.level!), { level: line.level, text: line.text }]
        add(line)
        continue
      }

      const parts = line.text.length > size ? shorten(line.text, size) : [line.text]
      for (const text of parts) {
        const next: Line = { ...line, text }

        if (hasBody && length + text.length > size) {
          // where the table that this row belongs to begins
          let table = buffer.length
          if (next.isRow) while (table > 0 && buffer[table - 1]!.isRow) table--
          const rows = buffer.slice(table)
          const rowsLength = rows.reduce((total, row) => total + row.text.length + 1, 0)

          let carried: Line[] = []
          if (rows.length && table > 0 && rowsLength + text.length <= size) {
            // the whole table moves on to the next piece
            emit(buffer.slice(0, table))
            carried = rows
          } else {
            emit(buffer)
            if (rows.length) {
              // too long for one piece: its column titles go along
              carried = [rows[0]!]
            } else {
              let taken = 0
              for (let i = buffer.length - 1; i >= 0; i--) {
                taken += buffer[i]!.text.length + 1
                if (taken > overlap || buffer[i]!.level) break
                carried.unshift(buffer[i]!)
              }
            }
          }
          start(carried)
          setPath()
        }

        if (!hasBody && text.trim()) {
          setPath()
          hasBody = true
        } else if (!path && hasBody) {
          setPath()
        }
        add(next)
      }
    }

    // headings with nothing under them go on to the next page, unless the page has nothing else
    if (hasBody) emit(buffer)
    else if (chunks.length === before) {
      setPath()
      emit(buffer)
    }
  })

  return chunks
}
