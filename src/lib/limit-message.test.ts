import { describe, expect, it } from 'vitest'
import { limitMessage } from './limit-message'

const error = (quotaId: string, retryDelay?: string) =>
  JSON.stringify({ error: { code: 429, details: [{ violations: [{ quotaId }] }, { retryDelay }] } }, null, 2)

const DAILY = 'GenerateRequestsPerDayPerProjectPerModel-FreeTier'
// 12:15:27 in India
const NOON = Date.parse('2026-12-11T06:45:27Z')

describe('limitMessage', () => {
  it('says to wait a minute for the per-minute limit', () => {
    expect(limitMessage(error('GenerateContentInputTokensPerModelPerMinute-FreeTier', '17s'), NOON)).toMatch(/Wait a minute/)
    expect(limitMessage('quota', NOON)).toMatch(/Wait a minute/)
  })

  it('gives the time when the daily limit is used up', () => {
    expect(limitMessage(error(DAILY, '4473s'), NOON)).toMatch(
      /^Today’s free Gemini limit is used up\. Try again after 1:30\sPM \(India time\)\.$/
    )
  })

  it('says when that time is tomorrow', () => {
    expect(limitMessage(error(DAILY, '60000s'), NOON)).toMatch(/4:56\sAM tomorrow/)
  })

  it('says tomorrow when no time is given', () => {
    expect(limitMessage(error(DAILY), NOON)).toMatch(/Try again tomorrow\.$/)
  })
})
