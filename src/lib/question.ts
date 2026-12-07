// Decides whether a question can be answered from a few parts of a document

// counting, listing, summarising and comparing need every part
const NEEDS_EVERYTHING =
  /\b(how many|count|total|number of|list|all|every|each|whole|entire|full|summar\w*|overview|outline|main (points?|topics?|ideas?)|compare|comparison|differences?|versus|vs|between|average|sum|most|least|highest|lowest|biggest|smallest)\b/i

// a follow-up cannot be searched for, as its own words don't say what it means
const FOLLOW_UP = /\b(it|that|this|these|those|them|they|above|previous|more|again|also)\b/i

export const needsWholeDocument = (question: string) =>
  question.trim().split(/\s+/).length < 4 ||
  NEEDS_EVERYTHING.test(question) ||
  FOLLOW_UP.test(question)
