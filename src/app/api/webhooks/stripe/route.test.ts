import { beforeEach, describe, expect, it, vi } from 'vitest'

const m = vi.hoisted(() => ({
  constructEvent: vi.fn(),
  retrieve: vi.fn(),
  update: vi.fn(),
  updateMany: vi.fn(),
}))

vi.mock('next/headers', () => ({ headers: () => ({ get: () => 'signature' }) }))
vi.mock('@/lib/stripe', () => ({
  stripe: {
    webhooks: { constructEvent: m.constructEvent },
    subscriptions: { retrieve: m.retrieve },
  },
}))
vi.mock('@/db', () => ({ db: { user: { update: m.update, updateMany: m.updateMany } } }))

vi.mock('@/config/features', () => ({ SUBSCRIPTIONS_ENABLED: true }))

import { POST } from './route'

const subscription = {
  id: 'sub_1',
  customer: 'cus_1',
  current_period_end: 2_000_000_000,
  items: { data: [{ price: { id: 'price_1' } }] },
}
const send = (event: unknown) => {
  m.constructEvent.mockReturnValue(event)
  return POST(new Request('http://localhost/api/webhooks/stripe', { method: 'POST', body: '{}' }))
}

describe('Stripe webhook', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    m.retrieve.mockResolvedValue(subscription)
  })

  it('rejects a bad signature', async () => {
    m.constructEvent.mockImplementation(() => {
      throw new Error('No signatures found')
    })
    const response = await POST(new Request('http://localhost', { method: 'POST', body: '{}' }))
    expect(response.status).toBe(400)
    expect(m.update).not.toHaveBeenCalled()
  })

  it('gives the user Pro when checkout completes', async () => {
    const response = await send({
      type: 'checkout.session.completed',
      data: { object: { subscription: 'sub_1', metadata: { userId: 'user-1' } } },
    })

    expect(response.status).toBe(200)
    expect(m.update).toHaveBeenCalledWith({
      where: { id: 'user-1' },
      data: {
        stripeSubscriptionId: 'sub_1',
        stripeCustomerId: 'cus_1',
        stripePriceId: 'price_1',
        stripeCurrentPeriodEnd: new Date(2_000_000_000 * 1000),
      },
    })
  })

  it('ignores a checkout with no user', async () => {
    const response = await send({
      type: 'checkout.session.completed',
      data: { object: { subscription: 'sub_1', metadata: {} } },
    })
    expect(response.status).toBe(200)
    expect(m.update).not.toHaveBeenCalled()
  })

  it('extends the period on a renewal, which carries no userId', async () => {
    const response = await send({
      type: 'invoice.payment_succeeded',
      data: { object: { subscription: 'sub_1', metadata: {} } },
    })

    expect(response.status).toBe(200)
    expect(m.retrieve).toHaveBeenCalledWith('sub_1')
    expect(m.updateMany).toHaveBeenCalledWith({
      where: { stripeSubscriptionId: 'sub_1' },
      data: {
        stripePriceId: 'price_1',
        stripeCurrentPeriodEnd: new Date(2_000_000_000 * 1000),
      },
    })
  })

  it('does not fail when a renewal arrives before the user is linked', async () => {
    m.updateMany.mockResolvedValue({ count: 0 })
    const response = await send({
      type: 'invoice.payment_succeeded',
      data: { object: { subscription: 'sub_1' } },
    })
    expect(response.status).toBe(200)
  })

  it('ignores an invoice with no subscription', async () => {
    const response = await send({ type: 'invoice.payment_succeeded', data: { object: {} } })
    expect(response.status).toBe(200)
    expect(m.retrieve).not.toHaveBeenCalled()
    expect(m.updateMany).not.toHaveBeenCalled()
  })

  it('ignores other events', async () => {
    const response = await send({ type: 'customer.created', data: { object: { metadata: { userId: 'u' } } } })
    expect(response.status).toBe(200)
    expect(m.update).not.toHaveBeenCalled()
    expect(m.updateMany).not.toHaveBeenCalled()
  })
})
