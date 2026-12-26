import { describe, expect, it } from 'vitest'
import { smallTalkReply } from './small-talk'

describe('smallTalkReply', () => {
  it('answers a greeting', () => {
    for (const text of ['hi', 'hii', 'Hiii!', 'hey', 'Hello', 'hello there', 'hlo', 'Good morning.']) {
      expect(smallTalkReply(text), text).toBe("Hi! I'm DocuSense, and I've read your document. What would you like to know?")
    }
    expect(smallTalkReply('hi', true)).toMatch(/your files\./)
  })

  it('answers a thank-you', () => {
    for (const text of ['thanks', 'Thank you!', 'thank you so much', 'thx']) {
      expect(smallTalkReply(text), text).toMatch(/welcome/)
    }
    expect(smallTalkReply('thanks', true)).toMatch(/files/)
  })

  it('leaves real questions to the model', () => {
    for (const text of [
      'hii can you give me summary',
      'hi, what is the salary?',
      'thanks, now list the roles',
      'history',
      'high',
      'he',
      'ok',
      '',
    ]) {
      expect(smallTalkReply(text), text).toBeNull()
    }
  })
})
