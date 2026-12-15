// One step of preparing a large file, asked for by the page that has the file open. The page asks again
// after each answer, so the preparing goes on for as long as it is open, and after a refresh, a closed
// tab or a stopped server it simply picks up from what was saved. Nothing here needs to remember.

import { REQUEST_BUDGET_MS } from '@/config/large-index'
import { db } from '@/db'
import { PARTLY_INDEXED } from './file-state'
import { downloadDocuments } from './indexing'
import { continueIndexing } from './large-index'

export type IndexStep =
  | { state: 'missing' }
  /** nothing to prepare: the file is complete, or small enough to need no search */
  | { state: 'ready' }
  | {
      state: 'working'
      done: number
      total: number
      /** someone else is preparing it right now */
      isBusy: boolean
      isRateLimited: boolean
      isComplete: boolean
      /** when to ask again, in milliseconds */
      retryAfterMs: number
    }

// how long the page waits before asking again
const RETRY = { next: 500, busy: 15_000, rateLimited: 60_000, error: 30_000 }

export const indexStep = async (userId: string, fileId: string, budgetMs = REQUEST_BUDGET_MS): Promise<IndexStep> => {
  const file = await db.file.findFirst({ where: { id: fileId, userId } })
  if (!file) return { state: 'missing' }
  // only a file that is known to be unfinished is worked on
  if (file.uploadStatus !== 'SUCCESS' || file.processingStage !== PARTLY_INDEXED) return { state: 'ready' }

  // the latest thing asked about this file: its pieces are prepared first
  const asked = await db.message.findFirst({
    where: {
      userId,
      isUserMessage: true,
      OR: [{ fileId }, { Chat: { files: { some: { id: fileId } } } }],
    },
    orderBy: { createdAt: 'desc' },
    select: { text: true },
  })

  const documents = await downloadDocuments(file)
  const outcome = await continueIndexing({ file, documents, question: asked?.text, budgetMs })

  const retryAfterMs = outcome.isComplete
    ? 0
    : outcome.isBusy
      ? RETRY.busy
      : outcome.isRateLimited
        ? RETRY.rateLimited
        : outcome.stoppedBy === 'error'
          ? RETRY.error
          : RETRY.next

  return {
    state: 'working',
    done: outcome.done,
    total: outcome.total,
    isBusy: outcome.isBusy,
    isRateLimited: Boolean(outcome.isRateLimited),
    isComplete: outcome.isComplete,
    retryAfterMs,
  }
}
