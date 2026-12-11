// Minimal client for the Gemini REST API

import { MODELS } from './models'
import { RESTART } from './restart'
import { recordUsage } from './usage'

const API = 'https://generativelanguage.googleapis.com/v1beta/models'

const CHAT_MODEL = process.env.GEMINI_CHAT_MODEL || MODELS.fast.id
// reads the pages of scanned PDFs; the small model does it well, a larger one costs minutes
export const OCR_MODEL = process.env.GEMINI_OCR_MODEL || 'gemini-flash-lite-latest'
const EMBEDDING_MODEL = process.env.GEMINI_EMBEDDING_MODEL || 'gemini-embedding-001'

export const EMBEDDING_DIMENSIONS = 768

// about 12,000 tokens of full chunks, well inside the free 30,000 a minute
export const EMBEDDING_BATCH = 20
// Someone is watching a question, so don't keep them long. Preparing a large
// file has to sit out the free tier's per-minute limit.
type Retry = { times: number; delayMs: number; maxDelayMs: number }
const QUICK: Retry = { times: 1, delayMs: 3_000, maxDelayMs: 30_000 }
const PATIENT: Retry = { times: 4, delayMs: 20_000, maxDelayMs: 60_000 }

// 504 is used for "no answer in time", whatever the cause
export const TIMEOUT_STATUS = 504
// how long to wait for Gemini to start answering, and between two pieces of an answer
export const ANSWER_WAIT_MS = 60_000
// how often an answer that breaks off is asked for again, and the breath before it,
// which is longer the second time as a busy spell takes a moment to pass
export const RESTARTS = 2
export const RESTART_DELAY_MS = 1_000

export class GeminiError extends Error {
  constructor(public status: number, message: string) {
    super(message)
  }
}

