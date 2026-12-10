// Everything between "a question about some files" and "the answer streaming back".
// The chat route and the accuracy check (npm run eval) both use it, so the check
// tests the real thing.

import { streamChat } from './gemini'
import { getContext } from './indexing'
import { SYSTEM_PROMPT } from './prompt'
import { needsCalculation, typoNote } from './question'
import { summarizeExports, verifyExports } from './export'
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
  /** "full", or "rag:8" when 8 passages were searched out */
  onMethod?: (method: string) => void
  /** the whole answer, with its quotes marked as found or not found */
  onAnswer?: (text: string) => Promise<void>
}) => {
  const context = await getContext(files, message, (step) => onStep?.(step), history)

  onMethod?.(context.parts ? `rag:${context.parts}` : 'full')
  onStep?.('writing')

  // only when everything was read can a word be said to be missing from the document
  const note = context.isComplete ? typoNote(message, context.text) : ''

  // spreadsheets and calculations are worked out by running code
  const canRunCode =
    files.some((file) => /\.(csv|xlsx)$/i.test(file.name)) || needsCalculation(message)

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
        text: `TODAY IS ${today()}.\n\n${context.isComplete ? 'FULL CONTENT' : 'ONLY SOME PARTS'} OF ${files.map((f) => `"${f.name}"`).join(', ')}:\n\n${context.text}\n\nQUESTION: ${message}${note}`,
      },
    ],
    onComplete: async (answer) => {
      await onAnswer?.(verifyExports(verifyQuotes(answer, context.text), context.text, message))
    },
  })
}
