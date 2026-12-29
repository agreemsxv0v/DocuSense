// Everything between "a question about some files" and "the answer streaming back".
// The chat route and the accuracy check (npm run eval) both use it, so the check
// tests the real thing.

import { GeminiError, streamChat, TIMEOUT_STATUS } from './gemini'
import { getContext, type Later } from './indexing'
import { BACKUP_MODEL, MODELS, type AnsweringModel, type ModelChoice } from './models'
import { SYSTEM_PROMPT } from './prompt'
import { isReformatRequest, needsCalculation, typoNote } from './question'
import { dropFalseTypoGuess, withoutFalseTypoGuess } from './typo-guess'
import { withFound, withModel, withPartial } from './retrieval'
import { closeOpenBlock, summarizeExports, verifyExports } from './export'
import { getExtension, readSheets } from './documents'
import { fillRows, hasRowsRequest, ROWS_INSTRUCTION } from './table-rows'
import { splitQuotes, verifyQuotes, withoutQuotesIfNotFound } from './quotes'
import { removeCitations } from './citations'
import type { ChatStep } from '@/types/chat'
import { openStored } from '@/lib/storage'

type StoredFile = { id: string; name: string; url: string; extractedText?: string | null }
type Message = { text: string; isUserMessage: boolean }

// without it "March 2025 to present" cannot be turned into a length of time
export const today = () =>
  new Date().toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    // the server's clock is in UTC, which is a day behind for part of the night in India
    timeZone: 'Asia/Kolkata',
  })

const CUT_OFF_NOTE =
  '**This reply was cut off before it finished, so part of it is missing. Please ask again.**'

// words that suggest a file is wanted
const WANTS_FILE = /\b(pdf|word|docx?|csv|file|download|export|excel|xlsx|spreadsheet|sheet|report)\b/i

// over its limit, overloaded, gone, or not answering
const UNAVAILABLE = [404, 429, 503, TIMEOUT_STATUS]

// who is asked, in turn, until one can answer
const TURNS: Record<ModelChoice, AnsweringModel[]> = {
  fast: ['fast', 'backup', 'smart'],
  smart: ['smart', 'fast', 'backup'],
}
// no id means the usual one
const MODEL_IDS: Record<AnsweringModel, string | undefined> = {
  fast: undefined,
  smart: MODELS.smart.id,
  backup: BACKUP_MODEL.id,
}

type Partial = { name: string; done: number; total: number }

/** What the user is told when the part of a large file that is ready has nothing for the question. */
export const notReadyAnswer = (partial: Partial[]) => {
  const list = partial.map((p) => `${p.done} of ${p.total} parts of "${p.name}"`).join(', ')
  return `This file is still being prepared for search (${list}), and nothing in the parts that are ready matches your question. I can't say whether the answer is in it yet, so I won't guess. It keeps preparing while this page is open: please ask again in a few minutes.`
}

const contentLabel = (context: { isComplete: boolean; partial: Partial[]; isTooLarge?: boolean }) => {
  if (context.partial.length) {
    const list = context.partial.map((p) => `${p.done} of ${p.total} parts of "${p.name}"`).join(', ')
    return `PARTIAL SEARCH (only ${list} are prepared for search; the passages below are the best from those and from a search of all of the words)`
  }
  if (context.isComplete) return 'FULL CONTENT'
  // asking for the whole document cannot help with a file that is never sent whole
  return context.isTooLarge ? 'LARGE FILE, ONLY SOME PARTS' : 'ONLY SOME PARTS'
}

// said after the message, so it is read with it
const REFORMAT_INSTRUCTION =
  '\n(This message only asks for another presentation of your previous answer, or for more of it. It is not a question about the document and none of its words is to be looked up. Keep every question, answer, fact and page reference of your previous answer exactly as it was, in the same order, and change only the layout asked for. If it adds something that was not there, such as the answers to questions you listed, add that from the document and leave what was written as it was.)'

const isSpreadsheet = (file: StoredFile) => /\.(csv|xlsx)$/i.test(file.name)

/** The rows of every spreadsheet among the files. */
const loadSpreadsheets = (files: StoredFile[]) =>
  Promise.all(
    files.filter(isSpreadsheet).map(async (file) => {
      const response = await openStored(file)
      if (!response.ok) throw new Error(`Download failed (${response.status})`)
      const extension = getExtension(file.name) as 'csv' | 'xlsx'
      return { name: file.name, sheets: await readSheets(await response.blob(), extension) }
    })
  )

