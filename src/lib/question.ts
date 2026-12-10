// Decides whether a question can be answered from a few parts of a document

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
  tell mean said says used uses work like some more most just only very here`.split(/\s+/)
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

/**
 * True when a word of the question is not in the document but one letter from
 * a word that is, as "icon" for "iron". Searching for the wrong spelling finds
 * the wrong parts, so everything is read instead.
 */
export const hasLikelyTypo = (question: string, text: string) => {
  const split = (value: string) => value.toLowerCase().split(/[^\p{L}]+/u)
  const known = new Set(split(text))

  return split(question).some((word) => {
    if (word.length < 4 || EMPTY_WORDS.has(word) || QUESTION_WORDS.has(word)) return false
    // a plural or singular of a word in the document is spelled fine
    if (known.has(word) || known.has(`${word}s`) || known.has(word.replace(/s$/, ''))) return false
    // typos rarely change the first letter, while different words often do
    return Array.from(known).some((other) => other[0] === word[0] && oneLetterApart(word, other))
  })
}

// working these out needs real arithmetic, which the model is not good at without running code
const NEEDS_CALCULATION =
  /\b(total|totals|sum|add up|average|mean|median|percent\w*|how many|count|number of|revenue|most|least|highest|lowest|largest|smallest|biggest|maximum|minimum|difference|per)\b/i

export const needsCalculation = (question: string) => NEEDS_CALCULATION.test(question)

/** True when the question may only make sense after what was said before it. */
export const isFollowUp = (question: string) => !hasSubject(question) || FOLLOW_UP.test(question)

export const needsWholeDocument = (question: string) =>
  NEEDS_EVERYTHING.test(question) || isFollowUp(question)
