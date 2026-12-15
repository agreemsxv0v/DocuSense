import { db } from '@/db'
import { PARTLY_INDEXED } from './file-state'

// the server stops after 5 minutes, so a file with no progress for this long has stopped
export const STUCK_AFTER_MS = 10 * 60 * 1000

export const failStuckFiles = (userId: string) => {
  const stuck = {
    userId,
    uploadStatus: 'PROCESSING' as const,
    updatedAt: { lt: new Date(Date.now() - STUCK_AFTER_MS) },
  }

  return db.$transaction([
    // it was read fine, and chat finishes the indexing on the first question; until
    // then it is not known to be fully indexed, and is shown that way
    db.file.updateMany({
      where: { ...stuck, processingStage: 'INDEXING' },
      data: { uploadStatus: 'SUCCESS', processingStage: PARTLY_INDEXED },
    }),
    db.file.updateMany({
      where: stuck,
      data: {
        uploadStatus: 'FAILED',
        failureReason: 'Processing stopped. Delete it and upload it again.',
      },
    }),
  ])
}
