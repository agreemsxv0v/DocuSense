// Decides whether a question can be answered from a few parts of a document

import { isEnglishWord } from './english'

// counting, listing, summarising and comparing need every part
const NEEDS_EVERYTHING =
  /\b(how many|count|total|number of|list|all|every|each|whole|entire|full|summar\w*|overview|outline|main (points?|topics?|ideas?)|compare|comparison|differences?|versus|vs|between|average|sum|most|least|highest|lowest|biggest|smallest)\b/i

// a follow-up cannot be searched for, as its own words don't say what it means
const FOLLOW_UP =
  /\b(it|that|this|these|those|them|they|above|previous|more|again|also)\b|^\s*(and|so|what about|how about)\b/i

// words that name no subject, as in "hello there" or "give me an example"
const EMPTY_WORDS = new Set(
  `a an the is are was of in on to for and or me my you your i we do does can could would please
  what who why how when where which tell explain define describe give show about
  hi hii hello hey there thanks thank ok okay yes no good great nice cool
  example examples detail details elaborate simpler simple words brief briefly`.split(/\s+/)
)

const hasSubject = (question: string) =>
  question
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .some((word) => word.length > 1 && !EMPTY_WORDS.has(word))

// everyday words of a question, which are often one letter from a word in a document
const QUESTION_WORDS = new Set(
  `what when where which whom whose with will would does have this that these those them they their
  there then than from been were also into your need much many make made take give gets name show
  tell mean said says used uses work like some more most just only very here
  word docx file files format excel download create convert`.split(/\s+/)
)

/** True when one added, removed, changed or swapped letter turns a into b. */
const oneLetterApart = (a: string, b: string) => {
  if (a === b || Math.abs(a.length - b.length) > 1) return false
  let i = 0
  while (i < a.length && a[i] === b[i]) i++
  if (a.length === b.length) {
    const changed = a.slice(i + 1) === b.slice(i + 1)
    const swapped = a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2)
    return changed || swapped
  }
  const [short, long] = a.length < b.length ? [a, b] : [b, a]
  return short.slice(i) === long.slice(i + 1)
}

const MAX_GUESSES = 3

// "measures" and "measured", "manages" and "manager": forms of one word, not a mistake
const root = (word: string) => word.replace(/(ing|ed|er|es|s|d|r|e)$/, '')

// "Max loadBelt speed": the cells of a PDF table are often read as one run
const wordsIn = (text: string) =>
  text
    .replace(/(\p{Ll})(\p{Lu})/gu, '$1 $2')
    .toLowerCase()
    .split(/[^\p{L}]+/u)

/**
 * The words of a question that could have been mistyped. Numbers, codes and model
 * names ("HX-100"), abbreviations and names are never touched.
 */
const candidates = (question: string) =>
  (question.match(/[\p{L}\p{N}]+(?:[-_./][\p{L}\p{N}]+)*/gu) ?? [])
    .filter((token, i) => {
      if (/\p{N}/u.test(token)) return false
      if (token.length > 1 && token === token.toUpperCase()) return false
      // a capital letter inside a sentence marks a name
      return i === 0 || token[0] === token[0]!.toLowerCase()
    })
    .flatMap((token) => token.toLowerCase().split(/[^\p{L}]+/u))

export type Typo = {
  word: string
  /** words of the document that are one letter from it */
  meant: string[]
  /** an English word, so it may well be what the user meant to type */
  isWord: boolean
}

/**
 * Words of the question that are not in the document but one letter from words
 * that are, as "icon" for "iron", with those words.
 */
export const findLikelyTypos = (question: string, text: string) => {
  const known = new Set(wordsIn(text))
  const typos: Typo[] = []

  for (const word of candidates(question)) {
    if (word.length < 4 || EMPTY_WORDS.has(word) || QUESTION_WORDS.has(word)) continue
    // verbs such as "leading" are ordinary words, however close to "loading"
    if (/(ing|ed)$/.test(word)) continue
    // a plural or singular of a word in the document is spelled fine
    if (known.has(word) || known.has(`${word}s`) || known.has(word.replace(/s$/, ''))) continue
    // typos rarely change the first letter, while different words often do
    const meant = Array.from(known).filter(
      (other) =>
        other.length >= 4 && other[0] === word[0] && oneLetterApart(word, other) && root(other) !== root(word)
    )
    if (meant.length) typos.push({ word, meant: meant.slice(0, MAX_GUESSES), isWord: isEnglishWord(word) })
  }

  return typos
}

