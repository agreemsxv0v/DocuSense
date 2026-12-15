// A question already asked about the same files gets the saved answer at once,
// without using any of the free Gemini limit. A wrong answer costs more than a
// slow one, so it is only reused when it would still be right.

import type { ModelChoice } from './models'
import { isFollowUp } from './question'
import { parseRetrieval } from './retrieval'

export type SavedMessage = {
  text: string
  isUserMessage: boolean
  retrieval?: string | null
  createdAt: Date
}

/** How many earlier messages are looked through. */
export const CACHE_LOOKBACK = 60

const KEPT_FOR_MS = 7 * 24 * 60 * 60 * 1000

// the answer to these changes as time passes, so it is only good for the same day
const CHANGES_WITH_TIME =
  /\b(today|tonight|now|currently|current|presently|present|latest|recent|recently|how long|how old|age|years?|months?|weeks?|ago|since|until|till|left|remaining|expired?|expires|overdue|due|upcoming|next)\b/i

// "he" and "she" mean whoever was last talked about
const ABOUT_SOMEONE = /\b(he|she|him|her|his|hers|their)\b/i

const COMPLAINT = /\b(wrong|incorrect|mistake|not (correct|right|true)|that'?s not|check again)\b/i

// these did not give what was asked for
const FAILED = ['[[QUOTE|no|', 'This reply was cut off', 'could not be copied from your spreadsheet']

const ASKS_FOR_WORD = /\b(docx?|word (document|doc|file))\b/i

const plain = (question: string) =>
  question.toLowerCase().replace(/\s+/g, ' ').replace(/[\s?.!]+$/, '').trim()

/** True when the question means the same thing whatever was said before it. */
export const standsAlone = (question: string) => {
  // "this document" names the file, unlike a "this" that points back
  const text = question.replace(
    /\b(this|that|the) (document|file|pdf|resume|cv|report|sheet|spreadsheet)\b/gi,
    'document'
  )
  return !isFollowUp(text) && !ABOUT_SOMEONE.test(text)
}

// the day in India, where the dates in answers are worked out
const day = (date: Date) => date.toLocaleDateString('en-GB', { timeZone: 'Asia/Kolkata' })

export const isCachedAnswer = (retrieval?: string | null) =>
  Boolean(retrieval?.split(';').includes('cached'))

/**
 * The earlier answer to this question that can be given again, or null.
 * `messages` are the conversation's latest ones, newest first.
 */
export const findCachedAnswer = (
  question: string,
  messages: SavedMessage[],
  now = new Date(),
  /** only an answer from this model will do: asking the other one is the point of switching */
  model: ModelChoice = 'fast'
) => {
  if (!standsAlone(question)) return null
  const wanted = plain(question)

  for (let i = 1; i < messages.length; i++) {
    const asked = messages[i]!
    const answer = messages[i - 1]!
    if (!asked.isUserMessage || answer.isUserMessage || plain(asked.text) !== wanted) continue

    // what the user said after getting it
    const reply = messages.slice(0, i - 1).reverse().find((m) => m.isUserMessage)
    if (reply && COMPLAINT.test(reply.text)) return null

    // made while the file was only partly prepared: the whole of it may answer differently now
    if (parseRetrieval(answer.retrieval ?? '').partial) return null
    // a repeat of an earlier answer: go back to the one that was worked out
    if (isCachedAnswer(answer.retrieval)) continue
    if ((parseRetrieval(answer.retrieval ?? '').model ?? 'fast') !== model) continue

    const age = now.getTime() - answer.createdAt.getTime()
    const isStale =
      age > KEPT_FOR_MS || (CHANGES_WITH_TIME.test(question) && day(answer.createdAt) !== day(now))
    // saved before Word files could be made
    const missedFile = ASKS_FOR_WORD.test(question) && !answer.text.includes('[[WORD:')
    if (isStale || missedFile || !answer.retrieval || FAILED.some((sign) => answer.text.includes(sign))) return null

    return { text: answer.text, retrieval: answer.retrieval }
  }
  return null
}

/** How the repeat is saved: as the first time, marked as reused, without its old time. */
export const asCached = (retrieval: string) =>
  [...retrieval.split(';').filter((part) => !part.startsWith('ms=')), 'cached'].join(';')
