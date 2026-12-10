// Gets the text Gemini needs to answer a question about a file

import { Document } from 'langchain/document'
import { PDFLoader } from 'langchain/document_loaders/fs/pdf'
import { RecursiveCharacterTextSplitter } from 'langchain/text_splitter'

import { extractText, getExtension } from './documents'
import { searchQuestion, type Turn } from './follow-up'
import { embed, EMBEDDING_BATCH } from './gemini'
import { combine } from './hybrid'
import { documentsFromExtractedText } from './ocr'
import { getIndex } from './pinecone'
import { hasLikelyTypo, needsWholeDocument } from './question'
import type { FoundPassage } from './retrieval'

const TOP_K = 8

const SCAN_NOTE =
  'NOTE: this file was read from scanned images, so a word or number may be misread.'

// Documents up to this size go to Gemini whole (roughly 200,000 tokens), which
// covers every free plan file. Larger ones are searched, which needs them
// embedded first, and the free tier embeds slowly.
export const FULL_TEXT_LIMIT = 600_000

// A question about one detail is searched even when everything would fit, once
// the text is long enough for that to leave something out. Indexing it while
// the user waits is only possible within about a minute of the free limit.
export const SEARCH_FROM = 20_000
export const INDEX_WHILE_WAITING = 80_000

const textLength = (documents: Document[]) =>
  documents.reduce((total, doc) => total + doc.pageContent.length, 0)

export const fitsInOneRequest = (documents: Document[]) =>
  textLength(documents) <= FULL_TEXT_LIMIT

/**
 * What to do with a file once it is read:
 * - required: too big to send whole, so it must be indexed before it can be used
 * - background: it fits, but searching gives better answers than sending all of
 *   it, so it is indexed after it is ready (until then the whole text is used)
 * - none: it is always sent whole
 */
export type IndexingPlan = 'required' | 'background' | 'none'

export const indexingPlan = (documents: Document[], fileName: string): IndexingPlan => {
  if (!isAiConfigured()) return 'none'
  if (!fitsInOneRequest(documents)) return 'required'
  // finding a particular row by meaning works badly, so spreadsheets stay whole
  if (/\.(csv|xlsx)$/i.test(fileName)) return 'none'
  return textLength(documents) >= SEARCH_FROM ? 'background' : 'none'
}

export const isAiConfigured = () =>
  Boolean(process.env.GEMINI_API_KEY && process.env.PINECONE_API_KEY)

/** One document per page for PDFs, one for the whole text otherwise. */
export const loadDocuments = async (blob: Blob, fileName: string) => {
  const extension = getExtension(fileName) ?? 'pdf'
  if (extension === 'pdf') return new PDFLoader(blob).load()

  return [new Document({ pageContent: await extractText(blob, extension) })]
}

const toChunks = async (documents: Document[]) => {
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
  return texts
}

const chunkId = (fileId: string, i: number) => `${fileId}-${i}`

/**
 * Embeds a file in small batches and saves each one at once, so after a
 * failure (usually the per-minute limit) the next try carries on from there.
 */
export const indexDocuments = async (
  fileId: string,
  documents: Document[],
  isUrgent = false,
  onBatch?: () => Promise<unknown>
) => {
  const texts = await toChunks(documents)
  const index = await getIndex()
  const vectors: number[][] = []

  for (let i = 0; i < texts.length; i += EMBEDDING_BATCH) {
    const batch = texts.slice(i, i + EMBEDDING_BATCH)
    const ids = batch.map((_, j) => chunkId(fileId, i + j))
    const { records } = await index.fetch({ namespace: fileId, ids })

    // saved by an earlier try
    if (ids.every((id) => records[id])) {
      vectors.push(...ids.map((id) => records[id]!.values!))
      continue
    }

    const embedded = await embed(batch, 'RETRIEVAL_DOCUMENT', isUrgent)
    await index.upsert({
      namespace: fileId,
      records: batch.map((text, j) => ({
        id: ids[j]!,
        values: embedded[j]!,
        metadata: { text },
      })),
    })
    vectors.push(...embedded)
    await onBatch?.()
  }

  return { texts, vectors }
}

