// Everything between "a question about some files" and "the answer streaming back".
// The chat route and the accuracy check (npm run eval) both use it, so the check
// tests the real thing.

import { GeminiError, streamChat, TIMEOUT_STATUS } from './gemini'
import { getContext } from './indexing'
import { MODELS, type ModelChoice } from './models'
import { SYSTEM_PROMPT } from './prompt'
import { needsCalculation, typoNote } from './question'
import { withFound, withModel } from './retrieval'
import { closeOpenBlock, summarizeExports, verifyExports } from './export'
import { getExtension, readSheets } from './documents'
import { fillRows, hasRowsRequest, ROWS_INSTRUCTION } from './table-rows'
import { splitQuotes, verifyQuotes } from './quotes'
import { removeCitations } from './citations'
import type { ChatStep } from '@/types/chat'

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
const WANTS_FILE = /\b(pdf|csv|file|download|export|excel|xlsx|spreadsheet|sheet|report)\b/i

// over its limit, overloaded, gone, or not answering
const UNAVAILABLE = [404, 429, 503, TIMEOUT_STATUS]
// over its limit or overloaded: it may well answer a moment later
const BRIEF = [429, 503]
const SECOND_TRY_MS = 3_000

const isSpreadsheet = (file: StoredFile) => /\.(csv|xlsx)$/i.test(file.name)

/** The rows of every spreadsheet among the files. */
const loadSpreadsheets = (files: StoredFile[]) =>
  Promise.all(
    files.filter(isSpreadsheet).map(async (file) => {
      const response = await fetch(file.url)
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
}) => {
  const context = await getContext(files, message, (step) => onStep?.(step), history)

  const method = context.parts ? withFound(`rag:${context.parts}`, context.found) : 'full'
  onStep?.('writing')

  // only when everything was read can a word be said to be missing from the document
  const note = context.isComplete ? typoNote(message, context.text) : ''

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
        text: `TODAY IS ${today()}.\n\n${context.isComplete ? 'FULL CONTENT' : 'ONLY SOME PARTS'} OF ${files.map((f) => `"${f.name}"`).join(', ')}:\n\n${context.text}\n\nQUESTION: ${message}${note}${rowsNote}`,
      },
    ],
    onComplete: async (answer, isCutOff) => {
      let checked = verifyExports(
        verifyQuotes(removeCitations(isCutOff ? closeOpenBlock(answer) : answer), context.text),
        context.text,
        message
      )
      if (hasRowsRequest(checked)) checked = fillRows(checked, await loadSpreadsheets(files))
      // saying so beats passing half an answer off as the whole one
      await onAnswer?.(isCutOff ? `${checked}\n\n${CUT_OFF_NOTE}` : checked)
    },
  }

  const askFast = (isFallback: boolean) => {
    onMethod?.(withModel(method, 'fast', isFallback))
    return streamChat(request)
  }
  if (model !== 'smart') return askFast(false)

  const askSmart = () => {
    onMethod?.(withModel(method, 'smart'))
    return streamChat({ ...request, model: MODELS.smart.id })
  }

  try {
    return await askSmart()
  } catch (error) {
    // its free limit is small, and an answer from the other one beats none
    if (!(error instanceof GeminiError && UNAVAILABLE.includes(error.status))) throw error
    console.error('The smart model is unavailable, using the fast one', error.status)

    try {
      return await askFast(true)
    } catch (fastError) {
      if (!(fastError instanceof GeminiError && fastError.status === 429)) throw fastError
      // the fast one is used up, so what matters is the one that was asked for
      if (!BRIEF.includes(error.status)) throw error
      await new Promise((resolve) => setTimeout(resolve, SECOND_TRY_MS))
      return askSmart()
    }
  }
}