/**
 * A word that is no English word and one letter from the document's: searching for
 * it would find the wrong parts, so everything is read instead.
 */
export const hasLikelyTypo = (question: string, text: string) =>
  findLikelyTypos(question, text).some((typo) => !typo.isWord)

/**
 * What to search the words for. A real word that may be a slip stays as typed, and
 * the document's word is looked for as well.
 */
export const searchWords = (question: string, text: string) =>
  [question, ...findLikelyTypos(question, text).flatMap((typo) => typo.meant)].join(' ')

/** What to tell the model about them, after the question. Empty when there are none. */
export const typoNote = (question: string, text: string) =>
  findLikelyTypos(question, text)
    .map(({ word, meant, isWord }) => {
      const options = meant.map((other) => `"${other}"`).join(' or ')
      // several words are as close: picking one of them would be a guess
      const several =
        meant.length > 1
          ? ` Several words are as close: if more than one of ${options} would make sense in the question, do not choose and do not stop at saying it is not there, but end by asking "Did you mean ${options}?"`
          : ''
      return isWord
        ? `\n(Note: the document never says "${word}", but it does say ${options}. "${word}" is a real word, so take the question as written: if the document has nothing about "${word}", say that, and do not answer about ${options} instead. Only if the question makes no sense for this document as written, while ${options} plainly fits, begin with "Assuming you meant ..." naming the word. If you cannot tell which was meant, ask.${several})`
        : `\n(Note: "${word}" is not in the document and is not an English word, so it is probably a typing mistake for ${options}. If exactly one reading fits the question, answer about it and begin with "Assuming you meant ..." naming the word. If more than one fits, or none does, do not guess: ask which they meant. Never change a number, code or name.${several})`
    })
    .join('')

// working these out needs real arithmetic, which the model is not good at without running code
const NEEDS_CALCULATION =
  /\b(total|totals|sum|add up|average|mean|median|percent\w*|how many|count|number of|revenue|most|least|highest|lowest|largest|smallest|biggest|maximum|minimum|difference|per)\b/i

export const needsCalculation = (question: string) => NEEDS_CALCULATION.test(question)

// Asks only for another layout of what was just said, or for the rest of it: "in this format",
// "start from a fresh line", "give me the answers too". Such words say nothing about the document.
// A looser reading of "format" would catch "what format is the date in?", which is about the document.
const REFORMAT: RegExp[] = [
  /\bin (?:a |the )?(?:this|that|same|following|proper|correct|right|better|neat|clean|different|another|above|given|your) (?:format|manner|way|style|layout|order|structure)\b/i,
  /\bin (?:a |the )?(?:table|tabular|list|bullets?|bullet points|numbered|points|columns?)\b/i,
  /\b(?:re-?format|re-?style|re-?arrange|re-?order|format (?:it|them|this|that|the answers?))\b/i,
  /\b(?:fresh|new|next|separate|own) lines?\b/i,
  /\bstart\w*\b[^.?!\n]*\b(?:line|below|heading)\b/i,
  /\b(?:shi|sahi|theek|thik) se\b/i,
  // "gvie me the ans tooo": the answers to what was listed, which is more of the same answer
  /\bg(?:iv|vi)e\b[^.?!\n]*\b(?:ans|answers?)\b[^.?!\n]*\b(?:too+|also|as well|with (?:it|them))\b/i,
]

/**
 * True when the message only asks for another presentation of the previous answer, or for the rest of
 * it, so it is not a question about the document and the document's words are not looked up for it.
 */
export const isReformatRequest = (message: string, history: { isUserMessage: boolean }[] = []) =>
  history.some((turn) => !turn.isUserMessage) && message.length <= 600 && REFORMAT.some((pattern) => pattern.test(message))

/** True when the question may only make sense after what was said before it. */
export const isFollowUp = (question: string) => !hasSubject(question) || FOLLOW_UP.test(question)

export const needsWholeDocument = (question: string) =>
  NEEDS_EVERYTHING.test(question) || isFollowUp(question)