/** Batches are saved in order, so the last chunk means all of them are there. */
const isFullyIndexed = async (fileId: string, documents: Document[]) => {
  const lastId = chunkId(fileId, (await toChunks(documents)).length - 1)
  const index = await getIndex()
  const { records } = await index.fetch({ namespace: fileId, ids: [lastId] })
  return Boolean(records[lastId])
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

type StoredFile = { id: string; name: string; url: string; extractedText?: string | null }
type OnStep = (step: 'opening' | 'searching' | 'preparing') => void

export const downloadDocuments = async (file: StoredFile) => {
  // a scanned file was read once on upload, so there is nothing to download
  if (file.extractedText) return documentsFromExtractedText(file.extractedText)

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
 * Passages closest in meaning to the question, for large files. One that is not
 * fully indexed is finished on its next question.
 */
const findPassages = async (
  file: StoredFile,
  documents: Document[],
  vector: number[],
  topK: number,
  onStep: OnStep,
  isUrgent: boolean
) => {
  onStep('searching')
  if (await isFullyIndexed(file.id, documents)) {
    const passages = await search(file.id, vector, topK)
    if (passages.length) return passages
  }

  onStep('preparing')
  const { texts, vectors } = await indexDocuments(file.id, documents, isUrgent)

  // Pinecone needs a few seconds before new vectors are searchable,
  // so rank this first answer's passages here instead of waiting
  return texts
    .map((text, i) => ({ text, score: similarity(vector, vectors[i]!) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, topK)
    .map(({ text }) => text)
}

/**
 * What Gemini needs to answer: the whole text of the files, or the parts of
 * each that match the question (RAG). With several files every part is headed
 * by its file name. `parts` is how many passages were used, 0 for everything,
 * and `found` says where each was and how it was found.
 */
export const getContext = async (
  files: StoredFile[],
  question: string,
  onStep: OnStep,
  /** earlier messages, which say what a follow-up question is about */
  history: Turn[] = []
) => {
  onStep('opening')
  const loaded = await Promise.all(
    files.map(async (file) => ({ file, documents: await downloadDocuments(file) }))
  )

  const heading = (file: StoredFile) =>
    (files.length > 1 ? `=== FILE: ${file.name} ===\n` : '') +
    (file.extractedText ? `${SCAN_NOTE}\n` : '')

  const everything = () => ({
    isComplete: true,
    parts: 0,
    found: [] as FoundPassage[],
    text: loaded
      .map(({ file, documents }) => heading(file) + wholeText(documents))
      .join('\n\n'),
  })

  const bestParts = async (isUrgent: boolean, query = question) => {
    const [vector] = await embed([query], 'RETRIEVAL_QUERY')
    // each file gets a share, so comparing them stays possible
    const topK = Math.max(3, Math.ceil(TOP_K / files.length))

    const sections: string[] = []
    const found: FoundPassage[] = []
    for (const { file, documents } of loaded) {
      const byMeaning = await findPassages(file, documents, vector!, topK, onStep, isUrgent)
      // and by the words themselves, which finds codes and names meaning misses
      const matches = combine(
        query,
        await toChunks(documents),
        byMeaning,
        files.length > 1 ? file.name : undefined
      )
      found.push(...matches.found)
      sections.push(heading(file) + matches.passages.join('\n\n---\n\n'))
    }
    return { isComplete: false, parts: found.length, found, text: sections.join('\n\n') }
  }

  const allDocuments = loaded.flatMap(({ documents }) => documents)
  // too big to read whole, so even a follow-up has to be searched for
  if (!fitsInOneRequest(allDocuments)) {
    return bestParts(false, await searchQuestion(question, history))
  }

  const length = textLength(allDocuments)
  // finding a particular row by meaning works badly, so spreadsheets stay whole
  const hasSpreadsheet = files.some((file) => /\.(csv|xlsx)$/i.test(file.name))

  if (
    length < SEARCH_FROM ||
    hasSpreadsheet ||
    needsWholeDocument(question) ||
    hasLikelyTypo(question, wholeText(allDocuments))
  ) {
    return everything()
  }

  // everything fits anyway, so any trouble with searching falls back to that
  try {
    if (length > INDEX_WHILE_WAITING) {
      const ready = await Promise.all(
        loaded.map(({ file, documents }) => isFullyIndexed(file.id, documents))
      )
      if (!ready.every(Boolean)) return everything()
    }
    return await bestParts(true)
  } catch (error) {
    console.error('Search failed, sending the whole text instead', error)
    return everything()
  }
}
