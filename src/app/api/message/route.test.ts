import { beforeEach, describe, expect, it, vi } from 'vitest'

const m = vi.hoisted(() => {
  class GeminiError extends Error {
    constructor(message: string, public status: number) {
      super(message)
    }
  }
  return {
    GeminiError,
    getUser: vi.fn(),
    findFiles: vi.fn(),
    updateFiles: vi.fn(),
    findChat: vi.fn(),
    findMessages: vi.fn(),
    createMessage: vi.fn(),
    deleteMessages: vi.fn(),
    getContext: vi.fn(),
    streamChat: vi.fn(),
    isAiConfigured: vi.fn(),
  }
})

vi.mock('@kinde-oss/kinde-auth-nextjs/server', () => ({
  getKindeServerSession: () => ({ getUser: m.getUser }),
}))
// only Next's own server can run work after a response
vi.mock('next/server', async (importOriginal) => ({
  ...(await importOriginal<typeof import('next/server')>()),
  after: vi.fn(),
}))
vi.mock('@/db', () => ({
  db: {
    file: { findMany: m.findFiles, updateMany: m.updateFiles },
    chat: { findFirst: m.findChat },
    message: {
      findMany: m.findMessages,
      create: m.createMessage,
      deleteMany: m.deleteMessages,
    },
  },
}))
vi.mock('@/lib/gemini', () => ({ GeminiError: m.GeminiError, TIMEOUT_STATUS: 504, streamChat: m.streamChat }))
vi.mock('@/lib/indexing', () => ({ getContext: m.getContext, isAiConfigured: m.isAiConfigured }))

import { POST } from './route'

const textStream = (...chunks: string[]) =>
  new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(new TextEncoder().encode(chunk))
      controller.close()
    },
  })

const ask = (body: object = { fileId: 'f1', message: 'What is this?' }) =>
  POST({ json: async () => body } as never)

const events = async (response: Response) =>
  (await response.text())
    .split('\n')
    .filter(Boolean)
    .map((line) => JSON.parse(line))

