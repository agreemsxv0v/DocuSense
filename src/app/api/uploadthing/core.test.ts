import { beforeEach, describe, expect, it, vi } from 'vitest'

const m = vi.hoisted(() => ({
  getUser: vi.fn(),
  getUserSubscriptionPlan: vi.fn(),
}))

vi.mock('@kinde-oss/kinde-auth-nextjs/server', () => ({
  getKindeServerSession: () => ({ getUser: m.getUser }),
}))
vi.mock('@/db', () => ({ db: {} }))
vi.mock('@/lib/stripe', () => ({ getUserSubscriptionPlan: m.getUserSubscriptionPlan }))
vi.mock('@/lib/indexing', () => ({}))
vi.mock('@/lib/cleanup', () => ({}))

import { middleware, proMiddleware } from './core'

const pdf = { files: [{ name: 'report.pdf' }] }

describe('upload middleware', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    m.getUser.mockResolvedValue({ id: 'u1' })
    m.getUserSubscriptionPlan.mockResolvedValue({ isSubscribed: false })
  })

  it('lets a signed-in user upload a supported file', async () => {
    await expect(middleware(pdf)).resolves.toMatchObject({ userId: 'u1' })
  })

  it('needs a signed-in user', async () => {
    m.getUser.mockResolvedValue(null)
    await expect(middleware(pdf)).rejects.toThrow(/sign in/i)
  })

  it('refuses unsupported files', async () => {
    await expect(middleware({ files: [{ name: 'movie.mp4' }] })).rejects.toThrow(/supported/)
  })

  describe('the Pro route', () => {
    it('refuses a free user, even when the page picked it', async () => {
      await expect(proMiddleware(pdf)).rejects.toThrow(/Pro plan/)
    })

    it('accepts a subscriber', async () => {
      m.getUserSubscriptionPlan.mockResolvedValue({ isSubscribed: true })
      await expect(proMiddleware(pdf)).resolves.toMatchObject({ userId: 'u1' })
    })

    it('still needs a signed-in user', async () => {
      m.getUser.mockResolvedValue(null)
      await expect(proMiddleware(pdf)).rejects.toThrow(/sign in/i)
    })
  })
})
