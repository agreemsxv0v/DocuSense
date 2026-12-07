// Gets the text Gemini needs to answer a question about a file

import { Document } from 'langchain/document'
import { PDFLoader } from 'langchain/document_loaders/fs/pdf'
import { RecursiveCharacterTextSplitter } from 'langchain/text_splitter'

import { extractText, getExtension } from './documents'
import { embed } from './gemini'
import { getIndex } from './pinecone'

const UPSERT_BATCH = 100
const TOP_K = 8

// Documents up to this size go to Gemini whole (about 60,000 tokens). Larger
// ones are searched, which needs them embedded first.
export const FULL_TEXT_LIMIT = 250_000

export const fitsInOneRequest = (documents: Document[]) =>
  documents.reduce((total, doc) => total + doc.pageContent.length, 0) <=
  FULL_TEXT_LIMIT

export const isAiConfigured = () =>
  Boolean(process.env.GEMINI_API_KEY && process.env.PINECONE_API_KEY)

/** One document per page for PDFs, one for the whole text otherwise. */
export const loadDocuments = async (blob: Blob, fileName: string) => {
  const extension = getExtension(fileName) ?? 'pdf'
  if (extension === 'pdf') return new PDFLoader(blob).load()

  return [new Document({ pageContent: await extractText(blob, extension) })]
}

export const indexDocuments = async (fileId: string, documents: Document[]) => {
  const chunks = await new RecursiveCharacterTextSplitter({
    chunkSize: 2000,
    chunkOverlap: 200,
  }).splitDocuments(documents)

  const texts = chunks
    .map((chunk) => {
      const page = chunk.metadata?.loc?.pageNumber
      return chunk.pageContent.trim()
        ? `${page ? `[Page ${page}]\n` : ''}${chunk.pageContent}`
        : ''
    })
    .filter(Boolean)

  if (!texts.length) throw new Error('No readable text found in this file')

  const vectors = await embed(texts, 'RETRIEVAL_DOCUMENT')
  const index = await getIndex()

  for (let i = 0; i < texts.length; i += UPSERT_BATCH) {
    await index.upsert({
      namespace: fileId,
      records: texts.slice(i, i + UPSERT_BATCH).map((text, j) => ({
        id: `${fileId}-${i + j}`,
        values: vectors[i + j]!,
        metadata: { text },
      })),
    })
  }

  return { texts, vectors }
}

const similarity = (a: number[], b: number[]) => {
  let dot = 0
  let normA = 0
  let normB = 0
  for (let i = 0; i < a.length; i++) {
    dot += a[i]! * b[i]!
    normA += a[i]! * a[i]!
    normB += b[i]! * b[i]!
  }
  return dot / (Math.sqrt(normA * normB) || 1)
}

const search = async (fileId: string, vector: number[]) => {
  const index = await getIndex()
  const { matches } = await index.query({
    namespace: fileId,
    vector,
    topK: TOP_K,
    includeMetadata: true,
  })
  return matches.map((match) => String(match.metadata?.text ?? ''))
}

/**
 * Passages relevant to the question, for large files. One that was never
 * indexed is indexed on its first question.
 */
const findPassages = async (
  file: { id: string; name: string; url: string },
  question: string,
  onStep: (step: 'searching' | 'preparing') => void = () => {}
) => {
  const [vector] = await embed([question], 'RETRIEVAL_QUERY')

  onStep('searching')
  const passages = await search(file.id, vector!)
  if (passages.length) return passages

  onStep('preparing')
  const response = await fetch(file.url)
  if (!response.ok) throw new Error(`Download failed (${response.status})`)
  const { texts, vectors } = await indexDocuments(
    file.id,
    await loadDocuments(await response.blob(), file.name)
  )

  // Pinecone needs a few seconds before new vectors are searchable,
  // so rank this first answer's passages here instead of waiting
  return texts
    .map((text, i) => ({ text, score: similarity(vector!, vectors[i]!) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, TOP_K)
    .map(({ text }) => text)
}

/** The whole document when it is small enough, otherwise the best passages. */
export const getContext = async (
  file: { id: string; name: string; url: string },
  question: string,
  onStep: (step: 'opening' | 'searching' | 'preparing') => void
) => {
  onStep('opening')
  const response = await fetch(file.url)
  if (!response.ok) throw new Error(`Download failed (${response.status})`)
  const documents = await loadDocuments(await response.blob(), file.name)

  if (!documents.some((doc) => doc.pageContent.trim())) {
    throw new Error('No readable text found in this file')
  }

  if (fitsInOneRequest(documents)) {
    const text = documents
      .map((doc) => {
        const page = doc.metadata?.loc?.pageNumber
        return `${page ? `[Page ${page}]\n` : ''}${doc.pageContent}`
      })
      .join('\n\n')
    return { isComplete: true, text }
  }

  const passages = await findPassages(file, question, onStep)
  return { isComplete: false, text: passages.join('\n\n---\n\n') }
}