export const askAboutFiles = async ({
  files,
  message,
  history = [],
  model = 'fast',
  onStep,
  onMethod,
  onAnswer,
  onLater,
  onIndexed,
}: {
  files: StoredFile[]
  message: string
  /** earlier messages of the conversation, oldest first */
  history?: Message[]
  model?: ModelChoice
  onStep?: (step: ChatStep) => void
  /**
   * "full", or "rag:8;found=..." when 8 passages were searched out, with the model.
   * Called again if another model has to take over.
   */
  onMethod?: (method: string) => void
  /** the whole answer, with its quotes marked as found or not found */
  onAnswer?: (text: string) => Promise<void>
  onLater?: Later
  /** a file's search index is complete, which may be news to whoever shows its state */
  onIndexed?: (fileId: string, total: number) => unknown
}) => {
  const context = await getContext(files, message, (step) => onStep?.(step), history, onLater, onIndexed)

  const method = withPartial(
    context.parts ? withFound(`rag:${context.parts}`, context.found) : 'full',
    context.partial
  )
  onStep?.('writing')

  // nothing found in what is ready: a guess would pass for an answer, so say what is wrong instead
  if (context.partial.length && !context.found.length) {
    const text = notReadyAnswer(context.partial)
    onMethod?.(method)
    await onAnswer?.(text)
    return new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new TextEncoder().encode(text))
        controller.close()
      },
    })
  }

  // a request for another layout of the last answer says nothing about the document
  const isReformat = isReformatRequest(message, history)
  // only when everything was read can a word be said to be missing from the document
  const note = context.isComplete && !isReformat ? typoNote(message, context.text) : ''
  const reformatNote = isReformat ? REFORMAT_INSTRUCTION : ''

  const hasSpreadsheet = files.some(isSpreadsheet)
  // spreadsheets and calculations are worked out by running code
  const canRunCode = hasSpreadsheet || needsCalculation(message)

  const lastQuestion = history.filter((msg) => msg.isUserMessage).at(-1)?.text ?? ''
  const rowsNote =
    hasSpreadsheet && WANTS_FILE.test(`${message} ${lastQuestion}`) ? ROWS_INSTRUCTION : ''

  const request: Parameters<typeof streamChat>[0] = {
    canRunCode,
    system: SYSTEM_PROMPT,
    turns: [
      ...history.map((msg) => ({
        role: msg.isUserMessage ? ('user' as const) : ('model' as const),
        // the quotes only matter beside the answer they belong to
        text: msg.isUserMessage ? msg.text : summarizeExports(splitQuotes(msg.text).text),
      })),
      {
        role: 'user',
        text: `TODAY IS ${today()}.\n\n${contentLabel(context)} OF ${files.map((f) => `"${f.name}"`).join(', ')}:\n\n${context.text}\n\nQUESTION: ${message}${note}${rowsNote}${reformatNote}`,
      },
    ],
    onComplete: async (answer, isCutOff) => {
      let checked = verifyExports(
        verifyQuotes(
          withoutQuotesIfNotFound(dropFalseTypoGuess(removeCitations(isCutOff ? closeOpenBlock(answer) : answer), message, context.text)),
          context.text
        ),
        context.text,
        message
      )
      if (hasRowsRequest(checked)) checked = fillRows(checked, await loadSpreadsheets(files))
      // saying so beats passing half an answer off as the whole one
      await onAnswer?.(isCutOff ? `${checked}\n\n${CUT_OFF_NOTE}` : checked)
    },
  }

  // each model has a free limit of its own, and an answer from another beats none
  let firstError: GeminiError | undefined
  for (const next of TURNS[model]) {
    onMethod?.(withModel(method, next, Boolean(firstError)))
    try {
      // a wrong "Assuming you meant ..." is taken out before it is shown, as it is from what is saved
      return withoutFalseTypoGuess(await streamChat({ ...request, model: MODEL_IDS[next] }), message, context.text)
    } catch (error) {
      if (!(error instanceof GeminiError && UNAVAILABLE.includes(error.status))) throw error
      console.error(`The ${next} model is unavailable`, error.status)
      firstError ??= error
    }
  }
  // none could: say what was wrong with the one that was asked for
  throw firstError
}
