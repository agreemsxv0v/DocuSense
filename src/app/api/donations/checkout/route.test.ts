import { beforeEach, describe, expect, it, vi } from 'vitest'

const m = vi.hoisted(() => ({ create: vi.fn(), getUser: vi.fn() }))

vi.mock('@/lib/donations', async (original) => ({
  ...(await original<typeof import('@/lib/donations')>()),
  createDonationSession: m.create,
}))
vi.mock('@/lib/stripe', () => ({ stripe: {} }))
vi.mock('@/db', () => ({ db: {} }))
vi.mock('@kinde-oss/kinde-auth-nextjs/server', () => ({ getKindeServerSession: () => ({ getUser: m.getUser }) }))

import { POST } from './route'

const post = (body: unknown) =>
  POST(new Request('http://localhost/api/donations/checkout', { method: 'POST', body: typeof body === 'string' ? body : JSON.stringify(body) }))

describe('starting a donation', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    vi.stubEnv('STRIPE_SECRET_KEY', 'sk_test_x')
    m.getUser.mockResolvedValue(null)
    m.create.mockResolvedValue('https://checkout.stripe.com/pay/x')
  })

  it('gives the payment address for an allowed amount, with no sign-in', async () => {
    const response = await post({ amount: 99 })

    expect(await response.json()).toEqual({ url: 'https://checkout.stripe.com/pay/x' })
    expect(m.create).toHaveBeenCalledWith(99, undefined)
  })

  it('links the donation to the signed-in user', async () => {
    m.getUser.mockResolvedValue({ id: 'user-1' })
    await post({ amount: 49 })

    expect(m.create).toHaveBeenCalledWith(49, 'user-1')
  })

  it.each([{ amount: 5 }, { amount: '99' }, { amount: 1_000_000 }, {}, 'not json', null])('refuses %j', async (body) => {
    expect((await post(body)).status).toBe(400)
    expect(m.create).not.toHaveBeenCalled()
  })

  it('says so when Stripe is not set up', async () => {
    vi.stubEnv('STRIPE_SECRET_KEY', '')

    expect((await post({ amount: 99 })).status).toBe(503)
    expect(m.create).not.toHaveBeenCalled()
  })

  it('shows a plain message, not Stripe details, when it fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    m.create.mockRejectedValue(new Error('Invalid API Key provided: sk_test_x'))

    const response = await post({ amount: 99 })
    expect(response.status).toBe(502)
    expect(JSON.stringify(await response.json())).not.toContain('sk_test')
  })
})
