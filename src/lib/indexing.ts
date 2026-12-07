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

const search = async (fileId: string, vector: number[], topK: number) => {
  const index = await getIndex()
  const { matches } = await index.query({
    namespace: fileId,
    vector,
    topK,
    includeMetadata: true,
  })
  return matches.map((match) => String(match.metadata?.text ?? ''))
}

type StoredFile = { id: string; name: string; url: string }
type OnStep = (step: 'opening' | 'searching' | 'preparing') => void

const downloadDocuments = async (file: StoredFile) => {
  const response = await fetch(file.url)
  if (!response.ok) throw new Error(`Download failed (${response.status})`)
  const documents = await loadDocuments(await response.blob(), file.name)

  if (!documents.some((doc) => doc.pageContent.trim())) {
    throw new Error(`No readable text found in ${file.name}`)
  }
  return documents
}

const wholeText = (documents: Document[]) =>
  documents
    .map((doc) => {
      const page = doc.metadata?.loc?.pageNumber
      return `${page ? `[Page ${page}]\n` : ''}${doc.pageContent}`
    })
    .join('\n\n')

/**
 * Passages relevant to the question, for large files. One that was never
 * indexed is indexed on its first question.
 */
const findPassages = async (
  file: StoredFile,
  documents: Document[],
  vector: number[],
  topK: number,
  onStep: OnStep
) => {
  onStep('searching')
  const passages = await search(file.id, vector, topK)
  if (passages.length) return passages

  onStep('preparing')
  const { texts, vectors } = await indexDocuments(file.id, documents)

  // Pinecone needs a few seconds before new vectors are searchable,
  // so rank this first answer's passages here instead of waiting
  return texts
    .map((text, i) => ({ text, score: similarity(vector, vectors[i]!) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, topK)
    .map(({ text }) => text)
}

/**
 * What Gemini needs to answer: the whole text of the files when it is small
 * enough, otherwise the best passages of each. With several files every part
 * is headed by its file name.
 */
export const getContext = async (
  files: StoredFile[],
  question: string,
  onStep: OnStep
) => {
  onStep('opening')
  const loaded = await Promise.all(
    files.map(async (file) => ({ file, documents: await downloadDocuments(file) }))
  )

  const heading = (file: StoredFile) =>
    files.length > 1 ? `=== FILE: ${file.name} ===\n` : ''

  if (fitsInOneRequest(loaded.flatMap(({ documents }) => documents))) {
    const text = loaded
      .map(({ file, documents }) => heading(file) + wholeText(documents))
      .join('\n\n')
    return { isComplete: true, text }
  }

  const [vector] = await embed([question], 'RETRIEVAL_QUERY')
  // each file gets a share, so comparing them stays possible
  const topK = Math.max(3, Math.ceil(TOP_K / files.length))

  const parts: string[] = []
  for (const { file, documents } of loaded) {
    const passages = await findPassages(file, documents, vector!, topK, onStep)
    parts.push(heading(file) + passages.join('\n\n---\n\n'))
  }
  return { isComplete: false, text: parts.join('\n\n') }
}
