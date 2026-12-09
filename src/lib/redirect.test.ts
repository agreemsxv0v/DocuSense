import { describe, expect, it } from 'vitest'
import { afterSignIn } from './redirect'

describe('afterSignIn', () => {
  it.each(['dashboard', 'dashboard/billing', 'dashboard/chat/abc-123', 'dashboard/cl_x9'])(
    'follows %s',
    (origin) => expect(afterSignIn(origin)).toBe(`/${origin}`)
  )

  it('goes to the dashboard without a destination', () => {
    expect(afterSignIn(null)).toBe('/dashboard')
    expect(afterSignIn('')).toBe('/dashboard')
  })

  it.each([
    '/evil.example', // would become //evil.example, another website
    '//evil.example',
    'evil.example',
    'https://evil.example',
    'dashboard//evil.example',
    'dashboard/../admin',
    'dashboard/a b',
    '\\evil.example',
    'pricing',
  ])('does not follow %s', (origin) => {
    expect(afterSignIn(origin)).toBe('/dashboard')
  })
})
