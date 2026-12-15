// Hybrid search. Searching by meaning is poor at exact things such as a code, an
// order number or a surname, so the passages are searched for the words as well.

import type { FoundPassage } from './retrieval'
import { SECTION_LABEL } from './structure'

/** How many passages found only by their words are added to those found by meaning. */
export const KEYWORD_EXTRA = 3

// words that say nothing about which passage is wanted
const STOP_WORDS = new Set(
  `a an and are as at be been but by can could did do does for from get had has have how i if in is
  it its me my need needs of on or our please should so tell than that the their them then there
  these they this those to was we were what when where which who why will with would you your
  about give show explain describe define find mean means say says`.split(/\s+/)
)

// "E-4107", "10.0.0.1" and "ab_12" are each one word
const WORD = /[\p{L}\p{M}\p{N}]+(?:[-_./][\p{L}\p{M}\p{N}]+)*/gu

// so that "fuse" finds "fuses"
const singular = (word: string) =>
  word.length > 3 && /[^s]s$/.test(word) ? word.slice(0, -1) : word

const words = (text: string) => {
  const found: string[] = []
  for (const word of text.toLowerCase().match(WORD) ?? []) {
    found.push(singular(word))
    const pieces = word.split(/[-_./]/)
    // someone may type only the "4107" of "E-4107"
    if (pieces.length > 1) found.push(...pieces.filter((p) => p.length > 1).map(singular))
  }
  return found
}

const searchWords = (question: string) =>
  Array.from(new Set(words(question))).filter((w) => w.length > 1 && !STOP_WORDS.has(w))

// the page a chunk is from is written on its first line, and is not part of its text
const PAGE_HEADER = /^\[Page (\d+)\]\n/

/**
 * The passages that contain the words of the question, best first (BM25: a rare
 * word counts for more than a common one). Returns their positions in `texts`.
 */
export const rankByKeywords = (question: string, texts: string[], limit: number) => {
  const wanted = searchWords(question)
  const passages = texts.map((text) => words(text.replace(PAGE_HEADER, '')))
  const average = passages.reduce((sum, p) => sum + p.length, 0) / (passages.length || 1)

  const scores = passages.map(() => 0)
  for (const word of wanted) {
    const counts = passages.map((p) => p.filter((w) => w === word).length)
    const having = counts.filter(Boolean).length
    // a word in most passages does not tell them apart
    if (!having || having > Math.max(1, passages.length / 2)) continue
    const rarity = Math.log(1 + (passages.length - having + 0.5) / (having + 0.5))

    counts.forEach((count, i) => {
      if (!count) return
      const length = 0.25 + 0.75 * (passages[i]!.length / (average || 1))
      scores[i]! += (rarity * (count * 2.2)) / (count + 1.2 * length)
    })
  }

  const best = Math.max(0, ...scores)
  return scores
    .map((score, i) => ({ score, i }))
    // far behind the best one means only a minor word matched
    .filter(({ score }) => score > 0 && score >= best / 2)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map(({ i }) => i)
}

const SNIPPET_LENGTH = 140
const SECTION_LINE = new RegExp(`^${SECTION_LABEL}.*\n`)

/** A short piece of a passage, starting near the words searched for if it has any. */
const snippet = (text: string, question: string) => {
  const plain = text.replace(PAGE_HEADER, '').replace(SECTION_LINE, '').replace(/\s+/g, ' ').trim()
  const lower = plain.toLowerCase()

  // the longest word is usually the most telling one
  const at = searchWords(question)
    .sort((a, b) => b.length - a.length)
    .map((word) => lower.indexOf(word))
    .find((i) => i >= 0)

  let start = 0
  if (at !== undefined && at > SNIPPET_LENGTH / 2) {
    start = plain.indexOf(' ', at - SNIPPET_LENGTH / 2) + 1
  }

  let end = start + SNIPPET_LENGTH
  if (end < plain.length) end = Math.max(plain.lastIndexOf(' ', end), start + SNIPPET_LENGTH / 2)
  return plain.slice(start, end).trim()
}

// a code or model name has letters and digits, as "E-37", "HX-200" or "KY-55"
const codes = (text: string) =>
  (text.toLowerCase().match(WORD) ?? []).filter((word) => /\p{L}/u.test(word) && /\p{N}/u.test(word))

/**
 * Passages holding more of the codes typed in the question come first: the fault
 * table of the HX-200 before that of another machine with the same fault code.
 * Otherwise the order stays as it was.
 */
export const byCodes = (question: string, passages: string[]) => {
  const wanted = Array.from(new Set(codes(question)))
  const held = (passage: string) => {
    const there = new Set(codes(passage))
    return wanted.filter((code) => there.has(code)).length
  }
  return wanted.length ? [...passages].sort((a, b) => held(b) - held(a)) : passages
}

/**
 * Puts both searches together. Everything found by meaning is kept, so adding
 * the keyword search can never lose a passage; the best few found only by their
 * words are added after them. Then those with the question's codes move up.
 */
export const combine = (
  question: string,
  texts: string[],
  /** passages found by meaning, best first */
  byMeaning: string[],
  fileName?: string,
  /**
   * When only some pieces are searchable by meaning, the word search has to carry more:
   * how many passages it may look for, and how many of them may be added.
   */
  options?: { keywordLimit: number; extra: number }
) => {
  const byKeyword = rankByKeywords(question, texts, options?.keywordLimit ?? byMeaning.length).map((i) => texts[i]!)
  const extra = byKeyword.filter((text) => !byMeaning.includes(text)).slice(0, options?.extra ?? KEYWORD_EXTRA)
  const passages = byCodes(question, [...byMeaning, ...extra])

  const found = passages.map((text): FoundPassage => {
    const meaningRank = byMeaning.indexOf(text)
    const keywordRank = byKeyword.indexOf(text)
    const meaning = meaningRank >= 0
    const keyword = keywordRank >= 0
    const page = PAGE_HEADER.exec(text)?.[1]
    // strong: both searches agree. good: near the top of one of them
    const nearTop = (meaning && meaningRank < byMeaning.length / 2) || keywordRank === 0

    return {
      page: page ? Number(page) : null,
      ...(fileName ? { file: fileName } : {}),
      text: snippet(text, question),
      meaning,
      keyword,
      strength: meaning && keyword ? 3 : nearTop ? 2 : 1,
    }
  })

  return { passages, found }
}

// the same words, whatever their order or small words around them
const sameWords = (a: string, b: string) => searchWords(a).sort().join(' ') === searchWords(b).sort().join(' ')

/**
 * `combine` for the question that was searched with, and, when the file is only partly prepared and that
 * found nothing, once more for the question as it was asked. A rewrite of a follow-up can lose the very name
 * being asked about, and then nothing would be found though the words are in the file. Nothing is repeated
 * when something was found, or when the original asks for the same words.
 */
export const combineWithFallback = (
  question: string,
  original: string,
  texts: string[],
  byMeaning: string[],
  fileName?: string,
  /** given only for a file that is not completely prepared */
  options?: { keywordLimit: number; extra: number }
) => {
  const primary = combine(question, texts, byMeaning, fileName, options)
  const primaryHits = primary.found.length
  if (!options || primaryHits || sameWords(question, original)) {
    return { ...primary, primaryHits, fallback: { ran: false, hits: 0 } }
  }
  const again = combine(original, texts, byMeaning, fileName, options)
  return { ...again, primaryHits, fallback: { ran: true, hits: again.found.length } }
}
