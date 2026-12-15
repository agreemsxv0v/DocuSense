import { beforeEach, describe, expect, it, vi } from 'vitest'

const m = vi.hoisted(() => ({
  create: vi.fn(),
  retrieve: vi.fn(),
  donationCreate: vi.fn(),
  findUnique: vi.fn(),
  upsert: vi.fn(),
  updateMany: vi.fn(),
  subscriptions: vi.fn(),
}))

vi.mock('@/lib/stripe', () => ({
  stripe: {
    checkout: { sessions: { create: m.create, retrieve: m.retrieve } },
    subscriptions: { retrieve: m.subscriptions },
  },
}))
vi.mock('@/db', () => ({
  db: { donation: { create: m.donationCreate, findUnique: m.findUnique, upsert: m.upsert, updateMany: m.updateMany } },
}))

import { DONATION_AMOUNTS } from '@/config/donations'
import { createDonationSession, isDonationAmount, recordDonationEvent, toPaise, verifyDonation } from './donations'

const session = (extra: Record<string, unknown> = {}) => ({
  id: 'cs_test_abc123',
  mode: 'payment',
  payment_status: 'paid',
  amount_total: 9900,
  currency: 'inr',
  metadata: { kind: 'donation' },
  ...extra,
})
const event = (type: string, object: unknown) => ({ type, data: { object } }) as never

beforeEach(() => {
  vi.resetAllMocks()
  m.create.mockResolvedValue({ id: 'cs_test_abc123', url: 'https://checkout.stripe.com/pay/cs_test_abc123' })
})

describe('donation amounts', () => {
  it('are exactly 49, 99 and 199 rupees', () => {
    expect([...DONATION_AMOUNTS]).toEqual([49, 99, 199])
  })

  it.each([49, 99, 199])('accepts %s', (amount) => expect(isDonationAmount(amount)).toBe(true))

  it.each([0, 1, 50, 100, -49, 49.5, '49', null, undefined, NaN, 1e9])('rejects %s', (amount) =>
    expect(isDonationAmount(amount)).toBe(false)
  )

  it('are sent to Stripe in paise', () => {
    expect([49, 99, 199].map((a) => toPaise(a as 49))).toEqual([4900, 9900, 19900])
  })
})

describe('starting a donation', () => {
  it('makes a one-time payment in INR, never a subscription', async () => {
    await createDonationSession(99, 'user-1')

    const [options] = m.create.mock.calls[0]!
    expect(options.mode).toBe('payment')
    expect(options.line_items).toHaveLength(1)
    expect(options.line_items[0]).toMatchObject({ quantity: 1, price_data: { currency: 'inr', unit_amount: 9900 } })
    expect(options.line_items[0].price).toBeUndefined()
    expect(JSON.stringify(options)).not.toContain('price_1')
    expect(options.metadata).toEqual({ kind: 'donation', amount: '99', userId: 'user-1' })
  })

  it('comes back to the support page, whether it is paid or cancelled', async () => {
    await createDonationSession(49)
    const [options] = m.create.mock.calls[0]!

    expect(options.success_url).toContain('/support?status=success&session_id={CHECKOUT_SESSION_ID}')
    expect(options.cancel_url).toContain('/support?status=cancelled')
    expect(options.metadata.userId).toBeUndefined()
  })

  it('notes it as pending, with the amount in paise', async () => {
    const url = await createDonationSession(199)

    expect(url).toBe('https://checkout.stripe.com/pay/cs_test_abc123')
    expect(m.donationCreate).toHaveBeenCalledWith({
      data: { stripeSessionId: 'cs_test_abc123', amount: 19900, currency: 'inr' },
    })
    expect(m.subscriptions).not.toHaveBeenCalled()
  })
})

describe('checking a payment with Stripe', () => {
  it('says yes only for a paid donation', async () => {
    m.retrieve.mockResolvedValue(session())
    expect(await verifyDonation('cs_test_abc123')).toBe(true)
  })

  it.each([
    ['unpaid', session({ payment_status: 'unpaid' })],
    ['a subscription', session({ mode: 'subscription' })],
    ['a session that is not a donation', session({ metadata: {} })],
  ])('says no for %s', async (_name, found) => {
    m.retrieve.mockResolvedValue(found)
    expect(await verifyDonation('cs_test_abc123')).toBe(false)
  })

  it('says no, without asking Stripe, for an address that is missing or made up', async () => {
    for (const id of [undefined, '', 'abc', 'cs_test_', 'cs_test_a b', 'pi_123', '../x']) {
      expect(await verifyDonation(id)).toBe(false)
    }
    expect(m.retrieve).not.toHaveBeenCalled()
  })

  it('says no when Stripe does not know the session', async () => {
    m.retrieve.mockRejectedValue(new Error('No such checkout.session'))
    expect(await verifyDonation('cs_test_nope')).toBe(false)
  })
})

describe('events from Stripe', () => {
  it('marks a paid checkout as paid', async () => {
    m.findUnique.mockResolvedValue({ status: 'PENDING' })

    expect(await recordDonationEvent(event('checkout.session.completed', session()))).toBe('paid')
    expect(m.upsert).toHaveBeenCalledWith(
      expect.objectContaining({ where: { stripeSessionId: 'cs_test_abc123' }, update: { status: 'PAID' } })
    )
  })

  it('records a payment it had no note of, with the amount Stripe reports', async () => {
    m.findUnique.mockResolvedValue(null)
    await recordDonationEvent(event('checkout.session.completed', session({ metadata: { kind: 'donation', userId: 'u1' } })))

    expect(m.upsert.mock.calls[0]![0].create).toEqual({
      stripeSessionId: 'cs_test_abc123', amount: 9900, currency: 'inr', status: 'PAID', userId: 'u1',
    })
  })

  it('does nothing the second time the same event arrives', async () => {
    m.findUnique.mockResolvedValue({ status: 'PAID' })

    expect(await recordDonationEvent(event('checkout.session.completed', session()))).toBe('duplicate')
    expect(m.upsert).not.toHaveBeenCalled()
  })

  it('waits for later confirmation when the payment is not yet paid', async () => {
    expect(await recordDonationEvent(event('checkout.session.completed', session({ payment_status: 'unpaid' })))).toBe('ignored')
    expect(m.upsert).not.toHaveBeenCalled()
  })

  it('marks a payment that failed later, or a page that expired, but never undoes a paid one', async () => {
    await recordDonationEvent(event('checkout.session.async_payment_failed', session()))
    await recordDonationEvent(event('checkout.session.expired', session()))

    expect(m.updateMany).toHaveBeenNthCalledWith(1, {
      where: { stripeSessionId: 'cs_test_abc123', status: 'PENDING' }, data: { status: 'FAILED' },
    })
    expect(m.updateMany).toHaveBeenNthCalledWith(2, {
      where: { stripeSessionId: 'cs_test_abc123', status: 'PENDING' }, data: { status: 'EXPIRED' },
    })
  })

  it('leaves subscription checkouts and other events alone', async () => {
    const subscription = session({ mode: 'subscription', metadata: { userId: 'u1' }, subscription: 'sub_1' })
    expect(await recordDonationEvent(event('checkout.session.completed', subscription))).toBe('ignored')
    expect(await recordDonationEvent(event('invoice.payment_succeeded', { subscription: 'sub_1' }))).toBe('ignored')

    expect(m.upsert).not.toHaveBeenCalled()
    expect(m.updateMany).not.toHaveBeenCalled()
    expect(m.subscriptions).not.toHaveBeenCalled()
  })
})
