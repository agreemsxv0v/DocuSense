// A question can be left without an answer: Stop was pressed, the page was closed or lost its
// connection, or the answer failed after the page had gone. The question itself says which,
// in its otherwise unused `retrieval`, so the chat can tell the user instead of showing nothing.

/** Stop was pressed: the answer is not wanted, and is not saved even if it is finished. */
export const STOPPED = 'stopped'
/** The answer failed after the page had gone, so nobody was there to be told. */
export const FAILED = 'failed'

/**
 * How long an answer may still be on its way after the page lost it. The server keeps writing
 * for at most its 300 seconds, so past this nothing will come.
 */
export const STILL_WRITING_MS = 330_000

export type Unanswered = 'writing' | 'stopped' | 'failed' | 'lost'

/** Why a question has no answer under it. */
export const unansweredState = (
  question: { retrieval?: string | null; createdAt: string | Date },
  now = Date.now()
): Unanswered => {
  if (question.retrieval === STOPPED) return 'stopped'
  if (question.retrieval === FAILED) return 'failed'
  return now - new Date(question.createdAt).getTime() < STILL_WRITING_MS ? 'writing' : 'lost'
}

/**
 * The questions with no answer after them, from messages newest first. A question still on its
 * way to the server (its id is not yet the saved one) is not among them.
 */
export const unansweredQuestions = <T extends { id: string; isUserMessage: boolean }>(newestFirst: T[]) =>
  newestFirst.filter(
    (message, i) =>
      message.isUserMessage &&
      !message.id.startsWith('question-') &&
      (i === 0 || newestFirst[i - 1]!.isUserMessage)
  )
