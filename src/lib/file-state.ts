// What state a file is in, from the two fields it already has. No new column is needed:
// `processingStage` is only used while a file is PROCESSING, so on a SUCCESS file it is free
// to say that its index may not be complete.

/** On a SUCCESS file: it can be used, but its search index is not known to be complete. */
export const PARTLY_INDEXED = 'PARTIAL'

export type FileState = 'processing' | 'partial' | 'ready' | 'failed'

export const fileState = (file: { uploadStatus: string; processingStage?: string | null }): FileState => {
  if (file.uploadStatus === 'FAILED') return 'failed'
  if (file.uploadStatus === 'SUCCESS') return file.processingStage === PARTLY_INDEXED ? 'partial' : 'ready'
  return 'processing'
}

export const PARTIAL_NOTICE =
  'This file is still being prepared for search. You can ask now: answers use the parts that are ready and say so. If it stops, open the file again and it carries on from where it left off.'
