// The pieces a file is cut into, and saving them in the search index under fixed names.

import type { Document } from 'langchain/document'

import { embed } from './gemini'
import { getIndex, namespaceOf } from './pinecone'
import { splitByStructure } from './structure'

export const toChunks = (documents: Document[]) => {
  const texts = splitByStructure(documents)
  if (!texts.length) throw new Error('No readable text found in this file')
  return texts
}

export const chunkId = (fileId: string, i: number) => `${fileId}-${i}`

/**
 * Saves some pieces, named by their place in the file, unless they are saved already. Pieces keep
 * their name whatever order they are saved in, so saving one twice only writes it again.
 */
export const saveBatch = async (fileId: string, places: number[], batch: string[], isUrgent = false) => {
  const index = await getIndex()
  const ids = places.map((place) => chunkId(fileId, place))
  const { records } = await index.fetch({ namespace: namespaceOf(fileId), ids })

  // saved by an earlier try; a piece that reads differently now is saved again
  if (ids.every((id, j) => records[id]?.metadata?.text === batch[j])) {
    return { vectors: ids.map((id) => records[id]!.values!), isNew: false }
  }

  const embedded = await embed(batch, 'RETRIEVAL_DOCUMENT', isUrgent)
  await index.upsert({
    namespace: namespaceOf(fileId),
    records: batch.map((text, j) => ({ id: ids[j]!, values: embedded[j]!, metadata: { text } })),
  })
  return { vectors: embedded, isNew: true }
}