describe('POST /api/message', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    vi.spyOn(console, 'error').mockImplementation(() => {})
    m.getUser.mockResolvedValue({ id: 'u1' })
    m.isAiConfigured.mockReturnValue(true)
    m.findFiles.mockResolvedValue([{ id: 'f1', name: 'a.pdf', url: 'http://x' }])
    m.findMessages.mockResolvedValue([])
    m.createMessage.mockResolvedValue({ id: 'q1' })
    m.deleteMessages.mockResolvedValue({ count: 1 })
    m.getContext.mockResolvedValue({ isComplete: true, parts: 0, found: [], partial: [], text: 'content' })
  })

  describe('before anything is saved', () => {
    it('needs a signed-in user', async () => {
      m.getUser.mockResolvedValue(null)
      expect((await ask()).status).toBe(401)
      expect(m.createMessage).not.toHaveBeenCalled()
    })

    it("does not answer about someone else's file", async () => {
      m.findFiles.mockResolvedValue([])
      expect((await ask()).status).toBe(404)
      expect(m.findFiles).toHaveBeenCalledWith({ where: { id: 'f1', userId: 'u1' } })
      expect(m.createMessage).not.toHaveBeenCalled()
    })

    it('says so when the AI keys are missing', async () => {
      m.isAiConfigured.mockReturnValue(false)
      expect((await ask()).status).toBe(503)
      expect(m.createMessage).not.toHaveBeenCalled()
    })
  })

  it('streams the answer and saves it', async () => {
    m.streamChat.mockImplementation(async ({ onComplete }) => {
      await onComplete('Hello there')
      return textStream('Hello ', 'there')
    })

    const list = await events(await ask())
    expect(list.filter((e) => 'text' in e).map((e) => e.text).join('')).toBe('Hello there')
    expect(list.some((e) => 'error' in e)).toBe(false)
    expect(m.createMessage).toHaveBeenCalledTimes(2)
    expect(m.createMessage.mock.calls[1]![0].data).toMatchObject({ isUserMessage: false, text: 'Hello there' })
    // the method, then how long the answer took
    expect(m.createMessage.mock.calls[1]![0].data.retrieval).toMatch(/^full;model=fast;ms=\d+$/)
    expect(m.deleteMessages).not.toHaveBeenCalled()
  })

  it('clears "partly indexed" on a file once its index is found complete, and only then', async () => {
    m.updateFiles.mockResolvedValue({ count: 1 })
    m.getContext.mockImplementation(async (_files, _question, _onStep, _history, _onLater, onIndexed) => {
      await onIndexed('f1', 434)
      return { isComplete: false, parts: 0, found: [], partial: [], text: 'context' }
    })
    m.streamChat.mockImplementation(async ({ onComplete }) => {
      await onComplete('Hi')
      return textStream('Hi')
    })
    await events(await ask())

    expect(m.updateFiles).toHaveBeenCalledWith({
      where: { id: 'f1', processingStage: 'PARTIAL' },
      data: { processingStage: null, chunksTotal: 434, chunksDone: 434 },
    })
  })

  describe('choosing a model', () => {
    const answering = async ({ onComplete }: { onComplete: (text: string) => Promise<void> }) => {
      await onComplete('Hi')
      return textStream('Hi')
    }
    const savedAs = () => m.createMessage.mock.calls[1]![0].data.retrieval as string

    it('uses the smart one when picked', async () => {
      m.streamChat.mockImplementation(answering)
      await events(await ask({ fileId: 'f1', message: 'What is this?', model: 'smart' }))

      expect(m.streamChat.mock.calls[0]![0].model).toBe('gemini-3.8-flash')
      expect(savedAs()).toMatch(/^full;model=smart;ms=\d+$/)
    })

    it('lets the fast one answer when the smart one is over its limit', async () => {
      m.streamChat.mockRejectedValueOnce(new m.GeminiError('quota', 429)).mockImplementation(answering)
      const list = await events(await ask({ fileId: 'f1', message: 'What is this?', model: 'smart' }))

      expect(list.some((e) => 'error' in e)).toBe(false)
      expect(list.filter((e) => 'retrieval' in e).at(-1)).toEqual({ retrieval: 'full;model=fast;fallback' })
      expect(savedAs()).toMatch(/^full;model=fast;fallback;ms=\d+$/)
    })

    const askWith = async (model: string) =>
      events(await ask({ fileId: 'f1', message: 'What is this?', model }))
    const refuse = (status: number) => new m.GeminiError('no', status)

    it('uses the backup when both the chosen ones cannot answer', async () => {
      m.streamChat.mockRejectedValueOnce(refuse(504)).mockRejectedValueOnce(refuse(429)).mockImplementation(answering)
      const list = await askWith('smart')

      expect(list.some((e) => 'error' in e)).toBe(false)
      expect(m.streamChat.mock.calls[2]![0].model).toBe('gemini-3.1-flash-lite')
      expect(savedAs()).toMatch(/^full;model=backup;fallback;ms=\d+$/)
    })

    it('uses the backup first when the fast one is used up', async () => {
      m.streamChat.mockRejectedValueOnce(refuse(429)).mockImplementation(answering)
      await askWith('fast')

      expect(m.streamChat.mock.calls[1]![0].model).toBe('gemini-3.1-flash-lite')
    })

    it('says what was wrong with the chosen one when none can answer', async () => {
      m.streamChat.mockRejectedValueOnce(refuse(503)).mockRejectedValue(refuse(429))
      const list = await askWith('smart')

      expect(m.streamChat).toHaveBeenCalledTimes(3)
      expect(list.at(-1).error).toMatch(/very busy/)
    })
  })

  it('answers a greeting at once, without asking Gemini', async () => {
    const list = await events(await ask({ fileId: 'f1', message: 'hii' }))

    expect(list).toEqual([{ text: "Hi! I'm DocuSense, and I've read your document. What would you like to know?" }])
    expect(m.streamChat).not.toHaveBeenCalled()
    expect(m.getContext).not.toHaveBeenCalled()
    expect(m.createMessage).toHaveBeenCalledTimes(2)
  })

  describe('a question asked before', () => {
    const question = 'How many days of annual leave are there'
    const earlier = (answer: string) => [
      { text: answer, isUserMessage: false, retrieval: 'rag:3;ms=5000', createdAt: new Date() },
      { text: question, isUserMessage: true, retrieval: null, createdAt: new Date() },
    ]

    it('gets the saved answer without asking Gemini', async () => {
      m.findMessages.mockResolvedValue(earlier('27 days.'))
      const list = await events(await ask({ fileId: 'f1', message: `${question}?` }))

      expect(list).toEqual([{ retrieval: 'rag:3;cached' }, { text: '27 days.' }])
      expect(m.streamChat).not.toHaveBeenCalled()
      expect(m.getContext).not.toHaveBeenCalled()
      expect(m.createMessage).toHaveBeenCalledTimes(2)
      expect(m.createMessage.mock.calls[1]![0].data.retrieval).toMatch(/^rag:3;cached;ms=\d+$/)
    })

    it('gets a new answer when asked to', async () => {
      m.findMessages.mockResolvedValue(earlier('27 days.'))
      m.streamChat.mockImplementation(async ({ onComplete }) => {
        await onComplete('28 days.')
        return textStream('28 days.')
      })
      const list = await events(await ask({ fileId: 'f1', message: question, fresh: true }))

      expect(list.filter((e) => 'text' in e)).toEqual([{ text: '28 days.' }])
      expect(m.streamChat).toHaveBeenCalled()
    })
  })

  describe('quotes', () => {
    const answerWith = (answer: string) =>
      m.streamChat.mockImplementation(async ({ onComplete }) => {
        await onComplete(answer)
        return textStream(answer)
      })
    const saved = () => m.createMessage.mock.calls[1]![0].data.text as string

    beforeEach(() => {
      m.getContext.mockResolvedValue({
        isComplete: true,
        parts: 0,
        found: [],
        partial: [],
        text: '[Page 3]\nNew hires receive a laptop budget of EUR 1,430.',
      })
    })

    it('marks a quote found in the document, with its page', async () => {
      answerWith('EUR 1,430.\n[[QUOTE: "laptop budget of EUR 1,430"]]')
      await events(await ask())
      expect(saved()).toContain('[[QUOTE|ok|page 3|laptop budget of EUR 1,430]]')
    })

    it('marks a quote that is not in the document', async () => {
      answerWith('EUR 2,000.\n[[QUOTE: "laptop budget of EUR 2,000"]]')
      await events(await ask())
      expect(saved()).toContain('[[QUOTE|no||laptop budget of EUR 2,000]]')
    })

    it('does not send earlier quotes back to the model', async () => {
      m.findMessages.mockResolvedValue([
        { text: 'EUR 1,430.\n[[QUOTE|ok|page 3|laptop budget]]', isUserMessage: false },
        { text: 'What is the laptop budget?', isUserMessage: true },
      ])
      m.streamChat.mockResolvedValue(textStream('ok'))
      await events(await ask())

      const turns = m.streamChat.mock.calls[0]![0].turns as { text: string }[]
      expect(JSON.stringify(turns)).not.toContain('QUOTE')
    })

    it('asks the model for quotes', async () => {
      m.streamChat.mockResolvedValue(textStream('ok'))
      await events(await ask())
      expect(m.streamChat.mock.calls[0]![0].system).toContain('[[QUOTE:')
    })
  })

  it('shows an error, and removes the question, when Gemini returns no text', async () => {
    m.streamChat.mockResolvedValue(textStream())

    const list = await events(await ask())
    expect(list.at(-1)).toHaveProperty('error')
    expect(m.deleteMessages).toHaveBeenCalledWith({ where: { id: 'q1' } })
  })

  it('removes the question when the answer fails', async () => {
    m.streamChat.mockRejectedValue(new Error('boom'))

    const list = await events(await ask())
    expect(list.at(-1)).toHaveProperty('error')
    expect(m.deleteMessages).toHaveBeenCalledWith({ where: { id: 'q1' } })
  })

  it('explains the free Gemini limit', async () => {
    m.streamChat.mockRejectedValue(new m.GeminiError('quota', 429))

    const list = await events(await ask())
    expect(list.at(-1).error).toMatch(/limit/)
    expect(m.deleteMessages).toHaveBeenCalled()
  })

  it('says so when Gemini does not answer in time, and gives the question back', async () => {
    m.streamChat.mockRejectedValue(new m.GeminiError('slow', 504))

    const list = await events(await ask())
    expect(list.at(-1).error).toMatch(/did not answer in time/)
    expect(m.deleteMessages).toHaveBeenCalled()
  })

  describe('running code for calculations', () => {
    const codeAllowed = async (fileName: string, message: string) => {
      m.findFiles.mockResolvedValue([{ id: 'f1', name: fileName, url: 'http://x' }])
      m.streamChat.mockResolvedValue(textStream('ok'))
      await events(await ask({ fileId: 'f1', message }))
      return m.streamChat.mock.calls[0]![0].canRunCode
    }

    it('is on for a spreadsheet, whatever is asked', async () => {
      expect(await codeAllowed('orders.csv', "What is Priya Nair's salary?")).toBe(true)
      m.streamChat.mockClear()
      expect(await codeAllowed('staff.xlsx', 'Who works in Sales?')).toBe(true)
    })

    it('is on when a document question needs a calculation', async () => {
      expect(await codeAllowed('report.pdf', 'What is the total of all fees?')).toBe(true)
    })

    it('is off for a plain lookup in a document', async () => {
      expect(await codeAllowed('report.pdf', 'Where is the fire assembly point?')).toBe(false)
    })
  })

  it('removes the question when reading the file fails', async () => {
    m.getContext.mockRejectedValue(new Error('Download failed (404)'))

    const list = await events(await ask())
    expect(list.at(-1)).toHaveProperty('error')
    expect(m.deleteMessages).toHaveBeenCalledWith({ where: { id: 'q1' } })
    expect(m.streamChat).not.toHaveBeenCalled()
  })

  it('keeps the question when the page was closed', async () => {
    let fail!: (error: Error) => void
    m.streamChat.mockReturnValue(new Promise((_, reject) => (fail = reject)))

    const response = await ask()
    await response.body!.cancel()
    fail(new Error('connection closed'))
    await new Promise((resolve) => setTimeout(resolve, 20))

    expect(m.deleteMessages).not.toHaveBeenCalled()
  })

  it('cancels the answer, and saves none of it, when Stop is pressed', async () => {
    const cancelled = vi.fn()
    let complete!: (text: string) => Promise<void>
    m.streamChat.mockImplementation(async ({ onComplete }) => {
      complete = onComplete
      let hasSent = false
      return new ReadableStream<Uint8Array>({
        pull(controller) {
          if (hasSent) return new Promise(() => {}) // still writing
          hasSent = true
          controller.enqueue(new TextEncoder().encode('Half an '))
        },
        cancel: cancelled,
      })
    })

    const reader = (await ask()).body!.getReader()
    let received = ''
    while (!received.includes('Half an')) received += new TextDecoder().decode((await reader.read()).value)
    await reader.cancel()
    await complete('Half an answer')
    await new Promise((resolve) => setTimeout(resolve, 20))

    expect(cancelled).toHaveBeenCalled()
    // only the question was saved, and it stays
    expect(m.createMessage).toHaveBeenCalledTimes(1)
    expect(m.deleteMessages).not.toHaveBeenCalled()
    expect(console.error).not.toHaveBeenCalled()
  })

  it('reads a multi-file chat only for its owner', async () => {
    m.findChat.mockResolvedValue({ files: [{ id: 'f1', name: 'a.pdf', url: 'x' }, { id: 'f2', name: 'b.pdf', url: 'y' }] })
    m.streamChat.mockResolvedValue(textStream('ok'))

    await events(await ask({ chatId: 'c1', message: 'compare' }))
    expect(m.findChat).toHaveBeenCalledWith({ where: { id: 'c1', userId: 'u1' }, include: { files: true } })
    expect(m.createMessage.mock.calls[0]![0].data).toMatchObject({ chatId: 'c1', isUserMessage: true })
  })
})
