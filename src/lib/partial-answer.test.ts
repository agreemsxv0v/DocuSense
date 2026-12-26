// A large file that is only partly prepared: its answers say so, are never reused later, and when
// nothing in what is ready matches, the user is told instead of being given a guess.

import { describe, expect, it, vi } from 'vitest'

const m = vi.hoisted(() => ({ context: undefined as unknown, streamed: 0, request: undefined as unknown }))
vi.mock('./indexing', () => ({ getContext: async () => m.context }))
vi.mock('./gemini', () => ({
  GeminiError: class extends Error {},
  TIMEOUT_STATUS: 408,
  streamChat: async (request: unknown) => {
    m.streamed++
    m.request = request
    return new ReadableStream()
  },
}))

import { askAboutFiles, notReadyAnswer } from './ask'
import { findCachedAnswer } from './answer-cache'
import { parseRetrieval, withPartial } from './retrieval'

const file = { id: 'f', name: 'dracula.pdf', url: '' }
const context = (over: Record<string, unknown>) => ({
  isComplete: false,
  parts: 0,
  found: [],
  partial: [{ name: 'dracula.pdf', done: 60, total: 450 }],
  text: '',
  ...over,
})

describe('retrieval note of a partial search', () => {
  it('records how much was prepared and reads it back', () => {
    const method = withPartial('rag:8', [{ name: 'a', done: 60, total: 450 }])
    expect(method).toBe('rag:8;partial=60/450')
    expect(parseRetrieval(method).partial).toEqual({ done: 60, total: 450 })
  })

  it('adds nothing for a complete file', () => {
    expect(withPartial('rag:8', [])).toBe('rag:8')
    expect(parseRetrieval('rag:8').partial).toBeUndefined()
  })

  it('adds up several files', () => {
    const method = withPartial('full', [
      { name: 'a', done: 10, total: 100 },
      { name: 'b', done: 5, total: 50 },
    ])
    expect(parseRetrieval(method).partial).toEqual({ done: 15, total: 150 })
  })
})

describe('answers made while the file is partly prepared', () => {
  it('is not given again as a saved answer', () => {
    const at = new Date()
    const messages = [
      { text: 'It is in chapter 3', isUserMessage: false, retrieval: 'rag:8;partial=60/450;model=fast', createdAt: at },
      { text: 'Who is the count?', isUserMessage: true, createdAt: at },
    ]
    expect(findCachedAnswer('Who is the count?', messages)).toBeNull()
    expect(findCachedAnswer('Who is the count?', [{ ...messages[0]!, retrieval: 'rag:8;model=fast' }, messages[1]!])).not.toBeNull()
  })

  it('says it is not ready, and does not ask the model, when nothing matched', async () => {
    m.context = context({})
    m.streamed = 0
    const onAnswer = vi.fn()
    const onMethod = vi.fn()
    const stream = await askAboutFiles({ files: [file], message: 'Who died in chapter 9?', onAnswer, onMethod })
    const text = await new Response(stream).text()

    expect(m.streamed).toBe(0)
    expect(text).toBe(notReadyAnswer([{ name: 'dracula.pdf', done: 60, total: 450 }]))
    expect(text).toContain('60 of 450 parts')
    expect(text).not.toMatch(/not in the document/i)
    expect(onAnswer).toHaveBeenCalledWith(text)
    expect(onMethod).toHaveBeenCalledWith('full;partial=60/450')
  })

  it('asks the model, labelled as a partial search, when passages were found', async () => {
    m.context = context({
      parts: 1,
      found: [{ page: 3, text: 'x', meaning: false, keyword: true, strength: 3 }],
      text: 'a passage',
    })
    m.streamed = 0
    const onMethod = vi.fn()
    await askAboutFiles({ files: [file], message: 'q', onMethod })
    expect(m.streamed).toBe(1)
    expect(onMethod.mock.calls[0]![0]).toContain(';partial=60/450')
  })

  it('tells the model when a fully prepared file is too large to read whole', async () => {
    const found = [{ page: 3, text: 'x', meaning: true, keyword: false, strength: 1 }]
    m.context = context({ parts: 1, found, text: 'a passage', partial: [], isTooLarge: true })
    await askAboutFiles({ files: [file], message: 'Give me a summary in 5000 words' })
    expect(JSON.stringify(m.request)).toContain('LARGE FILE, ONLY SOME PARTS OF')

    m.context = context({ parts: 1, found, text: 'a passage', partial: [] })
    await askAboutFiles({ files: [file], message: 'Give me a summary in 5000 words' })
    const sent = JSON.stringify(m.request)
    expect(sent).toContain('ONLY SOME PARTS OF')
    expect(sent).not.toContain('LARGE FILE, ONLY SOME PARTS OF')
  })
})
