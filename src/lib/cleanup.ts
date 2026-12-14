import { UTApi } from 'uploadthing/server'

import { getIndex, namespaceOf } from './pinecone'

/** Removes a file's chunks from the search index. */
export const deleteChunks = async (fileId: string) => {
  if (!process.env.PINECONE_API_KEY) return

  const index = await getIndex()
  // files indexed before pieces followed the headings are under the plain id
  for (const namespace of [namespaceOf(fileId), fileId]) {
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
export const deleteStoredCopies = async (file: { id: string; key: string }) => {
  const [stored] = await Promise.all([
    new UTApi().deleteFiles(file.key),
    deleteChunks(file.id),
  ])

  if (!stored.success) throw new Error('Could not delete the stored file')
}
