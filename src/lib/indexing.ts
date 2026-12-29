// Gets the text Gemini needs to answer a question about a file

import { Document } from 'langchain/document'

import { docxHeadings, extractText, getExtension, isImageExtension } from './documents'
import { searchQuestion, type Turn } from './follow-up'
import { embed, EMBEDDING_BATCH } from './gemini'
import { combineWithFallback, KEYWORD_EXTRA } from './hybrid'
import { documentsFromExtractedText, documentsFromPicture } from './ocr'
import { readPdf } from './pdf-read'
import { getIndex, namespaceOf } from './pinecone'
import { hasLikelyTypo, needsWholeDocument, searchWords } from './question'
import type { FoundPassage } from './retrieval'
import { AFTER_ANSWER_BUDGET_MS } from '@/config/large-index'
import { continueIndexing, indexState, type IndexFile } from './large-index'
import { chunkId, saveBatch, toChunks } from './save-chunks'
import { openStored } from '@/lib/storage'

const TOP_K = 8

const SCAN_NOTE =
  'NOTE: this file was read from scanned images, so a word or number may be misread.'
const PICTURE_NOTE =
  'NOTE: this file is a picture. Its text was read from the image, and what it shows beyond the text is described under [What the picture shows]. A word or number may be misread.'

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
  // a picture has no text inside: it is read once on upload instead (see processUpload)
  if (isImageExtension(extension)) return []
  if (extension === 'pdf') return readPdf(blob)

  // plain text loses which paragraphs of a Word file were headings, so that is noted
  const headings = extension === 'docx' ? await docxHeadings(blob) : []
  return [
    new Document({
      pageContent: await extractText(blob, extension),
      metadata: headings.length ? { headings } : {},
    }),
  ]
}

/**
 * Embeds a file in small batches and saves each one at once, so after a
 * failure (usually the per-minute limit) the next try carries on from there.
 */
export const indexDocuments = async (
  fileId: string,
  documents: Document[],
  isUrgent = false,
  onBatch?: () => Promise<unknown>,
  /** only the first pieces, which makes a large file usable sooner */
  limit = Infinity
) => {
  const texts = toChunks(documents)
  const vectors: number[][] = []
  const stop = Math.min(texts.length, limit)

  for (let i = 0; i < stop; i += EMBEDDING_BATCH) {
    const batch = texts.slice(i, Math.min(i + EMBEDDING_BATCH, stop))
    const places = batch.map((_, j) => i + j)
    const saved = await saveBatch(fileId, places, batch, isUrgent)
    vectors.push(...saved.vectors)
    if (saved.isNew) await onBatch?.()
  }

  return { texts, vectors }
}

/** Batches are saved in order, so the last chunk means all of them are there. */
const isFullyIndexed = async (fileId: string, documents: Document[]) => {
  const texts = toChunks(documents)
  const lastId = chunkId(fileId, texts.length - 1)
  const index = await getIndex()
  const { records } = await index.fetch({ namespace: namespaceOf(fileId), ids: [lastId] })
  return records[lastId]?.metadata?.text === texts.at(-1)
}

// so that two questions in a row do not index the same file twice over
const beingIndexed = new Set<string>()

const indexInBackground = async (fileId: string, documents: Document[]) => {
  if (beingIndexed.has(fileId)) return
  beingIndexed.add(fileId)
  try {
    await indexDocuments(fileId, documents)
  } catch (error) {
    // what was saved is kept, and the next question carries on from there
    console.error('Background indexing failed for', fileId, error)
  } finally {
    beingIndexed.delete(fileId)
  }
}

/** Work to do once the answer has been sent. */
export type Later = (fileId: string, work: () => Promise<void>) => void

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
    namespace: namespaceOf(fileId),
    vector,
    topK,
    includeMetadata: true,
  })
  return matches.map((match) => String(match.metadata?.text ?? ''))
}

type StoredFile = IndexFile & { name: string; url: string; extractedText?: string | null }

const isPicture = (file: { name: string }) => isImageExtension(getExtension(file.name))
type OnStep = (step: 'opening' | 'searching' | 'preparing') => void

