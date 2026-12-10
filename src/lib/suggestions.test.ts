import { beforeEach, describe, expect, it, vi } from 'vitest'

const m = vi.hoisted(() => ({ generateText: vi.fn() }))
vi.mock('./gemini', () => ({ generateText: m.generateText, OCR_MODEL: 'small' }))

import { parseQuestions, suggestQuestions } from './suggestions'

describe('parseQuestions', () => {
  it('removes numbering and bullets, and keeps at most three', () => {
    expect(parseQuestions('1. What is the score?\n- **Which values are low?**\n* When was it taken?\nWho is it for?')).toEqual([
      'What is the score?',
      'Which values are low?',
      'When was it taken?',
    ])
  })
  it('ignores lines that are not short questions', () => {
    expect(parseQuestions(`Here are some questions:\n\n${'very '.repeat(30)}long?\nWhat is it?`)).toEqual(['What is it?'])
  })
})

describe('suggestQuestions', () => {
  beforeEach(() => {
    m.generateText.mockReset()
  })

  it('sends only the beginning of the document, without waiting out a limit', async () => {
    m.generateText.mockResolvedValue('What is it?')
    expect(await suggestQuestions('a'.repeat(50_000))).toEqual(['What is it?'])
    const [, body, isOptional] = m.generateText.mock.calls[0]!
    expect(body.contents[0].parts[0].text).toHaveLength(6_000)
    expect(isOptional).toBe(true)
  })
})
