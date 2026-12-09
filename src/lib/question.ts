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

// working these out needs real arithmetic, which the model is not good at without running code
const NEEDS_CALCULATION =
  /\b(total|totals|sum|add up|average|mean|median|percent\w*|how many|count|number of|revenue|most|least|highest|lowest|largest|smallest|biggest|maximum|minimum|difference|per)\b/i

export const needsCalculation = (question: string) => NEEDS_CALCULATION.test(question)

export const needsWholeDocument = (question: string) =>
  !hasSubject(question) ||
  NEEDS_EVERYTHING.test(question) ||
  FOLLOW_UP.test(question)
