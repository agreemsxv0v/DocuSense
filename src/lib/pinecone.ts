import { Pinecone } from '@pinecone-database/pinecone'
import { EMBEDDING_DIMENSIONS } from './gemini'

export const INDEX_NAME = 'docusense'

// raised when files are cut into pieces differently, so old pieces are never mixed in
export const CHUNKING = 4

/** Where a file's pieces are kept in the index. */
export const namespaceOf = (fileId: string) => `${fileId}_v${CHUNKING}`

let ready: Promise<ReturnType<Pinecone['index']>> | null = null

const createIfMissing = async () => {
  const pinecone = new Pinecone({ apiKey: process.env.PINECONE_API_KEY! })

  // does nothing when the index already exists
  await pinecone.createIndex({
    name: INDEX_NAME,
    dimension: EMBEDDING_DIMENSIONS,
    metric: 'cosine',
    spec: { serverless: { cloud: 'aws', region: 'us-east-1' } },
    suppressConflicts: true,
    waitUntilReady: true,
  })

  return pinecone.index(INDEX_NAME)
}

/** The search index, created on first use. */
export const getIndex = () => {
  ready ??= createIfMissing().catch((error) => {
    ready = null
    throw error
  })
  return ready
}
