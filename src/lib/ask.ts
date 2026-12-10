// Everything between "a question about some files" and "the answer streaming back".
// The chat route and the accuracy check (npm run eval) both use it, so the check
// tests the real thing.

import { streamChat } from './gemini'
import { getContext } from './indexing'
import { SYSTEM_PROMPT } from './prompt'
import { needsCalculation, typoNote } from './question'
import { withFound } from './retrieval'
import { closeOpenBlock, summarizeExports, verifyExports } from './export'
import { getExtension, readSheets } from './documents'
import { fillRows, hasRowsRequest, ROWS_INSTRUCTION } from './table-rows'
import { splitQuotes, verifyQuotes } from './quotes'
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
  onStep,
  onMethod,
  onAnswer,
}: {
  files: StoredFile[]
  message: string
  /** earlier messages of the conversation, oldest first */
  history?: Message[]
  onStep?: (step: ChatStep) => void
  /** "full", or "rag:8;found=..." when 8 passages were searched out */
  onMethod?: (method: string) => void
  /** the whole answer, with its quotes marked as found or not found */
  onAnswer?: (text: string) => Promise<void>
}) => {
  const context = await getContext(files, message, (step) => onStep?.(step), history)

  onMethod?.(context.parts ? withFound(`rag:${context.parts}`, context.found) : 'full')
  onStep?.('writing')

  // only when everything was read can a word be said to be missing from the document
  const note = context.isComplete ? typoNote(message, context.text) : ''

  const hasSpreadsheet = files.some(isSpreadsheet)
  // spreadsheets and calculations are worked out by running code
  const canRunCode = hasSpreadsheet || needsCalculation(message)

  const lastQuestion = history.filter((msg) => msg.isUserMessage).at(-1)?.text ?? ''
  const rowsNote =
    hasSpreadsheet && WANTS_FILE.test(`${message} ${lastQuestion}`) ? ROWS_INSTRUCTION : ''

  return streamChat({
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
        verifyQuotes(isCutOff ? closeOpenBlock(answer) : answer, context.text),
        context.text,
        message
      )
      if (hasRowsRequest(checked)) checked = fillRows(checked, await loadSpreadsheets(files))
      // saying so beats passing half an answer off as the whole one
      await onAnswer?.(isCutOff ? `${checked}\n\n${CUT_OFF_NOTE}` : checked)
    },
  })
}
