// The right to prepare one file for search. Only the holder embeds pieces, so two requests (an
// upload, a question, the open page) never spend the embedding quota on the same pieces at once.
// Every change is one conditional UPDATE, so the database decides who wins: two requests that ask
// at the same moment cannot both be given it.

import { LEASE_MS } from '@/config/large-index'
import { db } from '@/db'

export type Progress = { done: number; total: number }

export type Lease = {
  /** True when it is now held by `owner`: it was free, had run out, or was already theirs. */
  acquire: (fileId: string, owner: string) => Promise<boolean>
  /** Keeps it, and saves progress. False when it is no longer theirs, so they must stop. */
  renew: (fileId: string, owner: string, progress?: Progress) => Promise<boolean>
  release: (fileId: string, owner: string) => Promise<void>
}

const until = () => new Date(Date.now() + LEASE_MS)

export const prismaLease: Lease = {
  acquire: async (fileId, owner) => {
    const { count } = await db.file.updateMany({
      where: {
        id: fileId,
        OR: [{ indexLeaseUntil: null }, { indexLeaseUntil: { lt: new Date() } }, { indexLeaseOwner: owner }],
      },
      data: { indexLeaseOwner: owner, indexLeaseUntil: until() },
    })
    return count === 1
  },

  renew: async (fileId, owner, progress) => {
    const { count } = await db.file.updateMany({
      // an owner who lost it to someone else, after it ran out, is not found here
      where: { id: fileId, indexLeaseOwner: owner },
      data: {
        indexLeaseUntil: until(),
        ...(progress ? { chunksDone: progress.done, chunksTotal: progress.total } : {}),
      },
    })
    return count === 1
  },

  release: async (fileId, owner) => {
    await db.file.updateMany({
      where: { id: fileId, indexLeaseOwner: owner },
      data: { indexLeaseOwner: null, indexLeaseUntil: null },
    })
  },
}
