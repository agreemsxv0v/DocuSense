import { beforeEach, describe, expect, it, vi } from 'vitest'

const m = vi.hoisted(() => ({
  getUser: vi.fn(),
  findFirst: vi.fn(),
  retrieve: vi.fn(),
}))

vi.mock('@kinde-oss/kinde-auth-nextjs/server', () => ({
  getKindeServerSession: () => ({ getUser: m.getUser }),
}))
vi.mock('@/db', () => ({ db: { user: { findFirst: m.findFirst } } }))
vi.mock('stripe', () => ({
  default: class {
    subscriptions = { retrieve: m.retrieve }
  },
}))

vi.mock('@/config/features', () => ({ SUBSCRIPTIONS_ENABLED: true }))

import { getUserSubscriptionPlan } from './stripe'
import { PLANS } from '@/config/stripe'

const DAY = 86_400_000
const proUser = (periodEnd: Date) => ({
  stripePriceId: PLANS[1]!.price.priceIds.test,
  stripeSubscriptionId: 'sub_1',
  stripeCustomerId: 'cus_1',
  stripeCurrentPeriodEnd: periodEnd,
})

describe('getUserSubscriptionPlan', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    m.getUser.mockResolvedValue({ id: 'u1' })
  })

  it('is Free when signed out', async () => {
    m.getUser.mockResolvedValue(null)
    const plan = await getUserSubscriptionPlan()
    expect(plan).toMatchObject({ name: 'Free', isSubscribed: false })
  })

  it('is Free when the account is not in the database yet', async () => {
    m.findFirst.mockResolvedValue(null)
    expect(await getUserSubscriptionPlan()).toMatchObject({ name: 'Free', isSubscribed: false })
  })

  it('shows the Free plan name and limits for a user who never subscribed', async () => {
    m.findFirst.mockResolvedValue({ stripePriceId: null, stripeCurrentPeriodEnd: null })
    const plan = await getUserSubscriptionPlan()
    expect(plan).toMatchObject({
      name: 'Free',
      quota: PLANS[0]!.quota,
      pagesPerPdf: PLANS[0]!.pagesPerPdf,
      isSubscribed: false,
    })
    expect(m.retrieve).not.toHaveBeenCalled()
  })

  it('is Pro while the period is running, and reads cancelation from Stripe', async () => {
    m.findFirst.mockResolvedValue(proUser(new Date(Date.now() + 10 * DAY)))
    m.retrieve.mockResolvedValue({ cancel_at_period_end: true })
    expect(await getUserSubscriptionPlan()).toMatchObject({
      name: 'Pro',
      isSubscribed: true,
      isCanceled: true,
    })
  })

  it('allows one day after the period ends, for a late renewal', async () => {
    m.retrieve.mockResolvedValue({ cancel_at_period_end: false })
    m.findFirst.mockResolvedValue(proUser(new Date(Date.now() - DAY / 2)))
    expect((await getUserSubscriptionPlan()).isSubscribed).toBe(true)
    m.findFirst.mockResolvedValue(proUser(new Date(Date.now() - 2 * DAY)))
    expect(await getUserSubscriptionPlan()).toMatchObject({ name: 'Free', isSubscribed: false })
  })
})