export const downloadDocuments = async (file: StoredFile) => {
  // a scanned file was read once on upload, so there is nothing to download
  if (file.extractedText) {
    return isPicture(file) ? documentsFromPicture(file.extractedText) : documentsFromExtractedText(file.extractedText)
  }

  const response = await openStored(file)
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
  isUrgent: boolean,
  onIndexed?: (fileId: string) => unknown
) => {
  onStep('searching')
  if (await isFullyIndexed(file.id, documents)) {
    // a file that was shown as partly indexed is known to be complete now
    await onIndexed?.(file.id)
    const passages = await search(file.id, vector, topK)
    if (passages.length) return passages
  }

  onStep('preparing')
  // only the pieces that are not saved yet are embedded; a failure here throws, so a
  // partly indexed file is never searched and never reported as complete
  const { texts, vectors } = await indexDocuments(file.id, documents, isUrgent)
  await onIndexed?.(file.id)

  // Pinecone needs a few seconds before new vectors are searchable,
  // so rank this first answer's passages here instead of waiting
  return texts
    .map((text, i) => ({ text, score: similarity(vector, vectors[i]!) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, topK)
    .map(({ text }) => text)
}

// how many passages a search of an incompletely prepared file may use: the usual passages by meaning
// and by words, with the words carrying what the pieces not yet prepared cannot
const PARTIAL_PASSAGES = TOP_K + KEYWORD_EXTRA

/** A file that is only partly prepared for search, as far as a question was concerned. */
export type PartialSearch = { name: string; done: number; total: number }

/**
 * Passages for a file too big to send whole. When all of it is saved they are the closest in meaning.
 * When it is not, only the saved pieces can be searched by meaning, so those are what is returned, and
 * the rest of the file is searched by its words by the caller. A file that is not complete is never
 * searched as though it were, and what is left of it is prepared once the answer has been sent.
 */
const findInLargeFile = async (
  file: StoredFile,
  documents: Document[],
  query: string,
  vector: number[] | undefined,
  topK: number,
  onStep: OnStep,
  onIndexed?: (fileId: string, total: number) => unknown,
  onLater?: Later
) => {
  onStep('searching')
  const total = toChunks(documents).length
  const state = await indexState(file, total)

  if (state.isComplete) {
    if (!vector) throw new Error('The question could not be embedded')
    await onIndexed?.(file.id, total)
    return { passages: await search(file.id, vector, topK), partial: null }
  }

  // the pieces that match this question go first, so the next one is better served
  onLater?.(file.id, async () => {
    await continueIndexing({ file, documents, question: query, budgetMs: AFTER_ANSWER_BUDGET_MS })
  })

  const passages = state.done > 0 && vector ? await search(file.id, vector, topK).catch(() => []) : []
  return { passages, partial: { name: file.name, done: state.done, total } as PartialSearch }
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
  history: Turn[] = [],
  onLater?: Later,
  /** called when a file's index is known to be complete */
  onIndexed?: (fileId: string, total: number) => unknown
) => {
  onStep('opening')
  const loaded = await Promise.all(
    files.map(async (file) => ({ file, documents: await downloadDocuments(file) }))
  )

  const heading = (file: StoredFile) =>
    (files.length > 1 ? `=== FILE: ${file.name} ===\n` : '') +
    (file.extractedText ? `${isPicture(file) ? PICTURE_NOTE : SCAN_NOTE}\n` : '')

  const everything = () => ({
    isComplete: true,
    parts: 0,
    found: [] as FoundPassage[],
    partial: [] as PartialSearch[],
    text: loaded
      .map(({ file, documents }) => heading(file) + wholeText(documents))
      .join('\n\n'),
  })

  const bestParts = async (isUrgent: boolean, query = question, original = query) => {
    // a question can still be answered from the words when the embedding limit is reached, but
    // only for a file that is not fully prepared, which is searched by its words as well anyway
    let vector: number[] | undefined
    let vectorError: unknown
    try {
      vector = (await embed([query], 'RETRIEVAL_QUERY'))[0]
    } catch (error) {
      vectorError = error
    }
    const needVector = () => {
      if (!vector) throw vectorError
      return vector
    }
    // each file gets a share, so comparing them stays possible
    const topK = Math.max(3, Math.ceil(TOP_K / files.length))

    const sections: string[] = []
    const found: FoundPassage[] = []
    const partial: PartialSearch[] = []
    // counts only, for one line in the log about each file searched this way
    const searches: Record<string, unknown>[] = []
    for (const { file, documents } of loaded) {
      let byMeaning: string[]
      let incomplete: PartialSearch | null = null
      if (fitsInOneRequest(documents)) {
        byMeaning = await findPassages(file, documents, needVector(), topK, onStep, isUrgent, (id) => onIndexed?.(id, 0))
      } else {
        const result = await findInLargeFile(file, documents, query, vector, topK, onStep, onIndexed, onLater)
        byMeaning = result.passages
        incomplete = result.partial
      }
      if (incomplete) partial.push(incomplete)

      // and by the words themselves, which finds codes and names meaning misses
      const whole = wholeText(documents)
      const matches = combineWithFallback(
        searchWords(query, whole),
        searchWords(original, whole),
        toChunks(documents),
        byMeaning,
        files.length > 1 ? file.name : undefined,
        incomplete
          ? { keywordLimit: PARTIAL_PASSAGES, extra: Math.max(KEYWORD_EXTRA, PARTIAL_PASSAGES - byMeaning.length) }
          : undefined
      )
      if (!fitsInOneRequest(documents)) {
        searches.push({
          done: incomplete?.done ?? null,
          total: incomplete?.total ?? null,
          rewrittenHits: matches.primaryHits,
          fallbackRan: matches.fallback.ran,
          fallbackHits: matches.fallback.hits,
        })
      }
      found.push(...matches.found)
      sections.push(heading(file) + matches.passages.join('\n\n---\n\n'))
    }
    // no words of the file or of the question, only how the search went
    if (searches.length) {
      console.info(JSON.stringify({ event: 'large-file-search', files: searches, notReady: partial.length > 0 && !found.length }))
    }
    return { isComplete: false, parts: found.length, found, partial, text: sections.join('\n\n') }
  }

  const allDocuments = loaded.flatMap(({ documents }) => documents)
  // too big to read whole, so even a follow-up has to be searched for
  if (!fitsInOneRequest(allDocuments)) {
    return { ...(await bestParts(false, await searchQuestion(question, history), question)), isTooLarge: true }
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
      if (!ready.every(Boolean)) {
        // such as a file uploaded before pieces followed the headings
        loaded.forEach(({ file, documents }, i) => {
          if (!ready[i]) onLater?.(file.id, () => indexInBackground(file.id, documents))
        })
        return everything()
      }
    }
    return await bestParts(true)
  } catch (error) {
    console.error('Search failed, sending the whole text instead', error)
    return everything()
  }
}