const request = async (path: string, body: unknown, retry: Retry, waitMs?: number) => {
  for (let attempt = 0; ; attempt++) {
    // gives up on a call that never answers; cleared once the answer starts, so a long one is not cut
    const controller = new AbortController()
    const timer = waitMs ? setTimeout(() => controller.abort(), waitMs) : undefined
    let response: Response
    try {
      response = await fetch(`${API}/${path}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': process.env.GEMINI_API_KEY!,
        },
        body: JSON.stringify(body),
        cache: 'no-store',
        signal: controller.signal,
      })
    } catch (error) {
      if (controller.signal.aborted) throw new GeminiError(TIMEOUT_STATUS, 'Gemini did not answer in time')
      throw error
    } finally {
      clearTimeout(timer)
    }

    // answers count towards the limit that /usage shows; embeddings have their own
    const [model, action] = path.split(':') as [string, string]
    const isCounted = /generatecontent/i.test(action)

    if (response.ok) {
      if (isCounted) await recordUsage(model)
      return response
    }

    // the free tier limits use per minute, so wait and try again
    const retryable = response.status === 429 || response.status === 503
    const details = await response.text()
    if (isCounted && response.status === 429 && /PerDay/i.test(details)) {
      await recordUsage(model, { dailyLimit: Number(details.match(/"quotaValue":\s*"(\d+)"/)?.[1]) || null })
    }
    // a limit error says how long to wait: "retryDelay": "17s"
    const asked = Number(details.match(/"retryDelay":\s*"(\d+)/)?.[1] ?? 0) * 1000
    const delay = Math.max(retry.delayMs, asked && asked + 1_000)

    if (!retryable || attempt >= retry.times || delay > retry.maxDelayMs) {
      throw new GeminiError(response.status, details)
    }
    await new Promise((resolve) => setTimeout(resolve, delay))
  }
}

export const embed = async (
  texts: string[],
  taskType: 'RETRIEVAL_DOCUMENT' | 'RETRIEVAL_QUERY',
  // for a document someone is waiting on: fail soon instead of sitting it out
  isUrgent = false
) => {
  const vectors: number[][] = []

  for (let i = 0; i < texts.length; i += EMBEDDING_BATCH) {
    const response = await request(
      `${EMBEDDING_MODEL}:batchEmbedContents`,
      {
        requests: texts.slice(i, i + EMBEDDING_BATCH).map((text) => ({
          model: `models/${EMBEDDING_MODEL}`,
          content: { parts: [{ text }] },
          taskType,
          outputDimensionality: EMBEDDING_DIMENSIONS,
        })),
      },
      isUrgent || taskType === 'RETRIEVAL_QUERY' ? QUICK : PATIENT
    )
    const { embeddings } = await response.json()
    vectors.push(...embeddings.map((e: { values: number[] }) => e.values))
  }

  return vectors
}

/** One answer, not streamed, for work such as reading a scanned file. */
export const generateText = async (
  model: string,
  body: unknown,
  // for something nice to have, which is not worth waiting out a limit for
  isOptional = false
) => {
  const response = await request(
    `${model}:generateContent`,
    body,
    isOptional ? QUICK : PATIENT,
    isOptional ? ANSWER_WAIT_MS : undefined
  )
  const data = await response.json()
  const parts: { text?: string }[] = data.candidates?.[0]?.content?.parts ?? []
  return parts.map((part) => part.text ?? '').join('')
}

export type ChatTurn = { role: 'user' | 'model'; text: string }

/**
 * Streams the reply as plain text and calls onComplete with the whole answer.
 * An overloaded model can break off halfway; it is then asked again, and RESTART
 * in the stream says to drop what came before.
 * With canRunCode, Gemini may write and run code, so totals and counts are
 * calculated instead of guessed: the small model adds long columns wrongly.
 */
export const streamChat = async ({
  system,
  turns,
  onComplete,
  canRunCode = false,
  model = CHAT_MODEL,
}: {
  system: string
  turns: ChatTurn[]
  /** isCutOff: the model stopped before it had finished, so some is missing */
  onComplete: (answer: string, isCutOff: boolean) => Promise<void>
  canRunCode?: boolean
  model?: string
}) => {
  const open = async () => {
    const response = await request(
      `${model}:streamGenerateContent?alt=sse`,
      {
        systemInstruction: { parts: [{ text: system }] },
        contents: turns.map(({ role, text }) => ({ role, parts: [{ text }] })),
        generationConfig: { temperature: 0 },
        ...(canRunCode && { tools: [{ codeExecution: {} }] }),
      },
      QUICK,
      ANSWER_WAIT_MS
    )
    return response.body!.getReader()
  }

  let reader = await open()
  let restarts = 0
  const decoder = new TextDecoder()
  const encoder = new TextEncoder()
  let buffer = ''
  let answer = ''
  let isCancelled = false
  // a reply that is whole says so at the end
  let finishReason: string | undefined

  return new ReadableStream<Uint8Array>({
    // nobody wants the rest, for example after Stop: hang up on Gemini
    cancel() {
      isCancelled = true
      return reader.cancel()
    },
    async pull(controller) {
      // keep reading until there is text to send: pull is not called again otherwise
      let sent = false

      while (!sent) {
        // a stream that goes quiet would otherwise leave the question waiting for minutes
        let timer: ReturnType<typeof setTimeout> | undefined
        const { value, done } = await Promise.race([
          reader.read(),
          new Promise<never>((_, reject) => {
            timer = setTimeout(() => {
              // first the error: cancelling ends the pending read, which would otherwise win
              reject(new GeminiError(TIMEOUT_STATUS, 'Gemini stopped answering'))
              reader.cancel().catch(() => {})
            }, ANSWER_WAIT_MS)
          }),
        ]).finally(() => clearTimeout(timer))
        // cancelling ends the read like a finished answer would; this one is not finished
        if (isCancelled) return
        buffer += done ? '\n' : decoder.decode(value, { stream: true })

        const lines = buffer.split('\n')
        buffer = lines.pop()!

        for (const line of lines) {
          if (!line.startsWith('data:')) continue
          const data = JSON.parse(line.slice(5))
          finishReason = data.candidates?.[0]?.finishReason ?? finishReason
          const text: string =
            data.candidates?.[0]?.content?.parts
              ?.map((part: { text?: string }) => part.text ?? '')
              .join('') ?? ''
          if (!text) continue
          answer += text
          controller.enqueue(encoder.encode(text))
          sent = true
        }

        // no reason given means it broke off rather than finished
        if (done && !finishReason && restarts < RESTARTS) {
          restarts++
          console.error(`The answer broke off, asking again (${restarts} of ${RESTARTS})`)
          await new Promise((resolve) => setTimeout(resolve, RESTART_DELAY_MS * restarts ** 2))
          if (isCancelled) return
          // if it cannot be asked again, the half answer is still worth keeping
          const again = await open().catch((error) => {
            console.error('Could not ask again', error)
            return null
          })
          if (again) {
            // Stop was pressed while asking
            if (isCancelled) return again.cancel()
            reader = again
            answer = ''
            buffer = ''
            controller.enqueue(encoder.encode(RESTART))
            return
          }
        }

        if (done) {
          // an overload in the middle arrives as an error in the stream, with no reason
          if (answer) await onComplete(answer, finishReason !== 'STOP')
          controller.close()
          return
        }
      }
    },
  })
}
