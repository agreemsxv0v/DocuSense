import { describe, expect, it } from 'vitest'
import { asCached, findCachedAnswer, standsAlone, type SavedMessage } from './answer-cache'
import { parseRetrieval, withDuration } from './retrieval'

const now = new Date('2026-12-10T12:00:00Z')
const daysAgo = (days: number) => new Date(now.getTime() - days * 86_400_000)

const user = (text: string, days = 0): SavedMessage => ({ text, isUserMessage: true, createdAt: daysAgo(days) })
const ai = (text: string, days = 0, retrieval: string | null = 'full;ms=4000'): SavedMessage => ({
  text,
  isUserMessage: false,
  retrieval,
  createdAt: daysAgo(days),
})
/** written oldest first, handed over newest first as the database does */
const chat = (...messages: SavedMessage[]) => messages.reverse()

const find = (question: string, messages: SavedMessage[]) => findCachedAnswer(question, messages, now)?.text

describe('reusing an answer', () => {
  const asked = chat(user('What is the laptop budget?'), ai('EUR 1,430.'))

  it('finds the same question, whatever the capitals, spaces or question mark', () => {
    expect(find('what is  the Laptop budget', asked)).toBe('EUR 1,430.')
  })

  it('does not reuse it for a different question', () => {
    expect(find('What is the phone budget?', asked)).toBeUndefined()
  })

  it('takes the newest of two answers', () => {
    const twice = chat(user('Who is the CEO?'), ai('Old'), user('Who is the CEO?'), ai('New'))
    expect(find('Who is the CEO?', twice)).toBe('New')
  })

  it('never reuses a follow-up, which depends on what came before', () => {
    for (const question of ['Tell me more', 'What about that?', 'yes', 'What is his salary?', 'Explain it']) {
      expect(standsAlone(question)).toBe(false)
      expect(find(question, chat(user(question), ai('x')))).toBeUndefined()
    }
  })

  it('does reuse a question that names the document', () => {
    expect(standsAlone('Summarize this document')).toBe(true)
    expect(standsAlone('What is this resume about?')).toBe(true)
  })

  it('does not give one model the answer of the other', () => {
    const fast = chat(user('Who is the CEO?'), ai('Bob', 0, 'full;model=fast;ms=1'))
    expect(findCachedAnswer('Who is the CEO?', fast, now, 'smart')).toBeNull()
    expect(findCachedAnswer('Who is the CEO?', fast, now, 'fast')?.text).toBe('Bob')
  })

  it('forgets after a week', () => {
    expect(find('Who is the CEO?', chat(user('Who is the CEO?', 8), ai('x', 8)))).toBeUndefined()
    expect(find('Who is the CEO?', chat(user('Who is the CEO?', 6), ai('x', 6)))).toBe('x')
  })

  it('keeps a date-dependent answer for the same day only', () => {
    const question = 'How many years of experience in Java?'
    expect(find(question, chat(user(question, 1), ai('2', 1)))).toBeUndefined()
    expect(find(question, chat(user(question), ai('2')))).toBe('2')
  })

  it('does not repeat an answer that failed', () => {
    const bad = [
      'Yes.\n[[QUOTE|no||made up words]]',
      'Half\n\n**This reply was cut off before it finished, so part of it is missing.**',
      '**The rows could not be copied from your spreadsheet, so the file is not complete.**',
    ]
    for (const answer of bad) {
      expect(find('Who is the CEO?', chat(user('Who is the CEO?'), ai(answer)))).toBeUndefined()
    }
  })

  it('does not repeat an answer the user said was wrong', () => {
    const disputed = chat(user('Who is the CEO?'), ai('Bob'), user('that is wrong'), ai('Sorry'))
    expect(find('Who is the CEO?', disputed)).toBeUndefined()
  })

  it('also hears the complaint when it followed a repeat', () => {
    const disputed = chat(
      user('Who is the CEO?'), ai('Bob'),
      user('Who is the CEO?'), ai('Bob', 0, 'full;cached;ms=100'),
      user('incorrect'), ai('Sorry')
    )
    expect(find('Who is the CEO?', disputed)).toBeUndefined()
  })

  it('does not answer a question that never got a reply', () => {
    expect(find('Who is the CEO?', chat(user('Who is the CEO?'), user('Hello there')))).toBeUndefined()
  })

  it('marks the repeat so the page can say so, keeping how it was found', () => {
    const saved = withDuration(asCached('rag:8;found=%5B%5D;ms=9000'), 120)
    expect(saved).toBe('rag:8;found=%5B%5D;cached;ms=120')
    expect(parseRetrieval(saved)).toMatchObject({ parts: 8, ms: 120, cached: true })
    expect(parseRetrieval('full;ms=1').cached).toBeUndefined()
  })
})
