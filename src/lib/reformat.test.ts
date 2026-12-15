// Messages that only ask for another layout of the last answer are not questions about the document;
// an answer that says something is not in the document shows no quote as found; and the examples from a
// real chat about a 25-page story, which went wrong before.

import { describe, expect, it, vi } from 'vitest'

const m = vi.hoisted(() => ({ context: undefined as unknown, turns: [] as { role: string; text: string }[], system: '', answer: '' }))
vi.mock('./indexing', () => ({ getContext: async () => m.context }))
vi.mock('./gemini', () => ({
  GeminiError: class extends Error {},
  TIMEOUT_STATUS: 408,
  streamChat: async ({ turns, system, onComplete }: { turns: { role: string; text: string }[]; system: string; onComplete: (a: string, c: boolean) => Promise<void> }) => {
    m.turns = turns
    m.system = system
    await onComplete(m.answer, false)
    return new ReadableStream()
  },
}))

import { askAboutFiles } from './ask'
import { SYSTEM_PROMPT } from './prompt'
import { isReformatRequest } from './question'
import { saysNotInDocument, splitQuotes, withoutQuotesIfNotFound } from './quotes'

const bot = { isUserMessage: false, text: '1. Question: What time did every clock stop? Answer: eleven seventeen (page 1).' }
const history = [{ isUserMessage: true, text: 'give me all questions' }, bot]

// the words of the story the chat was about, with pages
const STORY = [
  '[Page 1]',
  'Every clock in town stopped at eleven seventeen.',
  '[Page 6]',
  'In the lake she saw stars seen through deep water.',
  '[Page 11]',
  "June gave Mira a brass bell no larger than a thimble. Its handle was shaped like a branch, and its clapper was silver.",
].join('\n')
const context = { isComplete: true, parts: 0, found: [], partial: [], text: STORY }
const file = { id: 'f', name: 'story.pdf', url: '' }

const ask = async (message: string, answer = 'ok', past = history) => {
  m.context = context
  m.answer = answer
  const saved: string[] = []
  await askAboutFiles({ files: [file], message, history: past, onAnswer: async (text) => void saved.push(text) })
  return { prompt: m.turns.at(-1)!.text, saved: saved[0] ?? '' }
}

describe('isReformatRequest: the messages from the chat', () => {
  it.each([
    'can you start ans from  fresh line ',
    ' I am asking ques and  there ans \n\nin this format\n\ncan you start ans from fresh line',
    'I am asking ques and there ans\n\nin this format',
    'give in this format first  ques and then ans ',
    'give in this format\n\n1 ques->\nans ->\n\n2 ques -> \nans -> ',
    'can you give the ques and ans in proper manner ',
    'bhai thoda shi se de',
    'gvie me the ans tooo ',
  ])('is a request for another layout: %j', (message) => {
    expect(isReformatRequest(message, history)).toBe(true)
  })

  it.each([
    'tell me the title of this story ?',
    'can you tell me in shisch part this this line is \n\nJune gave Mira a brass bell no larger than a thimble.',
    'on what page is this ??\n\n\nmemory could blur ',
    'can you give me all possible can be asked from this doc ?',
    'what format is the date in?',
    'when does the story start?',
    'Who is Mira?',
  ])('is a question about the document: %j', (message) => {
    expect(isReformatRequest(message, history)).toBe(false)
  })

  it('needs an earlier answer to change', () => {
    expect(isReformatRequest('in this format', [])).toBe(false)
    expect(isReformatRequest('in this format', [{ isUserMessage: true }])).toBe(false)
  })
})

describe('the word-not-in-the-document warning', () => {
  it('is left out for "start from a fresh line", though "stars" is one letter from "start"', async () => {
    const { prompt } = await ask('can you start ans from  fresh line ')
    expect(prompt).not.toContain('Note:')
    expect(prompt).not.toContain('"start"')
    expect(prompt).toContain('only asks for another presentation of your previous answer')
  })

  it('is still given for a mistyped word in a real question', async () => {
    const { prompt } = await ask('What did she see in the lake, the strs seen through water?', 'ok', [])
    expect(prompt).toContain('Note:')
    expect(prompt).not.toContain('only asks for another presentation')
  })

  it('is not made up for a harmless slip in an instruction, which is not changed either', async () => {
    const { prompt } = await ask('gvie me the ans tooo ')
    expect(prompt).not.toContain('Note:')
    expect(prompt).toContain('QUESTION: gvie me the ans tooo')
    // the earlier answer, with its page, is what the model is given to keep
    expect(m.turns.some((turn) => turn.text.includes('eleven seventeen (page 1)'))).toBe(true)
  })

  it('tells the model to keep what was written, and says nothing of it for a question', async () => {
    expect((await ask('in proper manner')).prompt).toMatch(/Keep every question, answer, fact and page reference/)
    expect((await ask('tell me the title of this story ?')).prompt).not.toMatch(/Keep every question/)
  })
})

describe('the instructions the model is given', () => {
  it('say not to announce a guess at an ordinary word, and to keep earlier content', () => {
    expect(SYSTEM_PROMPT).toContain('"gvie me the ans tooo"')
    expect(SYSTEM_PROMPT).toContain('never begin with "Assuming you meant" for them')
    expect(SYSTEM_PROMPT).toContain('Keep every question, answer, fact and page reference of your previous answer exactly as it was')
  })
})

describe('quotes of an answer that says something is not in the document', () => {
  it.each([
    'The document contains nothing about the word "start".',
    'That is not in the document.',
    'The details are not mentioned in the file.',
    "The document doesn't mention a price.",
    'Assuming you meant start, the document has no information about it.',
    '[[SOURCE: document]]\nThere is no mention of a thirteenth bell in the text.',
  ])('is recognised: %s', (answer) => {
    expect(saysNotInDocument(answer)).toBe(true)
  })

  it.each([
    'The title of the story is *The Clockmaker of Raven Hollow*.',
    "Mira's father is Elias, who repairs watches. His age is not in the document.",
    'The bell is brass, and June gave it to Mira (page 11).',
  ])('is not taken for one: %s', (answer) => {
    expect(saysNotInDocument(answer)).toBe(false)
  })

  it('shows no found quote for the answer from the chat', async () => {
    const { saved } = await ask(
      'can you start ans from  fresh line ',
      '[[SOURCE: document]]\nThe document contains nothing about the word "start".\n\n[[QUOTE: "stars seen through deep water"]]'
    )
    expect(saved).not.toContain('[[QUOTE')
    expect(splitQuotes(saved).quotes).toEqual([])
    expect(saved).toContain('contains nothing about the word "start"')
  })

  it('keeps the quote of an answer that gives a fact', async () => {
    const { saved } = await ask(
      'tell me the title',
      '[[SOURCE: document]]\nThe clocks stopped at eleven seventeen (page 1).\n\n[[QUOTE: "Every clock in town stopped at eleven seventeen."]]'
    )
    expect(saved).toContain('[[QUOTE|ok|page 1|Every clock in town stopped at eleven seventeen.]]')
  })

  it('removes a quote that was already checked, and one still being written', () => {
    expect(withoutQuotesIfNotFound('Not in the document.\n[[QUOTE|ok|page 6|stars seen]]')).toBe('Not in the document.')
    expect(withoutQuotesIfNotFound('Not in the document.\n[[QUOTE: "stars seen')).toBe('Not in the document.')
    expect(withoutQuotesIfNotFound('Fact.\n[[QUOTE|ok|page 6|stars seen]]')).toContain('[[QUOTE')
  })
})
