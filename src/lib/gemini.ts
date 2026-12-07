// Minimal client for the Gemini REST API

const API = 'https://generativelanguage.googleapis.com/v1beta/models'

const CHAT_MODEL = process.env.GEMINI_CHAT_MODEL || 'gemini-flash-lite-latest'
const EMBEDDING_MODEL = process.env.GEMINI_EMBEDDING_MODEL || 'gemini-embedding-001'

export const EMBEDDING_DIMENSIONS = 768

const BATCH_SIZE = 50
// Someone is watching a question, so give up quickly. Preparing a large file
// has to sit out the free tier's per-minute limit.
type Retry = { times: number; delayMs: number }
const QUICK: Retry = { times: 1, delayMs: 3_000 }
const PATIENT: Retry = { times: 4, delayMs: 20_000 }

export class GeminiError extends Error {
  constructor(public status: number, message: string) {
    super(message)
  }
}

const request = async (path: string, body: unknown, retry: Retry) => {
  for (let attempt = 0; ; attempt++) {
    const response = await fetch(`${API}/${path}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': process.env.GEMINI_API_KEY!,
      },
      body: JSON.stringify(body),
      cache: 'no-store',
    })

    if (response.ok) return response

    // the free tier limits requests per minute, so wait and try again
    const retryable = response.status === 429 || response.status === 503
    if (!retryable || attempt >= retry.times) {
      throw new GeminiError(response.status, await response.text())
    }
    await new Promise((resolve) => setTimeout(resolve, retry.delayMs))
  }
}

export const embed = async (
  texts: string[],
  taskType: 'RETRIEVAL_DOCUMENT' | 'RETRIEVAL_QUERY'
) => {
  const vectors: number[][] = []

  for (let i = 0; i < texts.length; i += BATCH_SIZE) {
    const response = await request(
      `${EMBEDDING_MODEL}:batchEmbedContents`,
      {
        requests: texts.slice(i, i + BATCH_SIZE).map((text) => ({
          model: `models/${EMBEDDING_MODEL}`,
          content: { parts: [{ text }] },
          taskType,
          outputDimensionality: EMBEDDING_DIMENSIONS,
        })),
      },
      taskType === 'RETRIEVAL_QUERY' ? QUICK : PATIENT
    )
    const { embeddings } = await response.json()
    vectors.push(...embeddings.map((e: { values: number[] }) => e.values))
  }

  return vectors
}

export type ChatTurn = { role: 'user' | 'model'; text: string }

/** Streams the reply as plain text and calls onComplete with the whole answer. */
export const streamChat = async ({
  system,
  turns,
  onComplete,
}: {
  system: string
  turns: ChatTurn[]
  onComplete: (answer: string) => Promise<void>
}) => {
  const response = await request(
    `${CHAT_MODEL}:streamGenerateContent?alt=sse`,
    {
      systemInstruction: { parts: [{ text: system }] },
      contents: turns.map(({ role, text }) => ({ role, parts: [{ text }] })),
      generationConfig: { temperature: 0 },
    },
    QUICK
  )

  const reader = response.body!.getReader()
  const decoder = new TextDecoder()
  const encoder = new TextEncoder()
  let buffer = ''
  let answer = ''

  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      // keep reading until there is text to send: pull is not called again otherwise
      let sent = false

      while (!sent) {
        const { value, done } = await reader.read()
        buffer += done ? '\n' : decoder.decode(value, { stream: true })

        const lines = buffer.split('\n')
        buffer = lines.pop()!

        for (const line of lines) {
          if (!line.startsWith('data:')) continue
          const data = JSON.parse(line.slice(5))
          const text: string =
            data.candidates?.[0]?.content?.parts
              ?.map((part: { text?: string }) => part.text ?? '')
              .join('') ?? ''
          if (!text) continue
          answer += text
          controller.enqueue(encoder.encode(text))
          sent = true
        }

        if (done) {
          if (answer) await onComplete(answer)
          controller.close()
          return
        }
      }
    },
  })
}
