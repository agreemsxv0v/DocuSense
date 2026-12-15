import { db } from '@/db'
import { asCached, CACHE_LOOKBACK, findCachedAnswer, standsAlone } from '@/lib/answer-cache'
import { askAboutFiles } from '@/lib/ask'
import { deleteChunks } from '@/lib/cleanup'
import { limitMessage } from '@/lib/limit-message'
import { smallTalkReply } from '@/lib/small-talk'
import { GeminiError, TIMEOUT_STATUS } from '@/lib/gemini'
import { isAiConfigured } from '@/lib/indexing'
import { withDuration } from '@/lib/retrieval'
import { PARTLY_INDEXED } from '@/lib/file-state'
import { SendMessageValidator } from '@/lib/validators/SendMessageValidators'
import type { ChatEvent } from '@/types/chat'
import { getKindeServerSession } from '@kinde-oss/kinde-auth-nextjs/server'
import { after, NextRequest } from 'next/server'

// seconds a hosted request may run; large files and rate limit retries are slow
export const maxDuration = 300

const HISTORY_LENGTH = 6

export const POST = async (req: NextRequest) => {
  // endpoint for asking a question about a file

  // the time an answer takes is counted from here
  const startedAt = Date.now()

  const body = await req.json()

  const { getUser } = getKindeServerSession()
  const user = await getUser()
  const userId = user?.id

  if (!userId) return new Response('Please sign in again.', { status: 401 })

  const { fileId, chatId, message, fresh, model = 'fast' } = SendMessageValidator.parse(body)

  const files = chatId
    ? (await db.chat.findFirst({ where: { id: chatId, userId }, include: { files: true } }))?.files
    : await db.file.findMany({ where: { id: fileId, userId } })

  if (!files?.length) return new Response('File not found.', { status: 404 })

  // which conversation the messages belong to
  const conversation = chatId ? { chatId } : { fileId }

  if (!isAiConfigured()) {
    return new Response('Chat needs GEMINI_API_KEY and PINECONE_API_KEY in .env.', {
      status: 503,
    })
  }

  const latest = await db.message.findMany({
    where: conversation,
    orderBy: { createdAt: 'desc' },
    take: !fresh && standsAlone(message) ? CACHE_LOOKBACK : HISTORY_LENGTH,
  })
  const greeting = smallTalkReply(message, Boolean(chatId))
  const cached = fresh || greeting ? null : findCachedAnswer(message, latest, new Date(), model)
  const history = latest.slice(0, HISTORY_LENGTH).reverse()

  const question = await db.message.create({
    data: { text: message, isUserMessage: true, userId, ...conversation },
  })

  // work that would keep the answer waiting, such as indexing an older file
  const later: { fileId: string; work: () => Promise<void> }[] = []
  after(async () => {
    for (const { fileId, work } of later) {
      await work()
      // deleted meanwhile: what was just indexed goes too
      if (!(await db.file.findFirst({ where: { id: fileId } }))) await deleteChunks(fileId)
    }
  })

  // The reply is one JSON event per line, so the page can show each step
  const encoder = new TextEncoder()

  let hasLeft = false
  let retrieval = 'full'
  let answer: ReadableStreamDefaultReader<Uint8Array> | undefined

  const events = new ReadableStream<Uint8Array>({
    // the page was closed, or Stop was pressed
    cancel() {
      hasLeft = true
      answer?.cancel().catch(() => {})
    },
    async start(controller) {
      const send = (event: ChatEvent) =>
        controller.enqueue(encoder.encode(JSON.stringify(event) + '\n'))

      try {
        // "hi" or "thanks": answered here, without asking Gemini
        if (greeting) {
          await db.message.create({
            data: { text: greeting, isUserMessage: false, userId, ...conversation },
          })
          if (hasLeft) return
          send({ text: greeting })
          return controller.close()
        }

        // asked before: the saved answer is given again, without asking Gemini
        if (cached) {
          const method = asCached(cached.retrieval)
          await db.message.create({
            data: {
              text: cached.text,
              isUserMessage: false,
              userId,
              retrieval: withDuration(method, Date.now() - startedAt),
              ...conversation,
            },
          })
          if (hasLeft) return
          send({ retrieval: method })
          send({ text: cached.text })
          return controller.close()
        }

        send({ step: 'reading' })

        const stream = await askAboutFiles({
          files,
          message,
          history,
          model,
          onStep: (step) => send({ step }),
          onLater: (fileId, work) => void later.push({ fileId, work }),
          // a file shown as partly indexed is ready now
          onIndexed: (fileId, total) =>
            db.file
              .updateMany({
                where: { id: fileId, processingStage: PARTLY_INDEXED },
                data: { processingStage: null, ...(total > 0 && { chunksTotal: total, chunksDone: total }) },
              })
              .catch((e) => console.error('Could not update the file', e)),
          // saved with the answer, to show how it was produced
          onMethod: (method) => {
            retrieval = method
            send({ retrieval: method })
          },
          onAnswer: async (text) => {
            if (hasLeft) return
            await db.message.create({
              data: {
                // each quote is marked as found in the document, or not
                text,
                isUserMessage: false,
                userId,
                retrieval: withDuration(retrieval, Date.now() - startedAt),
                ...conversation,
              },
            })
          },
        })

        if (hasLeft) return void (await stream.cancel())
        answer = stream.getReader()
        const decoder = new TextDecoder()
        let hasAnswer = false
        for (;;) {
          const { value, done } = await answer.read()
          if (done) break
          hasAnswer = true
          send({ text: decoder.decode(value, { stream: true }) })
        }
        if (hasLeft) return
        // for example when Gemini blocks the reply
        if (!hasAnswer) throw new Error('Gemini returned no text')
      } catch (error) {
        console.error('Chat failed', error)
        // leaving or stopping is not a failure: the question stays in the chat
        if (hasLeft) return
        // the page puts it back in the input box, so sending again won't repeat it
        await db.message
          .deleteMany({ where: { id: question.id } })
          .catch((e) => console.error('Could not remove the question', e))
        const isRateLimit = error instanceof GeminiError && error.status === 429
        const isTimeout = error instanceof GeminiError && error.status === TIMEOUT_STATUS
        send({
          error: isRateLimit
            ? limitMessage(error.message)
            : isTimeout
              ? 'Gemini did not answer in time. Please ask again.'
              : error instanceof GeminiError && error.status === 503
                ? 'Gemini is very busy right now. Try again in a moment.'
                : 'Could not get an answer. Check the server log for details.',
        })
      }
      controller.close()
    },
  })

  return new Response(events, {
    headers: {
      'Content-Type': 'application/x-ndjson; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
    },
  })
}
