import { describe, expect, it } from 'vitest'
import { nextReset, summarize, usageDay } from './usage'

describe('the day Google counts in', () => {
  it('starts at midnight in California, which is 1:30 PM in India in winter', () => {
    const noonInIndia = new Date('2026-12-11T06:30:00Z')
    expect(usageDay(noonInIndia)).toBe('2026-12-10')
    expect(nextReset(noonInIndia).toISOString()).toBe('2026-12-11T08:00:00.000Z')
    expect(usageDay(new Date('2026-12-11T08:00:01Z'))).toBe('2026-12-11')
  })

  it('moves with summer time', () => {
    expect(nextReset(new Date('2026-07-01T12:00:00Z')).toISOString()).toBe('2026-07-02T07:00:00.000Z')
  })
})

describe('summarize', () => {
  it('shows both models even before they are used', () => {
    const { models, other } = summarize([])
    expect(models.map((m) => [m.label, m.count, m.limit])).toEqual([['Fast', 0, 500], ['Smart', 0, null]])
    expect(other).toBe(0)
  })

  it('uses the limit Gemini gave, and adds up the other work', () => {
    const { models, other } = summarize([
      { model: 'gemini-3.8-flash', count: 20, limit: 20, isUsedUp: true },
      { model: 'gemini-flash-lite-latest', count: 7, limit: null, isUsedUp: false },
    ])
    expect(models[1]).toMatchObject({ count: 20, limit: 20, isUsedUp: true })
    expect(other).toBe(7)
  })
})
