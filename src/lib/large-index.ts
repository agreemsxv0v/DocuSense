// Preparing a file that is too big to send whole for searching. The pieces are embedded in batches,
// the ones that match the latest question first, then the rest, and the work can be stopped at any
// time (the server's 5 minutes, a rate limit, a closed page) and taken up again by anyone: every piece
// has a fixed name, so the pieces that are saved are known and are not embedded again.

import { randomUUID } from 'node:crypto'

import { LISTING_POLL_MS, LISTING_WAIT_MS, PRIORITY_PIECES } from '@/config/large-index'
import { db } from '@/db'
import { PARTLY_INDEXED } from './file-state'
import { EMBEDDING_BATCH } from './gemini'
import { rankByKeywords } from './hybrid'
import { prismaLease, type Lease } from './index-lease'
import { chunkId, saveBatch, toChunks } from './save-chunks'
import { getIndex, namespaceOf } from './pinecone'
import type { Document } from 'langchain/document'

export type IndexFile = { id: string; chunksTotal?: number | null; chunksDone?: number | null }

/** The places (0, 1, 2 ...) of the pieces that are saved. */
export const listSaved = async (fileId: string) => {
  const index = await getIndex()
  const saved = new Set<number>()
  const prefix = `${fileId}-`
  let paginationToken: string | undefined

  do {
    const page = await index.listPaginated({ namespace: namespaceOf(fileId), prefix, paginationToken })
    for (const { id } of page.vectors ?? []) {
      const place = Number(id?.slice(prefix.length))
      if (Number.isInteger(place)) saved.add(place)
    }
    paginationToken = page.pagination?.next
  } while (paginationToken)

  return saved
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

/**
 * The saved pieces, once the list has caught up with how many the file was recorded as having saved
 * (a holder that has just stopped saved them a moment ago, and the index may not show them yet).
 */
export const listSavedAfterCatchUp = async (fileId: string, total: number) => {
  const row = await db.file.findUnique({ where: { id: fileId }, select: { chunksDone: true, chunksTotal: true } })
  // a count recorded for a file cut into a different number of pieces says nothing about this one
  const expected = row?.chunksTotal === total ? Math.min(row.chunksDone ?? 0, total) : 0
  const waitedUntil = Date.now() + LISTING_WAIT_MS

  for (;;) {
    const saved = await listSaved(fileId)
    if (saved.size >= expected || Date.now() >= waitedUntil) return saved
    await sleep(LISTING_POLL_MS)
  }
}

/** The pieces to embed, in order: those with the words of the question, then the others from the start. */
export const embeddingOrder = (texts: string[], missing: Set<number>, question?: string) => {
  const wanted = question ? rankByKeywords(question, texts, PRIORITY_PIECES) : []
  const first = wanted.filter((place) => missing.has(place))
  const seen = new Set(first)
  const rest = Array.from(missing)
    .filter((place) => !seen.has(place))
    .sort((a, b) => a - b)
  return [...first, ...rest]
}

export type Outcome = {
  done: number
  total: number
  isComplete: boolean
  /** someone else is preparing the file; nothing was embedded here */
  isBusy: boolean
  /** why it stopped early, if it did */
  stoppedBy?: 'time' | 'pieces' | 'lease' | 'error'
  /** a rate limit, which clears by itself */
  isRateLimited?: boolean
  error?: string
}

type Options = {
  file: IndexFile
  documents: Document[]
  /** the latest question: the pieces it asks about are embedded first */
  question?: string
  /** stop starting new batches after this long */
  budgetMs: number
  /** stop once this many pieces are saved altogether (the first slice at upload) */
  upTo?: number
  /** someone is waiting for the answer: do not sit out a rate limit */
  isUrgent?: boolean
  owner?: string
  lease?: Lease
  /** after each batch that was embedded */
  onBatch?: () => Promise<unknown>
}

/**
 * Embeds the pieces that are not saved, as far as time allows. Saves how far it got after every
 * batch, so it can be taken up again from there by whoever asks next.
 */
export const continueIndexing = async ({
  file,
  documents,
  question,
  budgetMs,
  upTo = Infinity,
  isUrgent = true,
  owner = randomUUID(),
  lease = prismaLease,
  onBatch,
}: Options): Promise<Outcome> => {
  const started = Date.now()
  const texts = toChunks(documents)
  const total = texts.length

  if (!(await lease.acquire(file.id, owner))) {
    return { done: file.chunksDone ?? 0, total, isComplete: false, isBusy: true }
  }

  const outcome = (saved: Set<number>, extra: Partial<Outcome> = {}): Outcome => ({
    done: saved.size,
    total,
    isComplete: saved.size >= total,
    isBusy: false,
    ...extra,
  })

  let saved = new Set<number>()
  try {
    // what earlier tries saved; one that is still a moment from showing up is only saved again
    saved = await listSavedAfterCatchUp(file.id, total)
    for (const place of Array.from(saved)) if (place >= total) saved.delete(place)

    const missing = new Set(Array.from({ length: total }, (_, i) => i).filter((i) => !saved.has(i)))
    const order = embeddingOrder(texts, missing, question)

    for (let at = 0; at < order.length; at += EMBEDDING_BATCH) {
      if (saved.size >= upTo) return await finish(saved, outcome(saved, { stoppedBy: 'pieces' }))
      if (Date.now() - started > budgetMs) return await finish(saved, outcome(saved, { stoppedBy: 'time' }))
      // someone else took over, or this took so long that the right ran out: stop, do not race them
      if (!(await lease.renew(file.id, owner, { done: saved.size, total }))) {
        return outcome(saved, { stoppedBy: 'lease' })
      }

      const places = order.slice(at, at + EMBEDDING_BATCH)
      const result = await saveBatch(file.id, places, places.map((place) => texts[place]!), isUrgent)
      for (const place of places) saved.add(place)
      if (result.isNew) await onBatch?.()
    }
    return await finish(saved, outcome(saved))
  } catch (error) {
    const message = String((error as Error)?.message ?? error)
    // keeps what was saved before the failure
    return await finish(
      saved,
      outcome(saved, { stoppedBy: 'error', error: message, isRateLimited: /\b429\b/.test(message) })
    )
  }

  /** Saves the last progress, shows the file as ready when it is, and lets go. */
  async function finish(done: Set<number>, result: Outcome) {
    try {
      if (await lease.renew(file.id, owner, { done: done.size, total })) {
        if (result.isComplete) {
          await db.file.updateMany({
            where: { id: file.id, processingStage: PARTLY_INDEXED },
            data: { processingStage: null },
          })
        }
      }
    } finally {
      await lease.release(file.id, owner).catch(() => {})
    }
    return result
  }
}

export { chunkId }

export type IndexState = { done: number; total: number; isComplete: boolean }

/**
 * How much of a file is saved in the search index, and whether that is all of it. The file's recorded
 * progress answers when it says everything is saved; otherwise the saved pieces are listed, because
 * pieces are no longer saved in order, so the last one being there says nothing about the others.
 */
export const indexState = async (file: IndexFile, total: number): Promise<IndexState> => {
  if (file.chunksTotal === total && (file.chunksDone ?? 0) >= total) {
    return { done: total, total, isComplete: true }
  }
  const saved = await listSaved(file.id)
  const done = Array.from(saved).filter((place) => place < total).length
  return { done, total, isComplete: done >= total }
}
