import { CHUNKING, getIndex, namespaceOf } from './pinecone'
import { deleteStoredFile } from './storage'

/** Removes a file's chunks from the search index. */
export const deleteChunks = async (fileId: string) => {
  if (!process.env.PINECONE_API_KEY) return

  const index = await getIndex()
  // pieces cut in earlier ways are under their own names, the first under the plain id
  const earlier = Array.from({ length: CHUNKING - 2 }, (_, i) => `${fileId}_v${i + 2}`)
  for (const namespace of [namespaceOf(fileId), ...earlier, fileId]) {
    await index.deleteAll({ namespace }).catch((error) => {
      // the index answers "not found" for a file it never held
      if (error?.name !== 'PineconeNotFoundError') throw error
    })
  }
}

/**
 * Removes a file from storage and from the search index. Throws if either
 * fails, so the file stays listed and can be deleted again.
 */
export const deleteStoredCopies = async (file: { id: string; key: string; url: string }) => {
  // wherever the file was kept, UploadThing or R2
  await Promise.all([deleteStoredFile(file), deleteChunks(file.id)])
}
