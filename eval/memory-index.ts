// A search index kept in memory, so the accuracy check never touches the real Pinecone data.

type Record = { id: string; values: number[]; metadata?: { text?: string } }

const store = new Map<string, Map<string, Record>>()

const cosine = (a: number[], b: number[]) => {
  let dot = 0, normA = 0, normB = 0
  for (let i = 0; i < a.length; i++) {
    dot += a[i]! * b[i]!
    normA += a[i]! * a[i]!
    normB += b[i]! * b[i]!
  }
  return dot / (Math.sqrt(normA * normB) || 1)
}

const space = (namespace: string) => {
  if (!store.has(namespace)) store.set(namespace, new Map())
  return store.get(namespace)!
}

const index = {
  fetch: async ({ namespace, ids }: { namespace: string; ids: string[] }) => ({
    records: Object.fromEntries(ids.filter((id) => space(namespace).has(id)).map((id) => [id, space(namespace).get(id)!])),
  }),
  upsert: async ({ namespace, records }: { namespace: string; records: Record[] }) => {
    for (const record of records) space(namespace).set(record.id, record)
  },
  query: async ({ namespace, vector, topK }: { namespace: string; vector: number[]; topK: number }) => ({
    matches: Array.from(space(namespace).values())
      .map((record) => ({ id: record.id, score: cosine(vector, record.values), metadata: record.metadata }))
      .sort((a, b) => b.score - a.score)
      .slice(0, topK),
  }),
  deleteAll: async ({ namespace }: { namespace: string }) => void store.delete(namespace),
}

export const memoryPinecone = {
  INDEX_NAME: 'memory',
  namespaceOf: (fileId: string) => fileId,
  getIndex: async () => index,
}
