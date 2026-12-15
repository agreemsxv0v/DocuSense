import { beforeEach, describe, expect, it, vi } from 'vitest'

const m = vi.hoisted(() => ({ constructEvent: vi.fn(), record: vi.fn() }))

vi.mock('next/headers', () => ({ headers: () => ({ get: () => 'signature' }) }))
vi.mock('@/lib/stripe', () => ({ stripe: { webhooks: { constructEvent: m.constructEvent } } }))
vi.mock('@/lib/donations', () => ({ recordDonationEvent: m.record }))

import { POST } from './route'

const send = () => POST(new Request('http://localhost/api/webhooks/donations', { method: 'POST', body: '{}' }))

describe('donation webhook', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    vi.stubEnv('STRIPE_DONATION_WEBHOOK_SECRET', 'whsec_donations')
    m.constructEvent.mockReturnValue({ type: 'checkout.session.completed' })
    m.record.mockResolvedValue('paid')
  })

  it('checks the signature with its own secret, not the subscription one', async () => {
    vi.stubEnv('STRIPE_WEBHOOK_SECRET', 'whsec_subscriptions')
    await send()

    expect(m.constructEvent).toHaveBeenCalledWith('{}', 'signature', 'whsec_donations')
  })

  it('rejects a bad signature and records nothing', async () => {
    m.constructEvent.mockImplementation(() => {
      throw new Error('No signatures found')
    })

    expect((await send()).status).toBe(400)
    expect(m.record).not.toHaveBeenCalled()
  })

  it('records a good event', async () => {
    const response = await send()

    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ received: true, result: 'paid' })
  })

  it('answers 200 again for an event it has seen', async () => {
    m.record.mockResolvedValue('duplicate')

    expect((await send()).status).toBe(200)
  })

  it('answers with an error when saving fails, so that Stripe sends it again', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    m.record.mockRejectedValue(new Error('database down'))

    expect((await send()).status).toBe(500)
  })

  it('does not run without its secret', async () => {
    vi.stubEnv('STRIPE_DONATION_WEBHOOK_SECRET', '')

    expect((await send()).status).toBe(503)
    expect(m.constructEvent).not.toHaveBeenCalled()
  })
})
