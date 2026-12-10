import { beforeEach, describe, expect, it, vi } from 'vitest'

const m = vi.hoisted(() => ({ generateText: vi.fn() }))
vi.mock('./gemini', () => ({ generateText: m.generateText, OCR_MODEL: 'small' }))

import { searchQuestion } from './follow-up'

const history = [
  { isUserMessage: true, text: 'What is the laptop budget?' },
  { isUserMessage: false, text: '[[SOURCE: document]]\nIt is EUR 1,430.\n[[QUOTE|ok|page 3|laptop budget of EUR 1,430]]' },
]

describe('searchQuestion', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    vi.spyOn(console, 'error').mockImplementation(() => {})
    m.generateText.mockResolvedValue('Tell me more about the laptop budget.\n')
  })

  it('rewrites a follow-up using what was said before', async () => {
    expect(await searchQuestion('Tell me more about that', history)).toBe('Tell me more about the laptop budget.')
    const sent = m.generateText.mock.calls[0]![1].contents[0].parts[0].text
    expect(sent).toContain('User: What is the laptop budget?')
    expect(sent).toContain('Assistant: It is EUR 1,430.')
    expect(sent).not.toContain('[[')
  })

  it('leaves alone a question that stands on its own, or has nothing before it', async () => {
    expect(await searchQuestion('Where is the fire assembly point?', history)).toBe('Where is the fire assembly point?')
    expect(await searchQuestion('Tell me more about that', [])).toBe('Tell me more about that')
    expect(m.generateText).not.toHaveBeenCalled()
  })

  it('keeps the question when rewriting fails or gives something useless', async () => {
    m.generateText.mockRejectedValueOnce(new Error('429'))
    expect(await searchQuestion('And why is that?', history)).toBe('And why is that?')
    m.generateText.mockResolvedValueOnce('')
    expect(await searchQuestion('And why is that?', history)).toBe('And why is that?')
    m.generateText.mockResolvedValueOnce('x'.repeat(400))
    expect(await searchQuestion('And why is that?', history)).toBe('And why is that?')
  })
})
